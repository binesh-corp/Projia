# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""GitLab adapter (gitlab.com and self-hosted /api/v4)."""

# Python imports

# Module imports
from .base import (
    BaseGitProvider,
    NormalizedEvent,
    constant_time_equal,
    header,
    is_zero_sha,
    parse_iso,
)

MAX_DIFF_CHARS = 200_000

PIPELINE_STATUS_MAP = {
    "created": "pending",
    "waiting_for_resource": "pending",
    "preparing": "pending",
    "pending": "pending",
    "running": "running",
    "success": "success",
    "failed": "failed",
    "canceled": "canceled",
    "cancelled": "canceled",
    "skipped": "skipped",
    "manual": "pending",
}


class GitLabProvider(BaseGitProvider):
    provider = "gitlab"
    default_host = "https://gitlab.com"
    BRANCH_TREE_PATH = "/-/tree/"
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
        "webhook_signature": "token",
        "github_app": False,
        "oauth": True,
    }
    WEBHOOK_EVENTS = [
        "push_events",
        "merge_requests_events",
        "note_events",
        "pipeline_events",
        "job_events",
        "tag_push_events",
    ]

    @property
    def api_root(self) -> str:
        return f"{self.host}/api/v4"

    def auth_headers(self):
        if self.connection.auth_type == "oauth":
            return {"Authorization": f"Bearer {self.token}"}
        return {"PRIVATE-TOKEN": self.token}

    def request(self, method, path, **kwargs):
        return super().request(method, f"/api/v4{path}", **kwargs)

    # -- webhooks -------------------------------------------------------
    def verify_webhook(self, headers, body: bytes) -> bool:
        secret = self.connection.get_webhook_secret()
        provided = header(headers, "X-Gitlab-Token")
        if not secret or not provided:
            return False
        return constant_time_equal(provided, secret)

    def parse_event(self, headers, payload: dict, body: bytes) -> NormalizedEvent:
        raw_event = header(headers, "X-Gitlab-Event")
        project = payload.get("project") or {}
        delivery_id = header(headers, "X-Gitlab-Event-UUID") or header(headers, "X-Gitlab-Webhook-UUID")
        if not delivery_id:
            attrs = payload.get("object_attributes") or {}
            delivery_id = ":".join(
                str(part)
                for part in (
                    raw_event or "event",
                    project.get("id", ""),
                    attrs.get("id", ""),
                    payload.get("checkout_sha") or payload.get("after") or "",
                )
            )

        action = payload.get("action", "") if isinstance(payload, dict) else ""
        if raw_event == "Push Hook":
            normalized = "push"
        elif raw_event == "Merge Request Hook":
            attrs = payload.get("object_attributes") or {}
            action = attrs.get("action") or action
            mapping = {
                "open": "pull_request.opened",
                "close": "pull_request.closed",
                "reopen": "pull_request.reopened",
                "merge": "pull_request.merged",
                "update": "pull_request.updated",
                "approved": "pull_request.review_submitted",
                "unapproved": "pull_request.updated",
            }
            normalized = mapping.get(action, "pull_request.updated")
        elif raw_event == "Pipeline Hook":
            normalized = "pipeline.completed"
        elif raw_event == "Job Hook":
            normalized = "pipeline.completed"
        elif raw_event == "Tag Push Hook":
            normalized = "tag"
        elif raw_event == "Note Hook":
            normalized = "note"
        else:
            normalized = raw_event or "unknown"

        return NormalizedEvent(
            provider=self.provider,
            type=normalized,
            action=action,
            delivery_id=delivery_id,
            repo_external_id=str(project.get("id", "")),
            repo_full_name=project.get("path_with_namespace", ""),
            raw_event=raw_event,
            data=payload if isinstance(payload, dict) else {},
        )

    # -- payload extraction --------------------------------------------
    def _pr_state(self, attrs):
        action = (attrs.get("action") or "").lower()
        state = (attrs.get("state") or "").lower()
        if action == "merge" or state == "merged":
            return "merged"
        if action == "close" or state == "closed":
            return "closed"
        return "open"

    def extract_pull_request(self, payload):
        attrs = payload.get("object_attributes") or {}
        if not attrs:
            return None
        user = payload.get("user") or {}
        merge_status = attrs.get("merge_status") or attrs.get("detailed_merge_status") or ""
        title = attrs.get("title") or ""
        return {
            "external_id": str(attrs.get("id", "")),
            "number": attrs.get("iid"),
            "title": title,
            "body": attrs.get("description") or "",
            "state": self._pr_state(attrs),
            "is_draft": bool(attrs.get("draft") or attrs.get("work_in_progress") or title.lower().startswith("draft:")),
            "source_branch": attrs.get("source_branch") or "",
            "target_branch": attrs.get("target_branch") or "",
            "author_name": user.get("name") or user.get("username") or "",
            "author_username": user.get("username") or "",
            "url": attrs.get("url") or "",
            "additions": None,
            "deletions": None,
            "changed_files": None,
            "commits_count": None,
            "mergeable": None if not merge_status else merge_status in ("can_be_merged", "mergeable"),
            "has_conflicts": merge_status in ("cannot_be_merged", "conflict"),
            "merged_at": parse_iso(attrs.get("merged_at")),
            "closed_at": parse_iso(attrs.get("closed_at")),
        }

    def extract_review(self, payload):
        # GitLab has no review object; an approval arrives as a Merge Request Hook with action "approved".
        attrs = payload.get("object_attributes") or {}
        if (attrs.get("action") or "").lower() != "approved":
            return None
        user = payload.get("user") or {}
        return {
            "pr_number": attrs.get("iid"),
            "external_id": f"approval-{user.get('id', '')}",
            "reviewer_name": user.get("name") or user.get("username") or "",
            "reviewer_username": user.get("username") or "",
            "state": "approved",
            "body": "",
            "url": attrs.get("url") or "",
            "submitted_at": parse_iso(attrs.get("updated_at")),
        }

    def extract_pipeline(self, payload):
        attrs = payload.get("object_attributes") or {}
        project = payload.get("project") or {}
        if not attrs:
            return None
        web_url = project.get("web_url") or self.host
        pipeline_id = attrs.get("id")
        return {
            "external_id": str(pipeline_id or ""),
            "name": attrs.get("name") or attrs.get("ref") or "",
            "status": PIPELINE_STATUS_MAP.get((attrs.get("status") or "").lower(), "pending"),
            "sha": attrs.get("sha") or "",
            "ref": attrs.get("ref") or "",
            "url": attrs.get("url") or f"{web_url}/-/pipelines/{pipeline_id}" if pipeline_id else "",
            "started_at": parse_iso(attrs.get("started_at") or attrs.get("created_at")),
            "finished_at": parse_iso(attrs.get("finished_at")),
            "pr_number": None,
            "source": "pipeline",
        }

    def extract_push(self, payload):
        project = payload.get("project") or {}
        ref = payload.get("ref") or ""
        prefix = "refs/heads/"
        branch = ref[len(prefix) :] if ref.startswith(prefix) else ""
        commits = []
        for item in payload.get("commits") or []:
            author = item.get("author") or {}
            message = item.get("message") or ""
            commits.append(
                {
                    "sha": item.get("id") or "",
                    "message": message,
                    "title": message.splitlines()[0] if message else "",
                    "author_name": author.get("name") or "",
                    "author_email": author.get("email") or "",
                    "url": item.get("url") or "",
                    "committed_at": parse_iso(item.get("timestamp")),
                }
            )
        return {
            "repo_external_id": str(project.get("id", "")),
            "repo_full_name": project.get("path_with_namespace") or "",
            "branch": branch,
            "ref": ref,
            "before": payload.get("before") or "",
            "after": payload.get("after") or "",
            "deleted": payload.get("after") == "0" * 40,
            "created": is_zero_sha(payload.get("before")),
            "forced": payload.get("forced", False),
            "commits": commits,
        }

    # -- reads ----------------------------------------------------------
    def _project_id(self, repo) -> str:
        project_id = repo.get("external_id") or repo.get("id")
        # A repository typed by hand has no id yet; the API also takes the URL-encoded path.
        return str(project_id) if project_id else self.q(repo.get("full_name") or "")

    def verify_credentials(self):
        user = self.request("GET", "/user")
        return {"login": user.get("username", ""), "name": user.get("name", ""), "url": user.get("web_url", "")}

    def _normalize_repo(self, item):
        return {
            "external_id": str(item.get("id", "")),
            "name": item.get("name") or item.get("path") or "",
            "full_name": item.get("path_with_namespace") or "",
            "url": item.get("web_url") or "",
            "clone_url": item.get("http_url_to_repo") or "",
            "default_branch": item.get("default_branch") or "main",
            "is_private": (item.get("visibility") or "private") != "public",
        }

    def list_repositories(self, page=1, per_page=100):
        items = self.request(
            "GET",
            "/projects",
            params={
                "membership": "true",
                "simple": "true",
                "page": page,
                "per_page": per_page,
                "order_by": "last_activity_at",
            },
        )
        return [self._normalize_repo(item) for item in items]

    def get_repository(self, repo):
        return self._normalize_repo(self.request("GET", f"/projects/{self._project_id(repo)}"))

    def list_branches(self, repo, page=1, per_page=100):
        pid = self._project_id(repo)
        items = self.request("GET", f"/projects/{pid}/repository/branches", params={"page": page, "per_page": per_page})
        return [
            {
                "name": item.get("name") or "",
                "head_sha": (item.get("commit") or {}).get("id") or "",
                "is_default": bool(item.get("default")) or item.get("name") == repo.get("default_branch"),
                "url": self.branch_url(repo.get("url") or self.host, item.get("name") or ""),
            }
            for item in items
        ]

    def get_commit(self, repo, sha):
        pid = self._project_id(repo)
        item = self.request("GET", f"/projects/{pid}/repository/commits/{self.q(sha)}")
        message = item.get("message") or ""
        return {
            "sha": item.get("id") or sha,
            "message": message,
            "title": item.get("title") or (message.splitlines()[0] if message else ""),
            "author_name": item.get("author_name") or "",
            "author_email": item.get("author_email") or "",
            "url": item.get("web_url") or f"{repo.get('url') or self.host}/-/commit/{item.get('id') or sha}",
            "committed_at": parse_iso(item.get("committed_date") or item.get("created_at")),
        }

    def _normalize_pr(self, item, repo):
        title = item.get("title") or ""
        state = (item.get("state") or "opened").lower()
        mapping = {"opened": "open", "open": "open", "closed": "closed", "merged": "merged", "locked": "closed"}
        merge_status = item.get("detailed_merge_status") or item.get("merge_status") or ""
        return {
            "external_id": str(item.get("id", "")),
            "number": item.get("iid"),
            "title": title,
            "body": item.get("description") or "",
            "state": mapping.get(state, "open"),
            "is_draft": bool(item.get("draft") or item.get("work_in_progress") or title.lower().startswith("draft:")),
            "source_branch": item.get("source_branch") or "",
            "target_branch": item.get("target_branch") or "",
            "author_name": (item.get("author") or {}).get("name") or "",
            "author_username": (item.get("author") or {}).get("username") or "",
            "url": item.get("web_url") or f"{repo.get('url') or self.host}/-/merge_requests/{item.get('iid')}",
            "additions": item.get("additions"),
            "deletions": item.get("deletions"),
            "changed_files": item.get("changes_count") if isinstance(item.get("changes_count"), int) else None,
            "commits_count": None,
            "mergeable": None if not merge_status else merge_status in ("mergeable", "can_be_merged"),
            "has_conflicts": merge_status in ("conflict", "cannot_be_merged"),
            "merged_at": parse_iso(item.get("merged_at")),
            "closed_at": parse_iso(item.get("closed_at")),
        }

    def get_pull_request(self, repo, number):
        pid = self._project_id(repo)
        item = self.request("GET", f"/projects/{pid}/merge_requests/{number}")
        return self._normalize_pr(item, repo)

    def list_pull_requests(self, repo, state="open", page=1, per_page=50):
        pid = self._project_id(repo)
        api_state = {"open": "opened", "closed": "closed", "merged": "merged"}.get(state, "opened")
        items = self.request(
            "GET", f"/projects/{pid}/merge_requests", params={"state": api_state, "page": page, "per_page": per_page}
        )
        return [self._normalize_pr(item, repo) for item in items]

    def get_pull_request_diff(self, repo, number):
        pid = self._project_id(repo)
        data = self.request("GET", f"/projects/{pid}/merge_requests/{number}/changes")
        changes = data.get("changes") or []
        parts = []
        files = []
        truncated = len(changes) >= 100
        total = 0
        for change in changes:
            diff = change.get("diff") or ""
            total += len(diff)
            if total > MAX_DIFF_CHARS:
                truncated = True
            parts.append(f"diff --git a/{change.get('old_path')} b/{change.get('new_path')}\n{diff}")
            files.append(
                {
                    "path": change.get("new_path") or change.get("old_path") or "",
                    "status": "added"
                    if change.get("new_file")
                    else ("deleted" if change.get("deleted_file") else "modified"),
                    "additions": None,
                    "deletions": None,
                }
            )
        return {"text": "\n".join(parts)[:MAX_DIFF_CHARS], "truncated": truncated, "files": files}

    def get_file_content(self, repo, path, ref=""):
        pid = self._project_id(repo)
        response = self.request(
            "GET",
            f"/projects/{pid}/repository/files/{self.q(path)}/raw",
            params={"ref": ref or repo.get("default_branch") or "main"},
            raw=True,
        )
        return response.text

    def list_pipelines(self, repo, sha="", page=1, per_page=20):
        pid = self._project_id(repo)
        params = {"page": page, "per_page": per_page}
        if sha:
            params["sha"] = sha
        items = self.request("GET", f"/projects/{pid}/pipelines", params=params)
        return [
            {
                "external_id": str(item.get("id", "")),
                "name": item.get("ref") or "",
                "status": PIPELINE_STATUS_MAP.get((item.get("status") or "").lower(), "pending"),
                "sha": item.get("sha") or "",
                "ref": item.get("ref") or "",
                "url": item.get("web_url") or "",
                "started_at": parse_iso(item.get("created_at")),
                "finished_at": parse_iso(item.get("updated_at")),
            }
            for item in items
        ]

    # -- writes ---------------------------------------------------------
    def create_branch(self, repo, name, ref):
        pid = self._project_id(repo)
        return self.request("POST", f"/projects/{pid}/repository/branches", json={"branch": name, "ref": ref})

    def create_pull_request(self, repo, source_branch, target_branch, title, body="", draft=False):
        pid = self._project_id(repo)
        created = self.request(
            "POST",
            f"/projects/{pid}/merge_requests",
            json={
                "source_branch": source_branch,
                "target_branch": target_branch,
                "title": f"Draft: {title}" if draft else title,
                "description": body,
            },
        )
        return self._normalize_pr(created, repo)

    def register_webhook(self, repo, url, secret, events=None):
        pid = self._project_id(repo)
        payload = {
            "url": url,
            "token": secret,
            "enable_ssl_verification": True,
            "push_events": True,
            "merge_requests_events": True,
            "note_events": True,
            "pipeline_events": True,
            "job_events": True,
            "tag_push_events": True,
        }
        return self.request("POST", f"/projects/{pid}/hooks", json=payload)

    def delete_webhook(self, repo, webhook_id):
        pid = self._project_id(repo)
        self.request("DELETE", f"/projects/{pid}/hooks/{webhook_id}")
