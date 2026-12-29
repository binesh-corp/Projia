# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Unit tests for provider bug fixes: GitHub App token recursion, rate-limit detection and branch URLs."""

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from plane.utils.git.base import ProviderAuthError, ProviderRateLimited
from plane.utils.git.gitea import GiteaProvider
from plane.utils.git.github import GitHubProvider
from plane.utils.git.gitlab import GitLabProvider

pytestmark = pytest.mark.unit


class FakeResponse:
    def __init__(self, status_code=200, payload=None, headers=None):
        self.status_code = status_code
        self._payload = payload if payload is not None else {}
        self.headers = headers or {}
        self.content = b"{}" if payload is not None else b""
        self.text = ""

    def json(self):
        return self._payload


class FakeConnection:
    def __init__(self, provider, base_url="", auth_type="token", token="tok", app_key=""):
        self.provider = provider
        self.base_url = base_url
        self.auth_type = auth_type
        self._token = token
        self._app_key = app_key
        self.app_id = "12345"
        self.installation_id = "678"
        self.token_expires_at = None
        self.pk = None
        self.token_expired = False

    def get_access_token(self):
        return self._token

    def set_access_token(self, raw):
        self._token = raw

    def get_webhook_secret(self):
        return "s3cret"

    def get_app_private_key(self):
        return self._app_key


def _rsa_pem():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()


def test_github_app_installation_token_does_not_recurse(monkeypatch):
    calls = []
    future = "2999-01-01T00:00:00Z"

    def fake_fetch(method, url, **kwargs):
        calls.append({"method": method, "url": url, "headers": dict(kwargs.get("headers") or {})})
        if url.endswith("/access_tokens"):
            return FakeResponse(201, {"token": "inst-1", "expires_at": future})
        return FakeResponse(200, {"login": "a"})

    monkeypatch.setattr("plane.utils.git.base.pinned_fetch", fake_fetch)
    connection = FakeConnection("github", auth_type="github_app", token="", app_key=_rsa_pem())
    provider = GitHubProvider(connection)

    assert provider.verify_credentials() == {"login": "", "name": "GitHub App", "url": ""}
    assert calls[1]["url"].startswith("https://api.github.com/installation/repositories?")
    assert calls[0]["url"].endswith("/app/installations/678/access_tokens")
    assert calls[0]["headers"]["Authorization"].startswith("Bearer ey")
    assert calls[1]["headers"]["Authorization"] == "Bearer inst-1"


def test_403_with_exhausted_rate_limit_raises_rate_limited(monkeypatch):
    responses = []

    def fake_fetch(method, url, **kwargs):
        return responses.pop(0)

    monkeypatch.setattr("plane.utils.git.base.pinned_fetch", fake_fetch)
    provider = GitHubProvider(FakeConnection("github"))

    responses.append(FakeResponse(403, {"message": "limit"}, {"X-RateLimit-Remaining": "0"}))
    with pytest.raises(ProviderRateLimited):
        provider.verify_credentials()

    responses.append(FakeResponse(403, {"message": "secondary"}, {"Retry-After": "60"}))
    with pytest.raises(ProviderRateLimited) as excinfo:
        provider.verify_credentials()
    assert excinfo.value.retry_after == 60

    responses.append(FakeResponse(403, {"message": "forbidden"}, {"X-RateLimit-Remaining": "4999"}))
    with pytest.raises(ProviderAuthError):
        provider.verify_credentials()


def test_branch_url_per_provider():
    name = "feature/P-1 x"
    assert GitHubProvider(FakeConnection("github")).branch_url("https://github.com/o/r", name) == (
        "https://github.com/o/r/tree/feature/P-1%20x"
    )
    assert GitLabProvider(FakeConnection("gitlab")).branch_url("https://gitlab.com/g/p", name) == (
        "https://gitlab.com/g/p/-/tree/feature/P-1%20x"
    )
    assert GiteaProvider(FakeConnection("gitea")).branch_url("https://gitea.example/o/r", name) == (
        "https://gitea.example/o/r/src/branch/feature/P-1%20x"
    )
    assert GitHubProvider(FakeConnection("github")).branch_url("", name) == ""


def test_transport_error_becomes_provider_error_without_url(monkeypatch):
    import requests

    from plane.utils.git.base import ProviderError

    def unreachable(method, url, **kwargs):
        raise requests.ConnectionError(f"failed to reach {url}")

    monkeypatch.setattr("plane.utils.git.base.pinned_fetch", unreachable)
    provider = GitHubProvider(FakeConnection("github"))
    with pytest.raises(ProviderError) as info:
        provider.request("GET", "/repos/acme/app?token=secret")
    assert "ConnectionError" in str(info.value)
    assert "token=secret" not in str(info.value)
    assert "api.github.com" not in str(info.value)


def test_rejected_url_becomes_provider_error(monkeypatch):
    from plane.utils.git.base import ProviderError

    def blocked(method, url, **kwargs):
        raise ValueError(f"host resolves to a blocked address: {url}")

    monkeypatch.setattr("plane.utils.git.base.pinned_fetch", blocked)
    provider = GitHubProvider(FakeConnection("github"))
    with pytest.raises(ProviderError) as info:
        provider.request("GET", "/user")
    assert "not allowed" in str(info.value)


def test_gitlab_repository_typed_by_name_is_addressed_by_encoded_path(monkeypatch):
    urls = []

    def fake_fetch(method, url, **kwargs):
        urls.append(url)
        return FakeResponse(200, {"id": 7, "path_with_namespace": "group/app"})

    monkeypatch.setattr("plane.utils.git.base.pinned_fetch", fake_fetch)
    provider = GitLabProvider(FakeConnection("gitlab"))
    repo = provider.get_repository({"external_id": "", "full_name": "group/app"})
    assert urls == ["https://gitlab.com/api/v4/projects/group%2Fapp"]
    assert repo["external_id"] == "7"
