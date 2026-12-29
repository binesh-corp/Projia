# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for git automation rules: every trigger, state history, blocking, and the rule API."""

import hashlib
import hmac
import json

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from plane.bgtasks.git_event_task import handle_git_event
from plane.db.models import (
    GitAuditLog,
    GitAutomationRule,
    GitConnection,
    GitEvent,
    GitProjectMapping,
    GitPullRequest,
    Issue,
    IssueRelation,
    State,
    StateGroup,
)
from plane.tests.contract.app.test_git_integration_app import (
    _pr_payload,
    _push_payload,
    _setup,
    _webhook_url,
)
from plane.utils.git import automation
from plane.utils.git.automation import REVIEW_KINDS, classify
from plane.utils.git.base import ProviderError
from plane.utils.git.gitea import GiteaProvider
from plane.utils.git.github import GitHubProvider
from plane.utils.git.gitlab import GitLabProvider

pytestmark = pytest.mark.contract


class FakeConnection:
    def __init__(self, provider, base_url=""):
        self.provider = provider
        self.base_url = base_url
        self.auth_type = "token"

    def get_access_token(self):
        return "tok"

    def get_webhook_secret(self):
        return "s3cret"


@pytest.fixture(autouse=True)
def fresh_throttle():
    """The webhook receiver throttles by cache counter; each test here posts several deliveries."""
    from django.core.cache import cache

    cache.clear()
    yield
    cache.clear()


@pytest.fixture(autouse=True)
def offline_github(monkeypatch):
    """Webhook handling falls back to the payload when the provider API is unreachable."""

    def offline(self, repo, number):
        raise ProviderError("offline")

    for provider in (GitHubProvider, GiteaProvider, GitLabProvider):
        monkeypatch.setattr(provider, "get_pull_request", offline)


@pytest.fixture
def feature_on(monkeypatch):
    monkeypatch.setattr("plane.app.permissions.feature_gate.feature_gate_rejection", lambda workspace, code: None)


@pytest.fixture
def no_queue(monkeypatch):
    enqueued = []
    monkeypatch.setattr("plane.app.views.git.enqueue_git_event", lambda event_id: enqueued.append(str(event_id)))
    return enqueued


@pytest.fixture
def activity_calls(monkeypatch):
    calls = {"issue": [], "model": []}

    class Recorder:
        def __init__(self, key):
            self.key = key

        def delay(self, **kwargs):
            calls[self.key].append(kwargs)

    monkeypatch.setattr(automation, "issue_activity", Recorder("issue"))
    monkeypatch.setattr(automation, "model_activity", Recorder("model"))
    return calls


def _state(project, workspace, name, group):
    return State.objects.create(name=name, group=group, color="#000000", project=project, workspace=workspace)


def _rule(project, workspace, repository, trigger, target, enabled=True):
    return GitAutomationRule.objects.create(
        project=project,
        workspace=workspace,
        name=f"rule {trigger}",
        repository=repository,
        trigger=trigger,
        action_type="set_state",
        action_config={"state_id": str(target.id)},
        is_enabled=enabled,
    )


def _signed_post(client, connection, header, payload, delivery):
    body = json.dumps(payload).encode()
    signature = "sha256=" + hmac.new(b"hook-secret", body, hashlib.sha256).hexdigest()
    response = client.post(
        _webhook_url(connection),
        data=body,
        content_type="application/json",
        HTTP_X_HUB_SIGNATURE_256=signature,
        HTTP_X_GITHUB_EVENT=header,
        HTTP_X_GITHUB_DELIVERY=delivery,
    )
    assert response.status_code == status.HTTP_202_ACCEPTED, response.content
    return GitEvent.objects.get(connection=connection, delivery_id=delivery)


def _deliver(client, connection, header, payload, delivery):
    event = _signed_post(client, connection, header, payload, delivery)
    handle_git_event(event)
    return event


