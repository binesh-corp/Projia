# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""GitHub adapter (Cloud, Enterprise Server and GitHub Apps)."""

# Python imports
import base64
import time

# Third party imports
import jwt

# Module imports
from .base import (
    BaseGitProvider,
    NormalizedEvent,
    ProviderAuthError,
    ProviderError,
    constant_time_equal,
    header,
    hmac_hex,
    is_zero_sha,
    parse_iso,
)

MAX_DIFF_CHARS = 200_000


class GitHubProvider(BaseGitProvider):
    provider = "github"
    default_host = "https://api.github.com"
    SYNC_PR_STATES = ("open", "all_closed")
    CAPABILITIES = {
        "branches": True,
        "commits": True,
        "diff": True,
        "file_content": True,
        "pull_requests": True,
        "reviews": True,
        "comments": True,
        "pipelines": True,
        "checks": True,
        "tags": True,
        "releases": True,
        "deployments": True,
        "create_branch": True,
        "create_pull_request": True,
        "webhooks_auto_install": True,
        "webhook_signature": "hmac-sha256",
        "github_app": True,
        "oauth": True,
    }
    WEBHOOK_EVENTS = ["push", "pull_request", "pull_request_review", "check_run", "workflow_run"]

    @property
    def host(self) -> str:
        configured = (self.connection.base_url or "").rstrip("/")
        if not configured:
            return self.default_host
        if configured.endswith("/api/v3") or configured == "https://api.github.com":
            return configured
        # GitHub Enterprise Server serves the REST API under /api/v3.
        return f"{configured}/api/v3"

    @property
    def web_host(self) -> str:
        configured = (self.connection.base_url or "").rstrip("/")
        return configured or "https://github.com"

    def _installation_token(self) -> str:
        private_key = self.connection.get_app_private_key()
        if not (self.connection.app_id and private_key and self.connection.installation_id):
            raise ProviderAuthError("GitHub App credentials are incomplete", status_code=401)
        if self.connection.get_access_token() and not self.connection.token_expired:
            return self.connection.get_access_token()
        now = int(time.time())
        try:
            assertion = jwt.encode(
                {"iat": now - 60, "exp": now + 540, "iss": self.connection.app_id},
                private_key,
                algorithm="RS256",
            )
        except (ValueError, TypeError, jwt.PyJWTError):
            raise ProviderAuthError("GitHub App private key is not valid", status_code=401) from None
        response = self.request(
            "POST",
            f"/app/installations/{self.connection.installation_id}/access_tokens",
            headers={"Authorization": f"Bearer {assertion}", "Accept": "application/vnd.github+json"},
            auth=False,
        )
        token = response.get("token", "")
        if not token:
            raise ProviderAuthError("GitHub App installation token was not returned", status_code=401)
        self.connection.set_access_token(token)
        self.connection.token_expires_at = parse_iso(response.get("expires_at"))
        if self.connection.pk:
            self.connection.save(update_fields=["access_token", "token_expires_at", "updated_at"])
        return token

    def auth_headers(self):
        if self.connection.auth_type == "github_app":
            return {"Authorization": f"Bearer {self._installation_token()}", "Accept": "application/vnd.github+json"}
        return {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

    # -- webhooks -------------------------------------------------------
    def verify_webhook(self, headers, body: bytes) -> bool:
        secret = self.connection.get_webhook_secret()
        signature = header(headers, "X-Hub-Signature-256")
        if not secret or not signature or not signature.startswith("sha256="):
            return False
        return constant_time_equal(signature[7:], hmac_hex(secret, body))

    def parse_event(self, headers, payload: dict, body: bytes) -> NormalizedEvent:
        raw_event = header(headers, "X-GitHub-Event")
        action = payload.get("action", "") if isinstance(payload, dict) else ""
        delivery_id = header(headers, "X-GitHub-Delivery") or f"github-{raw_event}-{payload.get('zen', '')}"
        repo = (payload.get("repository") or {}) if isinstance(payload, dict) else {}

        if raw_event == "push":
            normalized = "push"
        elif raw_event == "pull_request":
            if action == "closed" and (payload.get("pull_request") or {}).get("merged"):
                normalized, action = "pull_request.merged", "merged"
            else:
                normalized = f"pull_request.{action or 'updated'}"
        elif raw_event == "pull_request_review":
            normalized = "pull_request.review_submitted"
        elif raw_event == "workflow_run":
            normalized = "pipeline.completed"
        elif raw_event == "check_run":
            normalized = "pipeline.completed"
        elif raw_event == "repository":
            normalized = "repository"
        elif raw_event == "ping":
            normalized = "ping"
        else:
            normalized = raw_event or "unknown"

        return NormalizedEvent(
            provider=self.provider,
            type=normalized,
            action=action,
            delivery_id=delivery_id,
            repo_external_id=str(repo.get("id", "")),
            repo_full_name=repo.get("full_name", ""),
            raw_event=raw_event,
            data=payload if isinstance(payload, dict) else {},
        )

    # -- payload extraction --------------------------------------------
    def extract_pull_request(self, payload):
        pr = payload.get("pull_request") or {}
        if not pr:
            return None
        base = pr.get("base") or {}
        head = pr.get("head") or {}
        user = pr.get("user") or {}
        merged = bool(pr.get("merged"))
        state = "merged" if merged else ("closed" if pr.get("state") == "closed" else "open")
        return {
            "external_id": str(pr.get("id", "")),
            "number": pr.get("number"),
            "title": pr.get("title") or "",
            "body": pr.get("body") or "",
            "state": state,
            "is_draft": bool(pr.get("draft")),
            "source_branch": head.get("ref") or "",
            "target_branch": base.get("ref") or "",
            "author_name": user.get("login") or "",
            "author_username": user.get("login") or "",
            "url": pr.get("html_url") or "",
            "additions": pr.get("additions"),
            "deletions": pr.get("deletions"),
            "changed_files": pr.get("changed_files"),
            "commits_count": pr.get("commits"),
            "mergeable": pr.get("mergeable"),
            "has_conflicts": pr.get("mergeable") is False,
            "merged_at": parse_iso(pr.get("merged_at")),
            "closed_at": parse_iso(pr.get("closed_at")),
        }

    def extract_review(self, payload):
        review = payload.get("review") or {}
        pr = payload.get("pull_request") or {}
        user = review.get("user") or {}
        if not review or not pr:
            return None
        return {
            "pr_number": pr.get("number"),
            "external_id": str(review.get("id", "")),
            "reviewer_name": user.get("login") or "",
            "reviewer_username": user.get("login") or "",
            "state": (review.get("state") or "commented").lower(),
            "body": review.get("body") or "",
            "url": review.get("html_url") or pr.get("html_url") or "",
            "submitted_at": parse_iso(review.get("submitted_at")),
        }

    def extract_pipeline(self, payload):
        run = payload.get("workflow_run") or payload.get("check_run") or {}
        if not run:
            return None
        source = "workflow_run" if payload.get("workflow_run") else "check_run"
        status = (run.get("conclusion") or run.get("status") or "pending").lower()
        mapping = {
            "success": "success",
            "failure": "failed",
            "timed_out": "failed",
            "startup_failure": "failed",
            "cancelled": "canceled",
            "skipped": "skipped",
            "queued": "pending",
            "in_progress": "running",
            "completed": "success",
        }
        prs = run.get("pull_requests") or []
        return {
            "external_id": str(run.get("id", "")),
            "name": run.get("name") or "",
            "status": mapping.get(status, "pending"),
            "sha": run.get("head_sha") or "",
            "ref": run.get("head_branch") or "",
            "url": run.get("html_url") or "",
            "started_at": parse_iso(run.get("run_started_at") or run.get("started_at")),
            "finished_at": parse_iso(run.get("updated_at")),
            "pr_number": prs[0].get("number") if prs else None,
            "source": source,
        }

    def extract_push(self, payload):
        repo = payload.get("repository") or {}
        ref = payload.get("ref") or ""
        prefix = "refs/heads/"
        branch = ref[len(prefix) :] if ref.startswith(prefix) else ""
        commits = []
        for item in payload.get("commits") or []:
            author = item.get("author") or {}
            message = item.get("message") or ""
            commits.append(
                {
                    "sha": item.get("id") or item.get("sha") or "",
                    "message": message,
                    "title": message.splitlines()[0] if message else "",
                    "author_name": author.get("name") or "",
                    "author_email": author.get("email") or "",
                    "url": item.get("url") or "",
                    "committed_at": parse_iso((item.get("timestamp") or "")),
                }
            )
        return {
            "repo_external_id": str(repo.get("id", "")),
            "repo_full_name": repo.get("full_name") or "",
            "branch": branch,
            "ref": ref,
            "before": payload.get("before") or "",
            "after": payload.get("after") or "",
            "deleted": payload.get("deleted", False),
            "created": bool(payload.get("created", False)) or is_zero_sha(payload.get("before")),
            "forced": payload.get("forced", False),
            "commits": commits,
        }

    # -- reads ----------------------------------------------------------
    def verify_credentials(self):
        if self.connection.auth_type == "github_app":
            # Installation tokens act for the app, not a user, so GET /user is forbidden for them.
            self.request("GET", "/installation/repositories", params={"per_page": 1})
            return {"login": "", "name": "GitHub App", "url": ""}
        user = self.request("GET", "/user")
        return {"login": user.get("login", ""), "name": user.get("name", ""), "url": user.get("html_url", "")}

    def _normalize_repo(self, item):
        owner = (item.get("owner") or {}).get("login") or (item.get("full_name") or "").split("/")[0]
        return {
            "external_id": str(item.get("id", "")),
            "name": item.get("name") or "",
            "full_name": item.get("full_name") or f"{owner}/{item.get('name', '')}",
            "url": item.get("html_url") or "",
            "clone_url": item.get("clone_url") or "",
            "default_branch": item.get("default_branch") or "main",
            "is_private": bool(item.get("private", True)),
        }

    def list_repositories(self, page=1, per_page=100):
        if self.connection.auth_type == "github_app":
            data = self.request("GET", "/installation/repositories", params={"page": page, "per_page": per_page})
            items = data.get("repositories") or []
        else:
            items = self.request("GET", "/user/repos", params={"page": page, "per_page": per_page, "sort": "updated"})
        return [self._normalize_repo(item) for item in items]

    def get_repository(self, repo):
        return self._normalize_repo(self.request("GET", f"/repos/{repo['full_name']}"))

    def get_repository_by_id(self, external_id):
        return self._normalize_repo(self.request("GET", f"/repositories/{self.q(external_id)}"))

    def list_branches(self, repo, page=1, per_page=100):
        items = self.request("GET", f"/repos/{repo['full_name']}/branches", params={"page": page, "per_page": per_page})
        return [
            {
                "name": item.get("name") or "",
                "head_sha": (item.get("commit") or {}).get("sha") or "",
                "is_default": item.get("name") == repo.get("default_branch"),
                "url": self.branch_url(f"{self.web_host}/{repo['full_name']}", item.get("name") or ""),
            }
            for item in items
        ]

    def get_commit(self, repo, sha):
        item = self.request("GET", f"/repos/{repo['full_name']}/commits/{sha}")
        commit = item.get("commit") or {}
        author = commit.get("author") or {}
        message = commit.get("message") or ""
        return {
            "sha": item.get("sha") or sha,
            "message": message,
            "title": message.splitlines()[0] if message else "",
            "author_name": author.get("name") or "",
            "author_email": author.get("email") or "",
            "url": item.get("html_url") or "",
            "committed_at": parse_iso(author.get("date")),
        }

    def get_pull_request(self, repo, number):
        pr = self.request("GET", f"/repos/{repo['full_name']}/pulls/{number}")
        return self._normalize_pr(pr, repo)

    def _normalize_pr(self, pr, repo):
        base = pr.get("base") or {}
        head = pr.get("head") or {}
        user = pr.get("user") or {}
        merged = bool(pr.get("merged") or pr.get("merged_at"))
        state = "merged" if merged else ("closed" if pr.get("state") == "closed" else "open")
        return {
            "external_id": str(pr.get("id", "")),
            "number": pr.get("number"),
            "title": pr.get("title") or "",
            "body": pr.get("body") or "",
            "state": state,
            "is_draft": bool(pr.get("draft")),
            "source_branch": head.get("ref") or "",
            "target_branch": base.get("ref") or "",
            "author_name": user.get("login") or "",
            "author_username": user.get("login") or "",
            "url": pr.get("html_url") or f"{self.web_host}/{repo['full_name']}/pull/{pr.get('number')}",
            "additions": pr.get("additions"),
            "deletions": pr.get("deletions"),
            "changed_files": pr.get("changed_files"),
            "commits_count": pr.get("commits"),
            "mergeable": pr.get("mergeable"),
            "has_conflicts": pr.get("mergeable") is False,
            "merged_at": parse_iso(pr.get("merged_at")),
            "closed_at": parse_iso(pr.get("closed_at")),
        }

    def list_pull_requests(self, repo, state="open", page=1, per_page=50):
        items = self.request(
            "GET",
            f"/repos/{repo['full_name']}/pulls",
            params={"state": "open" if state == "open" else "closed", "page": page, "per_page": per_page},
        )
        result = [self._normalize_pr(item, repo) for item in items]
        if state == "merged":
            result = [item for item in result if item["state"] == "merged"]
        elif state == "closed":
            result = [item for item in result if item["state"] == "closed"]
        return result

    def get_pull_request_diff(self, repo, number):
        response = self.request(
            "GET",
            f"/repos/{repo['full_name']}/pulls/{number}",
            headers={"Accept": "application/vnd.github.v3.diff"},
            raw=True,
        )
        text = response.text or ""
        files = self.request("GET", f"/repos/{repo['full_name']}/pulls/{number}/files", params={"per_page": 100})
        return {
            "text": text[:MAX_DIFF_CHARS],
            "truncated": len(text) > MAX_DIFF_CHARS or len(files) >= 100,
            "files": [
                {
                    "path": f.get("filename") or "",
                    "status": f.get("status") or "",
                    "additions": f.get("additions"),
                    "deletions": f.get("deletions"),
                }
                for f in files
            ],
        }

    def get_file_content(self, repo, path, ref=""):
        data = self.request("GET", f"/repos/{repo['full_name']}/contents/{self.q(path)}", params={"ref": ref or None})
        if isinstance(data, dict) and data.get("encoding") == "base64":
            return base64.b64decode(data.get("content") or "").decode("utf-8", errors="replace")
        return None

    def list_pipelines(self, repo, sha="", page=1, per_page=20):
        params = {"page": page, "per_page": per_page}
        if sha:
            params["head_sha"] = sha
        items = self.request("GET", f"/repos/{repo['full_name']}/actions/runs", params=params)
        runs = items.get("workflow_runs") or []
        mapping = {
            "success": "success",
            "failure": "failed",
            "timed_out": "failed",
            "cancelled": "canceled",
            "skipped": "skipped",
            "queued": "pending",
            "in_progress": "running",
        }
        return [
            {
                "external_id": str(run.get("id", "")),
                "name": run.get("name") or "",
                "status": mapping.get((run.get("conclusion") or run.get("status") or "").lower(), "pending"),
                "sha": run.get("head_sha") or "",
                "ref": run.get("head_branch") or "",
                "url": run.get("html_url") or "",
                "started_at": parse_iso(run.get("run_started_at")),
                "finished_at": parse_iso(run.get("updated_at")),
            }
            for run in runs
        ]

    # -- writes ---------------------------------------------------------
    def create_branch(self, repo, name, ref):
        base = self.request("GET", f"/repos/{repo['full_name']}/git/ref/heads/{self.q(ref)}")
        sha = (base.get("object") or {}).get("sha")
        if not sha:
            raise ProviderError("Base branch not found", status_code=404)
        return self.request(
            "POST", f"/repos/{repo['full_name']}/git/refs", json={"ref": f"refs/heads/{name}", "sha": sha}
        )

    def create_pull_request(self, repo, source_branch, target_branch, title, body="", draft=False):
        created = self.request(
            "POST",
            f"/repos/{repo['full_name']}/pulls",
            json={"title": title, "body": body, "head": source_branch, "base": target_branch, "draft": draft},
        )
        return self._normalize_pr(
            {
                **created,
                "html_url": created.get("html_url")
                or f"{self.web_host}/{repo['full_name']}/pull/{created.get('number')}",
            },
            repo,
        )

    def register_webhook(self, repo, url, secret, events=None):
        return self.request(
            "POST",
            f"/repos/{repo['full_name']}/hooks",
            json={
                "name": "web",
                "active": True,
                "events": events or self.WEBHOOK_EVENTS,
                "config": {"url": url, "content_type": "json", "secret": secret, "insecure_ssl": "0"},
            },
        )

    def delete_webhook(self, repo, webhook_id):
        self.request("DELETE", f"/repos/{repo['full_name']}/hooks/{webhook_id}")
