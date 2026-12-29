# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Gitea / Forgejo adapter (/api/v1)."""

# Python imports
import base64
import hashlib

# Module imports
from .base import (
    BaseGitProvider,
    NormalizedEvent,
    ProviderError,
    ProviderNotFound,
    constant_time_equal,
    header,
    hmac_hex,
    is_zero_sha,
    parse_iso,
)

MAX_DIFF_CHARS = 200_000
# Header value -> the review type Gitea stores on the payload (docs.gitea.com/usage/webhooks).
GITEA_REVIEW_HEADER_STATES = {
    "pull_request_approved": "pull_request_review_approved",
    "pull_request_review_approved": "pull_request_review_approved",
    "pull_request_rejected": "pull_request_review_rejected",
    "pull_request_review_rejected": "pull_request_review_rejected",
}

PIPELINE_STATUS_MAP = {
    "success": "success",
    "failure": "failed",
    "failed": "failed",
    "cancelled": "canceled",
    "canceled": "canceled",
    "skipped": "skipped",
    "running": "running",
    "waiting": "pending",
    "queued": "pending",
    "pending": "pending",
    "blocked": "pending",
}


def _run_result(run: dict) -> str:
    """A finished run carries its result in ``conclusion`` (status "completed"); otherwise ``status`` says it."""
    return (run.get("conclusion") or run.get("status") or "").lower()