def _pr_action(action, merged=False):
    payload = _pr_payload(merged=merged)
    payload["action"] = action
    if action == "closed" and not merged:
        payload["pull_request"]["state"] = "closed"
    if action == "opened" or action == "reopened":
        payload["pull_request"]["state"] = "open"
        payload["pull_request"]["merged"] = False
        payload["pull_request"]["merged_at"] = None
    return payload


def _review_payload(state):
    return {
        "action": "submitted",
        "repository": {"id": 42, "full_name": "acme/app"},
        "pull_request": _pr_payload(merged=False)["pull_request"],
        "review": {
            "id": 901,
            "state": state,
            "body": "",
            "user": {"login": "reviewer"},
            "html_url": "https://github.com/acme/app/pull/4#pullrequestreview-901",
            "submitted_at": "2026-01-02T00:00:00Z",
        },
    }


def _run_payload(conclusion, check_run=False):
    run = {
        "id": 555 if not check_run else 601,
        "name": "CI",
        "status": "completed",
        "conclusion": conclusion,
        "head_sha": "a" * 40,
        "head_branch": "P-125-login",
        "html_url": "https://github.com/acme/app/actions/runs/555",
        "run_started_at": "2026-01-02T00:00:00Z",
        "updated_at": "2026-01-02T00:05:00Z",
        "pull_requests": [{"number": 4}],
    }
    key = "check_run" if check_run else "workflow_run"
    return {"action": "completed", "repository": {"id": 42, "full_name": "acme/app"}, key: run}


TRIGGER_CASES = [
    ("pull_request.opened", "pull_request", lambda: _pr_action("opened")),
    ("pull_request.reopened", "pull_request", lambda: _pr_action("reopened")),
    ("pull_request.merged", "pull_request", lambda: _pr_payload(merged=True)),
    ("pull_request.closed", "pull_request", lambda: _pr_action("closed")),
    ("review.approved", "pull_request_review", lambda: _review_payload("approved")),
    ("review.changes_requested", "pull_request_review", lambda: _review_payload("changes_requested")),
    ("pipeline.success", "workflow_run", lambda: _run_payload("success")),
    ("pipeline.failed", "workflow_run", lambda: _run_payload("failure")),
    ("branch.created", "push", lambda: _push_payload()),
]


@pytest.mark.django_db
@pytest.mark.parametrize("trigger,header,payload_for", TRIGGER_CASES, ids=[case[0] for case in TRIGGER_CASES])
def test_trigger_moves_task(trigger, header, payload_for, workspace, create_user, no_queue, activity_calls):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    client = APIClient()
    # An earlier opened PR gives reviews and pipelines a pull request to attach to.
    _deliver(client, connection, "pull_request", _pr_action("opened"), "pre-open")
    target = _state(project, workspace, "In Progress", StateGroup.STARTED)
    _rule(project, workspace, repository, trigger, target)

    _deliver(client, connection, header, payload_for(), f"case-{trigger}")

    work_item.refresh_from_db()
    assert work_item.state_id == target.id


@pytest.mark.django_db
def test_passing_github_check_run_does_not_fire_success(workspace, create_user, no_queue, activity_calls):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    client = APIClient()
    _deliver(client, connection, "pull_request", _pr_action("opened"), "pre-open")
    passed = _state(project, workspace, "Passed", StateGroup.STARTED)
    failed = _state(project, workspace, "Failing", StateGroup.STARTED)
    _rule(project, workspace, repository, "pipeline.success", passed)
    _rule(project, workspace, repository, "pipeline.failed", failed)

    _deliver(client, connection, "check_run", _run_payload("success", check_run=True), "check-pass")
    work_item.refresh_from_db()
    assert work_item.state_id != passed.id

    _deliver(client, connection, "check_run", _run_payload("failure", check_run=True), "check-fail")
    work_item.refresh_from_db()
    assert work_item.state_id == failed.id


