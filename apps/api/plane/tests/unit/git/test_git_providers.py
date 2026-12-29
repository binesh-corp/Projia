# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Unit tests for provider adapters and pure helpers (no database, no network)."""

import hashlib
import hmac
import json

import pytest

from plane.bgtasks.git_event_task import backoff_seconds
from plane.utils.git.gitea import GiteaProvider
from plane.utils.git.github import GitHubProvider
from plane.utils.git.gitlab import GitLabProvider
from plane.utils.git.linking import extract_work_item_refs

pytestmark = pytest.mark.unit


class FakeConnection:
    def __init__(self, provider, base_url="", auth_type="token", token="tok", secret="s3cret"):
        self.provider = provider
        self.base_url = base_url
        self.auth_type = auth_type
        self._token = token
        self._secret = secret

    def get_access_token(self):
        return self._token

    def get_webhook_secret(self):
        return self._secret

    def get_app_private_key(self):
        return ""


def make(provider_cls, **kwargs):
    return provider_cls(FakeConnection(provider_cls.provider, **kwargs))


def sign(secret, body: bytes) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


# -- signatures ---------------------------------------------------------


def test_github_signature_accepts_valid_and_rejects_tampered():
    provider = make(GitHubProvider)
    body = b'{"zen": "hi"}'
    headers = {"X-Hub-Signature-256": f"sha256={sign('s3cret', body)}"}
    assert provider.verify_webhook(headers, body) is True
    assert provider.verify_webhook({"X-Hub-Signature-256": "sha256=" + "0" * 64}, body) is False
    assert provider.verify_webhook({"X-Hub-Signature-256": sign("s3cret", body)}, body) is False
    assert provider.verify_webhook({}, body) is False


def test_gitlab_token_verification():
    provider = make(GitLabProvider)
    assert provider.verify_webhook({"X-Gitlab-Token": "s3cret"}, b"{}") is True
    assert provider.verify_webhook({"X-Gitlab-Token": "wrong"}, b"{}") is False
    assert provider.verify_webhook({}, b"{}") is False


def test_gitea_signature_plain_and_prefixed():
    provider = make(GiteaProvider)
    body = b'{"ref": "refs/heads/main"}'
    digest = sign("s3cret", body)
    assert provider.verify_webhook({"X-Gitea-Signature": digest}, body) is True
    assert provider.verify_webhook({"X-Gitea-Signature": f"sha256={digest}"}, body) is True
    assert provider.verify_webhook({"X-Gitea-Signature": sign("other", body)}, body) is False
    assert provider.verify_webhook({}, body) is False


def test_missing_secret_fails_closed():
    for cls in (GitHubProvider, GitLabProvider, GiteaProvider):
        provider = cls(FakeConnection(cls.provider, secret=""))
        body = b"{}"
        headers = {
            "X-Hub-Signature-256": "sha256=" + sign("", body),
            "X-Gitlab-Token": "",
            "X-Gitea-Signature": sign("", body),
        }
        assert provider.verify_webhook(headers, body) is False


# -- event normalization -----------------------------------------------


def test_github_parse_merged_pull_request():
    provider = make(GitHubProvider)
    payload = {
        "action": "closed",
        "repository": {"id": 42, "full_name": "acme/app"},
        "pull_request": {"id": 7, "number": 3, "merged": True, "state": "closed"},
    }
    event = provider.parse_event(
        {"X-GitHub-Event": "pull_request", "X-GitHub-Delivery": "abc-123"}, payload, json.dumps(payload).encode()
    )
    assert event.type == "pull_request.merged"
    assert event.action == "merged"
    assert event.delivery_id == "abc-123"
    assert event.repo_external_id == "42"
    assert event.repo_full_name == "acme/app"


def test_github_parse_push_and_workflow():
    provider = make(GitHubProvider)
    push = provider.parse_event({"X-GitHub-Event": "push", "X-GitHub-Delivery": "d1"}, {"repository": {"id": 1}}, b"{}")
    assert push.type == "push"
    workflow = provider.parse_event(
        {"X-GitHub-Event": "workflow_run", "X-GitHub-Delivery": "d2"}, {"repository": {"id": 1}}, b"{}"
    )
    assert workflow.type == "pipeline.completed"