class GiteaProvider(BaseGitProvider):
    provider = "gitea"
    default_host = "https://gitea.com"
    # Gitea serves at most 50 items per page by default (MAX_RESPONSE_ITEMS).
    PAGE_SIZE = 50
    SYNC_PR_STATES = ("open", "all_closed")
    BRANCH_TREE_PATH = "/src/branch/"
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
        "deployments": False,
        "create_branch": True,
        "create_pull_request": True,
        "webhooks_auto_install": True,
        "webhook_signature": "hmac-sha256",
        "github_app": False,
        "oauth": True,
    }
    WEBHOOK_EVENTS = ["push", "pull_request", "pull_request_review", "workflow_run"]

    @property
    def api_root(self) -> str:
        return f"{self.host}/api/v1"

    def auth_headers(self):
        return {"Authorization": f"token {self.token}"}

    def request(self, method, path, **kwargs):
        return super().request(method, f"/api/v1{path}", **kwargs)

    # -- webhooks -------------------------------------------------------
    def verify_webhook(self, headers, body: bytes) -> bool:
        secret = self.connection.get_webhook_secret()
        signature = header(headers, "X-Gitea-Signature")
        if not secret or not signature:
            return False
        if signature.startswith("sha256="):
            signature = signature[7:]
        return constant_time_equal(signature, hmac_hex(secret, body))

    def parse_event(self, headers, payload: dict, body: bytes) -> NormalizedEvent:
        raw_event = header(headers, "X-Gitea-Event")
        repo = (payload.get("repository") or {}) if isinstance(payload, dict) else {}
        delivery_id = header(headers, "X-Gitea-Delivery") or header(headers, "X-Gitea-Signature")
        if not delivery_id:
            delivery_id = hashlib.sha256(body).hexdigest()
        action = payload.get("action", "") if isinstance(payload, dict) else ""
        if raw_event == "push":
            normalized = "push"
        elif raw_event == "pull_request":
            action = action or ""
            if action == "closed" and (payload.get("pull_request") or {}).get("merged"):
                normalized, action = "pull_request.merged", "merged"
            else:
                action = {"synchronize": "synchronize", "synchronized": "synchronize"}.get(action, action)
                normalized = f"pull_request.{action or 'updated'}"
        elif raw_event == "pull_request_review":
            normalized = "pull_request.review_submitted"
        elif raw_event in GITEA_REVIEW_HEADER_STATES:
            # Gitea sends approvals and rejections under their own header values (docs.gitea.com/usage/webhooks).
            normalized = "pull_request.review_submitted"
            review = dict(payload.get("review") or {})
            review["type"] = GITEA_REVIEW_HEADER_STATES[raw_event]
            payload = {**payload, "review": review}
        elif raw_event in ("workflow_run", "status"):
            normalized = "pipeline.completed"
        elif raw_event in ("create", "delete"):
            normalized = f"branch.{raw_event}d" if payload.get("ref_type") == "branch" else raw_event
        elif raw_event == "release":
            normalized = "release"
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
            "author_name": user.get("full_name") or user.get("login") or "",
            "author_username": user.get("login") or "",
            "url": pr.get("html_url") or "",
            "additions": pr.get("additions"),
            "deletions": pr.get("deletions"),
            "changed_files": pr.get("changed_files"),
            "commits_count": None,
            "mergeable": pr.get("mergeable"),
            "has_conflicts": pr.get("mergeable") is False,
            "merged_at": parse_iso(pr.get("merged_at")),
            "closed_at": parse_iso(pr.get("closed_at")),
        }

    def extract_review(self, payload):
        review = payload.get("review") or {}
        pr = payload.get("pull_request") or {}
        if not review or not pr:
            return None
        user = review.get("user") or {}
        state = (review.get("type") or review.get("state") or "comment").lower()
        mapping = {
            "approve": "approved",
            "approved": "approved",
            "request_changes": "changes_requested",
            "comment": "commented",
            "reject": "changes_requested",
            "rejected": "changes_requested",
            "pull_request_review_approved": "approved",
            "pull_request_review_rejected": "changes_requested",
            "pull_request_review_comment": "commented",
        }
        return {
            "pr_number": pr.get("number"),
            "external_id": str(review.get("id", "")),
            "reviewer_name": user.get("full_name") or user.get("login") or "",
            "reviewer_username": user.get("login") or "",
            "state": mapping.get(state, "commented"),
            "body": review.get("content") or review.get("body") or "",
            "url": pr.get("html_url") or "",
            "submitted_at": parse_iso(review.get("submitted_at")),
        }

    def extract_pipeline(self, payload):
        run = payload.get("workflow_run") or payload.get("run") or {}
        if not run:
            return None
        return {
            "external_id": str(run.get("id", "")),
            "name": run.get("name") or run.get("title") or "",
            "status": PIPELINE_STATUS_MAP.get(_run_result(run), "pending"),
            "sha": run.get("head_sha") or "",
            "ref": run.get("head_branch") or "",
            "url": run.get("html_url") or "",
            "started_at": parse_iso(run.get("run_started_at") or run.get("started_at")),
            "finished_at": parse_iso(run.get("updated_at")),
            "pr_number": None,
            "source": "workflow_run",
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
                    "committed_at": parse_iso(item.get("timestamp")),
                }
            )
        before = payload.get("before") or ""
        after = payload.get("after") or ""
        zero = "0" * 40
        return {
            "repo_external_id": str(repo.get("id", "")),
            "repo_full_name": repo.get("full_name") or "",
            "branch": branch,
            "ref": ref,
            "before": before,
            "after": after,
            "deleted": after == zero,
            "created": is_zero_sha(before) and not is_zero_sha(after),
            "forced": payload.get("forced", False),
            "commits": commits,
        }

    # -- reads ----------------------------------------------------------
    def verify_credentials(self):
        user = self.request("GET", "/user")
        return {"login": user.get("login", ""), "name": user.get("full_name", ""), "url": user.get("html_url", "")}

    def _normalize_repo(self, item):
        owner = (item.get("owner") or {}).get("login") or ""
        full_name = item.get("full_name") or (f"{owner}/{item.get('name', '')}" if owner else item.get("name") or "")
        return {
            "external_id": str(item.get("id", "")),
            "name": item.get("name") or "",
            "full_name": full_name,
            "url": item.get("html_url") or "",
            "clone_url": item.get("clone_url") or "",
            "default_branch": item.get("default_branch") or "main",
            "is_private": bool(item.get("private", True)),
        }

    def list_repositories(self, page=1, per_page=100):
        items = self.request("GET", "/user/repos", params={"page": page, "limit": per_page})
        return [self._normalize_repo(item) for item in items]

    def get_repository(self, repo):
        return self._normalize_repo(self.request("GET", f"/repos/{repo['full_name']}"))

    def get_repository_by_id(self, external_id):
        return self._normalize_repo(self.request("GET", f"/repositories/{self.q(external_id)}"))

    def list_branches(self, repo, page=1, per_page=100):
        items = self.request("GET", f"/repos/{repo['full_name']}/branches", params={"page": page, "limit": per_page})
        return [
            {
                "name": item.get("name") or "",
                "head_sha": (item.get("commit") or {}).get("id") or "",
                "is_default": item.get("name") == repo.get("default_branch"),
                "url": self.branch_url(repo.get("url") or self.host, item.get("name") or ""),
            }
            for item in items
        ]

    def get_commit(self, repo, sha):
        item = self.request("GET", f"/repos/{repo['full_name']}/git/commits/{self.q(sha)}")
        commit = item.get("commit") or {}
        author = commit.get("author") or {}
        message = commit.get("message") or ""
        return {
            "sha": item.get("sha") or sha,
            "message": message,
            "title": message.splitlines()[0] if message else "",
            "author_name": author.get("name") or "",
            "author_email": author.get("email") or "",
            "url": item.get("html_url") or f"{repo.get('url') or self.host}/commit/{item.get('sha') or sha}",
            "committed_at": parse_iso(author.get("date") or item.get("created")),
        }

    def _normalize_pr(self, item, repo):
        base = item.get("base") or {}
        head = item.get("head") or {}
        user = item.get("user") or {}
        merged = bool(item.get("merged") or item.get("merged_at"))
        state = "merged" if merged else ("closed" if item.get("state") == "closed" else "open")
        return {
            "external_id": str(item.get("id", "")),
            "number": item.get("number"),
            "title": item.get("title") or "",
            "body": item.get("body") or "",
            "state": state,
            "is_draft": bool(item.get("draft")),
            "source_branch": head.get("ref") or "",
            "target_branch": base.get("ref") or "",
            "author_name": user.get("full_name") or user.get("login") or "",
            "author_username": user.get("login") or "",
            "url": item.get("html_url") or f"{repo.get('url') or self.host}/pulls/{item.get('number')}",
            "additions": item.get("additions"),
            "deletions": item.get("deletions"),
            "changed_files": item.get("changed_files"),
            "commits_count": None,
            "mergeable": item.get("mergeable"),
            "has_conflicts": item.get("mergeable") is False,
            "merged_at": parse_iso(item.get("merged_at")),
            "closed_at": parse_iso(item.get("closed_at")),
        }

    def get_pull_request(self, repo, number):
        item = self.request("GET", f"/repos/{repo['full_name']}/pulls/{number}")
        return self._normalize_pr(item, repo)

    def list_pull_requests(self, repo, state="open", page=1, per_page=50):
        api_state = "open" if state == "open" else "closed"
        items = self.request(
            "GET", f"/repos/{repo['full_name']}/pulls", params={"state": api_state, "page": page, "limit": per_page}
        )
        result = [self._normalize_pr(item, repo) for item in items]
        if state == "merged":
            result = [item for item in result if item["state"] == "merged"]
        elif state == "closed":
            result = [item for item in result if item["state"] == "closed"]
        return result

    def get_pull_request_diff(self, repo, number):
        response = self.request("GET", f"/repos/{repo['full_name']}/pulls/{number}.diff", raw=True)
        text = response.text or ""
        files = []
        truncated = len(text) > MAX_DIFF_CHARS
        try:
            items = self.request("GET", f"/repos/{repo['full_name']}/pulls/{number}/files", params={"limit": 100})
            files = [
                {"path": f.get("filename") or "", "status": f.get("status") or "", "additions": None, "deletions": None}
                for f in items
            ]
            truncated = truncated or len(files) >= 100
        except (ProviderError, ProviderNotFound):
            pass
        return {"text": text[:MAX_DIFF_CHARS], "truncated": truncated, "files": files}

    def get_file_content(self, repo, path, ref=""):
        data = self.request("GET", f"/repos/{repo['full_name']}/contents/{self.q(path)}", params={"ref": ref or None})
        if isinstance(data, dict) and data.get("encoding") == "base64":
            return base64.b64decode(data.get("content") or "").decode("utf-8", errors="replace")
        return None

    def list_pipelines(self, repo, sha="", page=1, per_page=20):
        try:
            data = self.request(
                "GET", f"/repos/{repo['full_name']}/actions/runs", params={"page": page, "limit": per_page}
            )
        except ProviderNotFound:
            return []
        runs = data.get("workflow_runs") if isinstance(data, dict) else data or []
        result = []
        for run in runs:
            if sha and run.get("head_sha") != sha:
                continue
            result.append(
                {
                    "external_id": str(run.get("id", "")),
                    "name": run.get("name") or run.get("title") or "",
                    "status": PIPELINE_STATUS_MAP.get(_run_result(run), "pending"),
                    "sha": run.get("head_sha") or "",
                    "ref": run.get("head_branch") or "",
                    "url": run.get("html_url") or "",
                    "started_at": parse_iso(run.get("run_started_at") or run.get("started_at")),
                    "finished_at": parse_iso(run.get("updated_at")),
                }
            )
        return result

    # -- writes ---------------------------------------------------------
    def create_branch(self, repo, name, ref):
        return self.request(
            "POST",
            f"/repos/{repo['full_name']}/branches",
            json={"new_branch_name": name, "old_branch_name": ref},
        )

    def create_pull_request(self, repo, source_branch, target_branch, title, body="", draft=False):
        created = self.request(
            "POST",
            f"/repos/{repo['full_name']}/pulls",
            json={"head": source_branch, "base": target_branch, "title": title, "body": body, "draft": draft},
        )
        return self._normalize_pr(created, repo)

    def register_webhook(self, repo, url, secret, events=None):
        return self.request(
            "POST",
            f"/repos/{repo['full_name']}/hooks",
            json={
                "type": "gitea",
                "active": True,
                "events": events or self.WEBHOOK_EVENTS,
                "config": {"url": url, "content_type": "json", "secret": secret, "http_method": "post"},
            },
        )

    def delete_webhook(self, repo, webhook_id):
        self.request("DELETE", f"/repos/{repo['full_name']}/hooks/{webhook_id}")