@pytest.mark.django_db
def test_state_change_records_history_and_completion(workspace, create_user, activity_calls):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    done = _state(project, workspace, "Done", StateGroup.COMPLETED)
    _rule(project, workspace, repository, "pull_request.merged", done)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="merged-history",
        event_type="pull_request.merged",
        payload=_pr_payload(merged=True),
    )

    handle_git_event(event)

    work_item.refresh_from_db()
    assert work_item.state_id == done.id
    assert work_item.completed_at is not None
    assert len(activity_calls["issue"]) == 1
    issue_call = activity_calls["issue"][0]
    assert issue_call["type"] == "issue.activity.updated"
    assert json.loads(issue_call["requested_data"]) == {"state_id": str(done.id)}
    assert len(activity_calls["model"]) == 1
    assert GitAuditLog.objects.filter(action="automation.set_state").count() == 1


@pytest.mark.django_db
def test_blocked_work_item_is_not_moved(workspace, create_user, activity_calls):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    # The blocker needs a state to count as open; the project has none until a default one exists.
    State.objects.create(
        name="Backlog", group=StateGroup.BACKLOG, color="#000000", project=project, workspace=workspace, default=True
    )
    blocker = Issue.objects.create(project=project, workspace=workspace, name="Blocker")
    IssueRelation.objects.create(
        issue=work_item,
        related_issue=blocker,
        project_id=project.id,
        workspace_id=workspace.id,
        relation_type="blocked_by",
    )
    started = _state(project, workspace, "In Progress", StateGroup.STARTED)
    original_state_id = work_item.state_id
    _rule(project, workspace, repository, "pull_request.merged", started)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="blocked-merge",
        event_type="pull_request.merged",
        payload=_pr_payload(merged=True),
    )

    handle_git_event(event)

    work_item.refresh_from_db()
    assert work_item.state_id == original_state_id
    assert GitAuditLog.objects.filter(action="automation.blocked").count() == 1
    assert activity_calls["issue"] == []


@pytest.mark.django_db
def test_late_opened_event_does_not_reopen_merged_pr(workspace, create_user, no_queue, activity_calls):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    client = APIClient()
    _deliver(client, connection, "pull_request", _pr_payload(merged=True), "merged-first")
    target = _state(project, workspace, "Reopened", StateGroup.STARTED)
    _rule(project, workspace, repository, "pull_request.opened", target)
    # A genuine open snapshot (state open, merged false), delivered late, while the provider fetch fails.
    _deliver(client, connection, "pull_request", _pr_action("opened"), "late-opened")

    work_item.refresh_from_db()
    assert work_item.state_id != target.id
    assert GitPullRequest.objects.get(external_id="99").state == "merged"


@pytest.mark.django_db
def test_state_move_keeps_work_item_creator(workspace, create_user, activity_calls):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    Issue.objects.filter(id=work_item.id).update(created_by=create_user)
    done = _state(project, workspace, "Done", StateGroup.COMPLETED)
    _rule(project, workspace, repository, "pull_request.merged", done)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="creator-kept",
        event_type="pull_request.merged",
        payload=_pr_payload(merged=True),
    )

    handle_git_event(event)

    work_item.refresh_from_db()
    assert work_item.state_id == done.id
    assert work_item.created_by_id == create_user.id
    assert work_item.updated_by_id == create_user.id


@pytest.mark.django_db
def test_open_sub_items_block_a_completed_move(workspace, create_user, activity_calls):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    State.objects.create(
        name="Backlog", group=StateGroup.BACKLOG, color="#000000", project=project, workspace=workspace, default=True
    )
    started = _state(project, workspace, "In Progress", StateGroup.STARTED)
    Issue.objects.create(project=project, workspace=workspace, name="Open child", parent=work_item, state=started)
    done = _state(project, workspace, "Done", StateGroup.COMPLETED)
    # Creating the child rolls the parent up to its state, so compare with what is stored now.
    work_item.refresh_from_db()
    original_state_id = work_item.state_id
    _rule(project, workspace, repository, "pull_request.merged", done)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="open-children",
        event_type="pull_request.merged",
        payload=_pr_payload(merged=True),
    )

    handle_git_event(event)

    work_item.refresh_from_db()
    assert work_item.state_id == original_state_id
    blocked = GitAuditLog.objects.get(action="automation.blocked")
    assert blocked.metadata["reason"] == "open_children"


