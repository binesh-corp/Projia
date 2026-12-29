# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Common provider contract and shared HTTP/signature helpers."""

# Python imports
import hashlib
import hmac
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional
from urllib.parse import quote, urlencode

# Third party imports
import requests

# Django imports
from django.conf import settings

# Module imports
from plane.utils.url_security import pinned_fetch


class ProviderError(Exception):
    """Base error for provider API failures."""

    def __init__(self, message: str, status_code: Optional[int] = None, retry_after: Optional[int] = None):
        super().__init__(message)
        self.status_code = status_code
        self.retry_after = retry_after


class ProviderAuthError(ProviderError):
    """Credentials are missing, expired or lack permission."""


class ProviderNotFound(ProviderError):
    """The remote object does not exist (or is not visible to the token)."""


class ProviderRateLimited(ProviderError):
    """The provider asked us to slow down."""


@dataclass
class NormalizedEvent:
    """Provider-specific webhook mapped to the shared vocabulary."""

    provider: str
    type: str
    action: str
    delivery_id: str
    repo_external_id: str = ""
    repo_full_name: str = ""
    raw_event: str = ""
    data: Dict[str, Any] = field(default_factory=dict)


def hmac_hex(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def constant_time_equal(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode() if isinstance(a, str) else a, b.encode() if isinstance(b, str) else b)


def header(headers, name: str, default: str = "") -> str:
    """Case-insensitive header lookup that works for Django and plain dicts."""
    if not headers:
        return default
    try:
        value = headers.get(name)
    except Exception:
        value = None
    if value:
        return value
    lowered = name.lower()
    for key, val in getattr(headers, "items", lambda: [])():
        if str(key).lower() == lowered:
            return val
    return default


def is_zero_sha(value: Optional[str]) -> bool:
    """A push whose ``before`` is all zeros creates the branch (40 chars for SHA-1, 64 for SHA-256)."""
    return bool(value) and set(value) == {"0"}


def parse_iso(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, TypeError):
        return None


class BaseGitProvider:
    """Interface every provider adapter implements.

    Operations not supported by a provider (see ``CAPABILITIES``) raise
    ``ProviderError`` instead of silently doing nothing.
    """

    provider: str = ""
    default_host: str = ""
    CAPABILITIES: Dict[str, bool] = {}
    WEBHOOK_EVENTS: List[str] = []
    BRANCH_TREE_PATH: str = "/tree/"
    # Largest page the provider serves; a shorter page is the last one.
    PAGE_SIZE: int = 100
    # What a full sync asks ``list_pull_requests`` for. No adapter may filter these pages afterwards.
    SYNC_PR_STATES = ("open", "closed", "merged")

    def __init__(self, connection):
        self.connection = connection

    # -- config ---------------------------------------------------------
    @property
    def host(self) -> str:
        return (self.connection.base_url or self.default_host).rstrip("/")

    @property
    def token(self) -> str:
        return self.connection.get_access_token()

    @property
    def capabilities(self) -> Dict[str, bool]:
        return dict(self.CAPABILITIES)

    def supports(self, capability: str) -> bool:
        return bool(self.CAPABILITIES.get(capability))

    def auth_headers(self) -> Dict[str, str]:
        raise NotImplementedError

    def auth_params(self) -> Dict[str, str]:
        return {}

    def branch_url(self, repo_url: str, name: str) -> str:
        """Web URL of branch ``name`` in the repository at ``repo_url``."""
        if not repo_url:
            return ""
        return f"{repo_url.rstrip('/')}{self.BRANCH_TREE_PATH}{quote(name, safe='/')}"

    # -- HTTP -----------------------------------------------------------
    def request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[dict] = None,
        json: Optional[dict] = None,
        headers: Optional[dict] = None,
        raw: bool = False,
        absolute: bool = False,
        auth: bool = True,
    ):
        url = path if absolute else f"{self.host}{path}"
        all_params = dict(self.auth_params())
        if params:
            all_params.update({k: v for k, v in params.items() if v is not None})
        if all_params:
            sep = "&" if "?" in url else "?"
            url = f"{url}{sep}{urlencode(all_params, doseq=True)}"

        request_headers = {
            "Accept": "application/json",
            "User-Agent": "Projia-Git-Integration",
        }
        if auth:
            request_headers.update(self.auth_headers())
        if headers:
            request_headers.update(headers)

        allowed_hosts = list(getattr(settings, "GIT_ALLOWED_HOSTS", []) or []) + list(
            getattr(settings, "WEBHOOK_ALLOWED_HOSTS", []) or []
        )
        try:
            response = pinned_fetch(
                method.upper(),
                url,
                headers=request_headers,
                timeout=20,
                json=json,
                allowed_hosts=allowed_hosts,
            )
        except requests.RequestException as exc:
            # Transport failure (timeout, refused, DNS). Keep the URL and query out of the message.
            raise ProviderError(f"Provider unreachable ({type(exc).__name__})") from None
        except ValueError:
            # The URL was rejected by the SSRF guard or is malformed. Do not echo the host either.
            raise ProviderError("Provider URL is not allowed") from None
        status_code = response.status_code
        retry_after = header(response.headers, "Retry-After")
        rate_limited = status_code == 429 or (
            status_code == 403 and (header(response.headers, "X-RateLimit-Remaining") == "0" or bool(retry_after))
        )
        if rate_limited:
            try:
                retry_after_int = int(float(retry_after)) if retry_after else None
            except ValueError:
                retry_after_int = None
            raise ProviderRateLimited("Provider rate limit reached", status_code=429, retry_after=retry_after_int)
        if status_code in (401, 403):
            raise ProviderAuthError(f"Provider authorization failed ({status_code})", status_code=status_code)
        if status_code == 404:
            raise ProviderNotFound("Provider resource not found", status_code=status_code)
        if status_code >= 400:
            raise ProviderError(f"Provider request failed ({status_code})", status_code=status_code)
        if status_code >= 300:
            # Redirects are never followed (SSRF guard), so the call did not happen.
            raise ProviderError(
                f"Provider answered with a redirect ({status_code}). Check the server URL and repository name.",
                status_code=status_code,
            )
        if raw:
            return response
        content_type = header(response.headers, "Content-Type", "application/json")
        if status_code == 204 or not response.content:
            return {}
        if "json" in content_type:
            try:
                return response.json()
            except ValueError:
                pass
        raise ProviderError("Provider returned an invalid response. Check the server URL.")

    # -- shared helpers -------------------------------------------------
    @staticmethod
    def q(segment: str) -> str:
        return quote(str(segment), safe="")

    # -- webhooks -------------------------------------------------------
    def verify_webhook(self, headers, body: bytes) -> bool:
        raise NotImplementedError

    def parse_event(self, headers, payload: dict, body: bytes) -> NormalizedEvent:
        raise NotImplementedError

    # -- webhook payload extraction (provider-specific shape -> shared dict) --
    def extract_pull_request(self, payload: dict) -> Optional[Dict[str, Any]]:
        return None

    def extract_review(self, payload: dict) -> Optional[Dict[str, Any]]:
        return None

    def extract_pipeline(self, payload: dict) -> Optional[Dict[str, Any]]:
        return None

    def extract_push(self, payload: dict) -> Optional[Dict[str, Any]]:
        return None

    # -- reads (API-only, no clone) ------------------------------------
    def verify_credentials(self) -> Dict[str, Any]:
        raise NotImplementedError

    def list_repositories(self, page: int = 1, per_page: int = 100) -> List[Dict[str, Any]]:
        """Return normalized repository dicts.

        Keys: external_id, name, full_name, url, clone_url, default_branch, is_private.
        """
        raise NotImplementedError

    def get_repository(self, repo: dict) -> Dict[str, Any]:
        raise NotImplementedError

    def get_repository_by_id(self, external_id: str) -> Dict[str, Any]:
        """Find a repository by the id that survives renames."""
        raise ProviderError("Lookup by id is not supported by this provider")

    def list_branches(self, repo: dict, page: int = 1, per_page: int = 100) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def get_commit(self, repo: dict, sha: str) -> Dict[str, Any]:
        raise NotImplementedError

    def get_pull_request(self, repo: dict, number: int) -> Dict[str, Any]:
        raise NotImplementedError

    def list_pull_requests(
        self, repo: dict, state: str = "open", page: int = 1, per_page: int = 50
    ) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def get_pull_request_diff(self, repo: dict, number: int) -> Dict[str, Any]:
        """Return ``{"text": str, "truncated": bool, "files": [...]}``."""
        raise NotImplementedError

    def get_file_content(self, repo: dict, path: str, ref: str = "") -> Optional[str]:
        raise NotImplementedError

    def list_pipelines(self, repo: dict, sha: str = "", page: int = 1, per_page: int = 20) -> List[Dict[str, Any]]:
        raise NotImplementedError

    # -- writes (require explicit permission + capability) -------------
    def create_branch(self, repo: dict, name: str, ref: str) -> Dict[str, Any]:
        raise ProviderError("Branch creation is not supported by this provider")

    def create_pull_request(
        self, repo: dict, source_branch: str, target_branch: str, title: str, body: str = "", draft: bool = False
    ) -> Dict[str, Any]:
        raise ProviderError("Pull request creation is not supported by this provider")

    def register_webhook(self, repo: dict, url: str, secret: str, events: Optional[List[str]] = None) -> Dict[str, Any]:
        raise ProviderError("Automatic webhook installation is not supported by this provider")

    def delete_webhook(self, repo: dict, webhook_id: str) -> None:
        raise ProviderError("Automatic webhook removal is not supported by this provider")