def test_gitlab_parse_merge_request_actions():
    provider = make(GitLabProvider)
    payload = {
        "object_kind": "merge_request",
        "project": {"id": 9, "path_with_namespace": "team/svc"},
        "object_attributes": {"id": 100, "iid": 5, "action": "merge", "state": "merged"},
    }
    event = provider.parse_event(
        {"X-Gitlab-Event": "Merge Request Hook", "X-Gitlab-Event-UUID": "uuid-1"}, payload, b"{}"
    )
    assert event.type == "pull_request.merged"
    assert event.delivery_id == "uuid-1"
    assert event.repo_external_id == "9"


def test_gitlab_parse_push_pipeline_and_fallback_delivery_id():
    provider = make(GitLabProvider)
    payload = {"project": {"id": 9}, "checkout_sha": "abc"}
    event = provider.parse_event({"X-Gitlab-Event": "Push Hook"}, payload, b"{}")
    assert event.type == "push"
    assert "9" in event.delivery_id and "abc" in event.delivery_id

    pipeline_event = provider.parse_event(
        {"X-Gitlab-Event": "Pipeline Hook", "X-Gitlab-Event-UUID": "p1"},
        {"project": {"id": 9}, "object_attributes": {"id": 1}},
        b"{}",
    )
    assert pipeline_event.type == "pipeline.completed"


def test_gitea_parse_merged_pull_request_and_push():
    provider = make(GiteaProvider)
    payload = {
        "action": "closed",
        "repository": {"id": 11, "full_name": "org/repo"},
        "pull_request": {"id": 3, "number": 2, "merged": True},
    }
    event = provider.parse_event({"X-Gitea-Event": "pull_request", "X-Gitea-Delivery": "g1"}, payload, b"{}")
    assert event.type == "pull_request.merged"
    assert event.delivery_id == "g1"

    push = provider.parse_event({"X-Gitea-Event": "push", "X-Gitea-Delivery": "g2"}, {"repository": {"id": 11}}, b"{}")
    assert push.type == "push"


# -- payload extraction ------------------------------------------------


def test_extract_pull_request_shapes():
    github = make(GitHubProvider)
    gh = github.extract_pull_request(
        {
            "repository": {"full_name": "acme/app"},
            "pull_request": {
                "id": 1,
                "number": 4,
                "title": "P-1 add login",
                "body": "body",
                "state": "closed",
                "merged": True,
                "draft": False,
                "base": {"ref": "main"},
                "head": {"ref": "P-1-login"},
                "user": {"login": "dev"},
                "html_url": "https://github.com/acme/app/pull/4",
                "mergeable": None,
                "merged_at": "2026-01-01T00:00:00Z",
            },
        }
    )
    assert gh["state"] == "merged"
    assert gh["number"] == 4
    assert gh["source_branch"] == "P-1-login"

    gitlab = make(GitLabProvider)
    gl = gitlab.extract_pull_request(
        {
            "user": {"name": "Dev", "username": "dev"},
            "object_attributes": {
                "id": 10,
                "iid": 2,
                "title": "Draft: P-1 work",
                "state": "opened",
                "action": "open",
                "source_branch": "P-1-work",
                "target_branch": "main",
                "url": "https://gitlab.com/team/svc/-/merge_requests/2",
            },
        }
    )
    assert gl["state"] == "open"
    assert gl["is_draft"] is True

    gitea = make(GiteaProvider)
    gt = gitea.extract_pull_request(
        {
            "pull_request": {
                "id": 5,
                "number": 6,
                "title": "P-1",
                "state": "closed",
                "merged": False,
                "base": {"ref": "main"},
                "head": {"ref": "P-1"},
                "user": {"login": "dev"},
                "html_url": "https://gitea.example/org/repo/pulls/6",
            }
        }
    )
    assert gt["state"] == "closed"