@pytest.mark.django_db
def test_archived_work_item_is_not_moved(workspace, create_user, activity_calls):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    Issue.objects.filter(id=work_item.id).update(archived_at=timezone.now())
    original_state_id = work_item.state_id
    started = _state(project, workspace, "In Progress", StateGroup.STARTED)
    _rule(project, workspace, repository, "pull_request.merged", started)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="archived",
        event_type="pull_request.merged",
        payload=_pr_payload(merged=True),
    )

    handle_git_event(event)

    work_item.refresh_from_db()
    assert work_item.state_id == original_state_id
    assert activity_calls["issue"] == []


def _signed_gitea_post(client, connection, header, payload, delivery):
    body = json.dumps(payload).encode()
    signature = hmac.new(b"hook-secret", body, hashlib.sha256).hexdigest()
    response = client.post(
        _webhook_url(connection),
        data=body,
        content_type="application/json",
        HTTP_X_GITEA_SIGNATURE=signature,
        HTTP_X_GITEA_EVENT=header,
        HTTP_X_GITEA_DELIVERY=delivery,
    )
    assert response.status_code == status.HTTP_202_ACCEPTED, response.content
    return GitEvent.objects.get(connection=connection, delivery_id=delivery)


def _gitea_review(review_type):
    return {
        "action": "reviewed",
        "repository": {"id": 42, "full_name": "acme/app"},
        "pull_request": _pr_action("opened")["pull_request"],
        "review": {"id": 12, "type": review_type, "content": "", "user": {"login": "rev"}},
    }


@pytest.mark.django_db
@pytest.mark.parametrize(
    "header,review_type,trigger",
    [
        # Real Gitea payloads carry the long review type.
        ("pull_request_review_approved", "pull_request_review_approved", "review.approved"),
        ("pull_request_review_rejected", "pull_request_review_rejected", "review.changes_requested"),
        # The header alone names the review when the payload type is missing.
        ("pull_request_approved", "", "review.approved"),
    ],
)
def test_gitea_review_through_the_receiver_fires_review_rules(
    header, review_type, trigger, workspace, create_user, no_queue, activity_calls
):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    GitConnection.objects.filter(id=connection.id).update(provider="gitea", base_url="https://code.example.com")
    connection.refresh_from_db()
    client = APIClient()
    _signed_gitea_post(client, connection, "pull_request", _pr_action("opened"), "gitea-open")
    handle_git_event(GitEvent.objects.get(connection=connection, delivery_id="gitea-open"))
    target = _state(project, workspace, "Reviewed", StateGroup.STARTED)
    _rule(project, workspace, repository, trigger, target)

    event = _signed_gitea_post(client, connection, header, _gitea_review(review_type), f"gitea-{header}")
    handle_git_event(event)

    work_item.refresh_from_db()
    assert work_item.state_id == target.id


@pytest.mark.parametrize(
    "run,expected",
    [
        ({"status": "completed", "conclusion": "failure"}, "failed"),
        ({"status": "completed", "conclusion": "success"}, "success"),
        ({"status": "success"}, "success"),
        ({"status": "running"}, "running"),
    ],
)
def test_gitea_run_result_is_read_from_conclusion_first(run, expected, monkeypatch):
    provider = GiteaProvider(FakeConnection("gitea", base_url="https://code.example.com"))
    full = {"id": 9, "name": "CI", "head_sha": "a" * 40, "head_branch": "main", "html_url": "", **run}

    assert provider.extract_pipeline({"workflow_run": full})["status"] == expected

    monkeypatch.setattr(GiteaProvider, "request", lambda self, *a, **kw: {"workflow_runs": [full]})
    listed = provider.list_pipelines({"full_name": "acme/app"})
    assert listed[0]["status"] == expected


@pytest.mark.django_db
def test_disabling_a_rule_skips_reference_checks(session_client, workspace, create_user, feature_on):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    target = _state(project, workspace, "Done", StateGroup.COMPLETED)
    rule = _rule(project, workspace, repository, "pull_request.merged", target)
    # The repository was unlinked and the target state deleted after the rule was saved.
    GitProjectMapping.objects.filter(project=project, repository=repository).update(is_active=False)
    State.objects.filter(id=target.id).delete()

    url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/automation-rules/{rule.id}/"
    response = session_client.patch(url, {"is_enabled": False}, format="json")

    assert response.status_code == status.HTTP_200_OK, response.data
    rule.refresh_from_db()
    assert rule.is_enabled is False


@pytest.mark.django_db
def test_patch_is_enabled_only(session_client, workspace, create_user, feature_on):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    target = _state(project, workspace, "Done", StateGroup.COMPLETED)
    rule = _rule(project, workspace, repository, "pull_request.merged", target, enabled=False)

    url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/automation-rules/{rule.id}/"
    response = session_client.patch(url, {"is_enabled": True}, format="json")

    assert response.status_code == status.HTTP_200_OK, response.data
    rule.refresh_from_db()
    assert rule.is_enabled is True


@pytest.mark.django_db
def test_rule_scoped_to_repository(session_client, workspace, create_user, feature_on):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    target = _state(project, workspace, "Done", StateGroup.COMPLETED)
    url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/automation-rules/"

    response = session_client.post(
        url,
        {
            "name": "Merge closes",
            "trigger": "pull_request.merged",
            "repository_id": str(repository.id),
            "action_config": {"state_id": str(target.id)},
            "is_enabled": True,
        },
        format="json",
    )

    assert response.status_code == status.HTTP_201_CREATED, response.data
    assert GitAutomationRule.objects.get(id=response.json()["id"]).repository_id == repository.id


@pytest.mark.django_db
def test_unknown_trigger_is_400(session_client, workspace, create_user, feature_on):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    target = _state(project, workspace, "Done", StateGroup.COMPLETED)
    url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/automation-rules/"

    response = session_client.post(
        url,
        {
            "name": "Bogus",
            "trigger": "pull_request.bogus",
            "action_config": {"state_id": str(target.id)},
        },
        format="json",
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST


def test_gitlab_approval_and_gitea_review_fire_review_triggers():
    gitlab = GitLabProvider(FakeConnection("gitlab", base_url="https://git.example.com/"))
    approval = {
        "object_attributes": {
            "action": "approved",
            "iid": 4,
            "url": "https://git.example.com/acme/app/-/merge_requests/4",
            "updated_at": "2026-01-02T00:00:00Z",
        },
        "user": {"id": 7, "name": "Reviewer", "username": "rev"},
    }
    event = gitlab.parse_event({"X-Gitlab-Event": "Merge Request Hook"}, approval, b"")
    assert event.type == "pull_request.review_submitted"
    review = gitlab.extract_review(approval)
    assert review["state"] == "approved"
    assert review["external_id"] == "approval-7"
    assert classify(event.type, review) == ("review.approved", REVIEW_KINDS)

    gitlab_push = gitlab.extract_push(
        {"ref": "refs/heads/P-125-login", "before": "0" * 40, "after": "b" * 40, "commits": []}
    )
    assert gitlab_push["created"] is True

    gitea = GiteaProvider(FakeConnection("gitea", base_url="https://code.example.com"))
    review_body = {
        "action": "reviewed",
        "repository": {"id": 42, "full_name": "acme/app"},
        "pull_request": _pr_payload(merged=False)["pull_request"],
        "review": {"id": 12, "type": "", "user": {"login": "rev"}},
    }
    for header, expected in [
        ("pull_request_approved", ("review.approved", REVIEW_KINDS)),
        ("pull_request_rejected", ("review.changes_requested", REVIEW_KINDS)),
    ]:
        event = gitea.parse_event({"X-Gitea-Event": header}, review_body, b"x")
        assert event.type == "pull_request.review_submitted"
        review = gitea.extract_review(event.data)
        assert classify(event.type, review) == expected