def test_extract_push_commits():
    for provider in (make(GitHubProvider), make(GitLabProvider), make(GiteaProvider)):
        if isinstance(provider, (GitHubProvider, GiteaProvider)):
            payload = {
                "repository": {"id": 1, "full_name": "o/r"},
                "ref": "refs/heads/P-5-feature",
                "before": "0" * 40,
                "after": "a" * 40,
                "created": True,
                "commits": [
                    {"id": "b" * 40, "message": "P-5 fix\n\nmore", "author": {"name": "A", "email": "a@e.com"}}
                ],
            }
        else:
            payload = {
                "project": {"id": 1, "path_with_namespace": "o/r"},
                "ref": "refs/heads/P-5-feature",
                "before": "0" * 40,
                "after": "a" * 40,
                "commits": [{"id": "b" * 40, "message": "P-5 fix", "author": {"name": "A", "email": "a@e.com"}}],
            }
        data = provider.extract_push(payload)
        assert data["branch"] == "P-5-feature"
        assert data["created"] is True
        assert data["commits"][0]["title"] == "P-5 fix"
        assert data["commits"][0]["sha"] == "b" * 40


def test_extract_pipeline_status_mapping():
    github = make(GitHubProvider)
    data = github.extract_pipeline(
        {"workflow_run": {"id": 8, "name": "CI", "conclusion": "failure", "head_sha": "abc"}}
    )
    assert data["status"] == "failed"

    gitlab = make(GitLabProvider)
    data = gitlab.extract_pipeline(
        {"project": {"web_url": "https://gitlab.com/g"}, "object_attributes": {"id": 2, "status": "success"}}
    )
    assert data["status"] == "success"

    gitea = make(GiteaProvider)
    data = gitea.extract_pipeline({"workflow_run": {"id": 3, "status": "cancelled"}})
    assert data["status"] == "canceled"


# -- URL construction & error mapping ----------------------------------


def test_github_enterprise_api_root():
    provider = GitHubProvider(FakeConnection("github", base_url="https://ghe.example.com"))
    assert provider.host == "https://ghe.example.com/api/v3"
    assert provider.web_host == "https://ghe.example.com"


def test_gitlab_and_gitea_roots():
    gitlab = GitLabProvider(FakeConnection("gitlab", base_url="https://git.example.com/"))
    assert gitlab.host == "https://git.example.com"
    gitea = GiteaProvider(FakeConnection("gitea", base_url="https://code.example.com"))
    assert gitea.host == "https://code.example.com"


def test_request_maps_http_status_to_provider_errors(monkeypatch):
    from plane.utils.git import base as git_base

    class Resp:
        def __init__(self, code, headers=None, content=b"{}"):
            self.status_code = code
            self.headers = headers or {}
            self.content = content
            self.text = content.decode()

    provider = make(GitHubProvider)
    for code, expected in (
        (401, git_base.ProviderAuthError),
        (404, git_base.ProviderNotFound),
        (429, git_base.ProviderRateLimited),
    ):
        monkeypatch.setattr(git_base, "pinned_fetch", lambda *a, _c=code, **k: Resp(_c))
        with pytest.raises(expected):
            provider.request("GET", "/user")


# -- linking helpers ---------------------------------------------------


def test_extract_work_item_refs_only_known_identifiers():
    refs = extract_work_item_refs(
        ["fix P-125 login", "utf-8 encoding", "branch p-9-wip", "AP-7 and APX-8"],
        ["P", "AP"],
    )
    assert refs == {("P", 125), ("P", 9), ("AP", 7)}


def test_extract_work_item_refs_no_identifiers():
    assert extract_work_item_refs(["fix P-1"], []) == set()


def test_backoff_grows_and_is_bounded():
    first = backoff_seconds(1)
    second = backoff_seconds(2)
    assert 30 <= first <= 36
    assert 60 <= second <= 66
    assert backoff_seconds(50) <= 3605
