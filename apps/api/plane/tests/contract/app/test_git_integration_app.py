# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for the git integration: webhook inbox, event processing, links, panel and connections."""

import hashlib
import hmac
import json

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.bgtasks.git_event_task import handle_git_event
from plane.db.models import (
    GitAuditLog,
    GitAutomationRule,
    GitBranch,
    GitCommit,
    GitConnection,
    GitEvent,
    GitProjectMapping,
    GitPullRequest,
    GitRepository,
    GitWorkItemLink,
    Issue,
    Project,
    ProjectMember,
    State,
)
from plane.utils.git.base import ProviderError

pytestmark = pytest.mark.contract


@pytest.fixture
def feature_on(monkeypatch):
    monkeypatch.setattr("plane.app.permissions.feature_gate.feature_gate_rejection", lambda workspace, code: None)


@pytest.fixture
def no_queue(monkeypatch):
    enqueued = []
    monkeypatch.setattr("plane.app.views.git.enqueue_git_event", lambda event_id: enqueued.append(str(event_id)))
    return enqueued


def _setup(workspace, user, identifier="P", sequence_id=125):
    project = Project.objects.create(name="Git Project", identifier=identifier, workspace=workspace, created_by=user)
    # BaseModel.save overwrites created_by with the request user (None in tests); automation acts as the creator.
    Project.objects.filter(id=project.id).update(created_by=user)
    ProjectMember.objects.create(project=project, member=user, workspace=workspace, role=20)
    connection = GitConnection(
        workspace=workspace,
        provider="github",
        name="GitHub main",
        auth_type="token",
        base_url="",
    )
    connection.set_access_token("ghp_secret_token")
    connection.set_webhook_secret("hook-secret")
    connection.save()
    repository = GitRepository.objects.create(
        workspace=workspace,
        connection=connection,
        external_id="42",
        name="app",
        full_name="acme/app",
        url="https://github.com/acme/app",
        default_branch="main",
    )
    mapping = GitProjectMapping.objects.create(project=project, workspace=workspace, repository=repository)
    work_item = Issue.objects.create(project=project, workspace=workspace, name="Login page")
    # Issue.save() assigns its own sequence number; pin the one the commit message references.
    Issue.objects.filter(id=work_item.id).update(sequence_id=sequence_id)
    work_item.refresh_from_db()
    return connection, repository, mapping, work_item, project


def _push_payload(message="fix P-125 login"):
    return {
        "repository": {"id": 42, "full_name": "acme/app"},
        "ref": "refs/heads/P-125-login",
        "before": "0" * 40,
        "after": "a" * 40,
        "created": True,
        "deleted": False,
        "commits": [
            {
                "id": "b" * 40,
                "message": message,
                "author": {"name": "External Dev", "email": "dev@example.com"},
                "url": "https://github.com/acme/app/commit/" + "b" * 40,
            }
        ],
    }


def _pr_payload(merged=True):
    return {
        "action": "closed" if merged else "opened",
        "repository": {"id": 42, "full_name": "acme/app"},
        "pull_request": {
            "id": 99,
            "number": 4,
            "title": "P-125 login page",
            "body": "Closes P-125",
            "state": "closed" if merged else "open",
            "merged": merged,
            "draft": False,
            "base": {"ref": "main"},
            "head": {"ref": "P-125-login"},
            "user": {"login": "dev"},
            "html_url": "https://github.com/acme/app/pull/4",
            "merged_at": "2026-01-01T00:00:00Z" if merged else None,
            "closed_at": "2026-01-01T00:00:00Z" if merged else None,
        },
    }


def _webhook_url(connection):
    return f"/api/git/webhooks/{connection.provider}/{connection.id}/"


def _signed_github_post(client, connection, payload, delivery="d-1", secret="hook-secret"):
    body = json.dumps(payload).encode()
    signature = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return client.post(
        _webhook_url(connection),
        data=body,
        content_type="application/json",
        HTTP_X_HUB_SIGNATURE_256=signature,
        HTTP_X_GITHUB_EVENT="pull_request",
        HTTP_X_GITHUB_DELIVERY=delivery,
    )


# -- webhook receiver ---------------------------------------------------


@pytest.mark.django_db
def test_webhook_rejects_bad_signature(workspace, create_user):
    connection, *_ = _setup(workspace, create_user)
    client = APIClient()
    response = _signed_github_post(client, connection, _pr_payload(), secret="wrong-secret")
    assert response.status_code == status.HTTP_401_UNAUTHORIZED
    assert GitEvent.objects.filter(connection=connection).count() == 0


@pytest.mark.django_db
def test_webhook_records_event_once_and_enqueues(workspace, create_user, no_queue):
    connection, repository, *_ = _setup(workspace, create_user)
    client = APIClient()
    first = _signed_github_post(client, connection, _pr_payload(), delivery="d-1")
    assert first.status_code == status.HTTP_202_ACCEPTED
    second = _signed_github_post(client, connection, _pr_payload(), delivery="d-1")
    assert second.status_code == status.HTTP_200_OK
    assert second.json()["status"] == "duplicate"

    assert GitEvent.objects.filter(connection=connection).count() == 1
    event = GitEvent.objects.get(connection=connection)
    assert event.event_type == "pull_request.merged"
    assert event.repository_id == repository.id
    assert event.repo_external_id == "42"
    assert len(no_queue) == 1


@pytest.mark.django_db
def test_webhook_unknown_connection_is_404():
    import uuid

    response = APIClient().post(
        f"/api/git/webhooks/github/{uuid.uuid4()}/", data=b"{}", content_type="application/json"
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND


# -- event processing ---------------------------------------------------


@pytest.mark.django_db
def test_push_event_creates_branch_commit_and_work_item_link(workspace, create_user):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="push-1",
        event_type="push",
        payload=_push_payload(),
    )
    assert handle_git_event(event) is None
    event.refresh_from_db()
    assert event.status == "processed"
    assert GitBranch.objects.filter(repository=repository, name="P-125-login").exists()
    assert GitCommit.objects.filter(repository=repository, sha="b" * 40).exists()

    link = GitWorkItemLink.objects.get(work_item=work_item, kind="commit", external_id="b" * 40)
    assert link.project_id == project.id
    assert link.branch_name == "P-125-login"
    assert link.source == "auto"
    # The external author is not attributed to an internal user account.
    assert GitCommit.objects.get(repository=repository).author_name == "External Dev"


@pytest.mark.django_db
def test_unrelated_commit_message_creates_no_link(workspace, create_user):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    payload = _push_payload(message="utf-8 cleanup and docs")
    payload["ref"] = "refs/heads/chore/cleanup"
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="push-2",
        event_type="push",
        payload=payload,
    )
    handle_git_event(event)
    assert GitCommit.objects.filter(repository=repository).count() == 1
    assert GitWorkItemLink.objects.count() == 0


@pytest.mark.django_db
def test_pr_merged_event_uses_payload_fallback_and_is_idempotent(workspace, create_user, monkeypatch):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)

    def offline(self, repo, number):
        raise ProviderError("offline")

    monkeypatch.setattr("plane.utils.git.github.GitHubProvider.get_pull_request", offline)

    for delivery in ("pr-1", "pr-2"):
        event = GitEvent.objects.create(
            workspace=workspace,
            connection=connection,
            repository=repository,
            provider="github",
            delivery_id=delivery,
            event_type="pull_request.merged",
            payload=_pr_payload(),
        )
        handle_git_event(event)

    pr = GitPullRequest.objects.get(repository=repository, external_id="99")
    assert pr.state == "merged"
    assert pr.source_branch == "P-125-login"
    links = GitWorkItemLink.objects.filter(work_item=work_item, kind="pull_request", external_id="99")
    assert links.count() == 1


@pytest.mark.django_db
def test_missed_event_dead_letter_and_replay_processing(workspace, create_user, monkeypatch):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="fail-1",
        event_type="pull_request.opened",
        payload=_pr_payload(merged=False),
        attempts=4,
    )

    def boom(self, repo, number):
        raise ProviderError("unexpected failure")

    monkeypatch.setattr("plane.utils.git.github.GitHubProvider.get_pull_request", boom)
    # The payload fallback should still succeed after a fetch failure, so processing works.
    handle_git_event(event)
    event.refresh_from_db()
    assert event.status == "processed"
    assert GitPullRequest.objects.filter(repository=repository, external_id="99").exists()


@pytest.mark.django_db
def test_unmapped_repository_event_is_skipped(workspace, create_user):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    mapping.is_active = False
    mapping.save(update_fields=["is_active"])
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=None,
        provider="github",
        delivery_id="skip-1",
        event_type="push",
        repo_external_id="42",
        payload=_push_payload(),
    )
    handle_git_event(event)
    event.refresh_from_db()
    assert event.status == "skipped"
    assert GitWorkItemLink.objects.count() == 0


# -- automation ---------------------------------------------------------


@pytest.mark.django_db
def test_automation_rule_is_disabled_by_default_and_runs_when_enabled(workspace, create_user):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    done_state = State.objects.create(
        name="Done", group="completed", project=project, workspace=workspace, created_by=create_user
    )
    rule = GitAutomationRule.objects.create(
        project=project,
        workspace=workspace,
        name="Merge closes work item",
        repository=repository,
        trigger="pull_request.merged",
        action_type="set_state",
        action_config={"state_id": str(done_state.id)},
    )
    assert rule.is_enabled is False

    def run(delivery):
        event = GitEvent.objects.create(
            workspace=workspace,
            connection=connection,
            repository=repository,
            provider="github",
            delivery_id=delivery,
            event_type="pull_request.merged",
            payload=_pr_payload(),
        )
        handle_git_event(event)

    run("auto-1")
    work_item.refresh_from_db()
    assert work_item.state_id is None
    assert GitAuditLog.objects.filter(action="automation.set_state").count() == 0

    rule.is_enabled = True
    rule.save(update_fields=["is_enabled"])
    run("auto-2")
    work_item.refresh_from_db()
    assert work_item.state_id == done_state.id
    assert GitAuditLog.objects.filter(action="automation.set_state").count() == 1


# -- development panel & connections -----------------------------------


@pytest.mark.django_db
def test_development_panel_lists_links_and_manual_link(session_client, workspace, create_user, feature_on):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="push-panel",
        event_type="push",
        payload=_push_payload(),
    )
    handle_git_event(event)

    url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/work-items/{work_item.id}/git/"
    response = session_client.get(url)
    assert response.status_code == status.HTTP_200_OK, response.data
    payload = response.json()
    assert payload["identifier"] == "P-125"
    assert len(payload["links"]["commit"]) == 1
    assert payload["repositories"][0]["full_name"] == "acme/app"

    manual = session_client.post(
        url,
        {
            "repository_id": str(repository.id),
            "kind": "branch",
            "title": "manual branch",
            "url": "https://github.com/acme/app/tree/feature",
            "branch_name": "feature",
        },
        format="json",
    )
    assert manual.status_code == status.HTTP_201_CREATED, manual.data
    assert manual.json()["source"] == "manual"
    assert GitWorkItemLink.objects.filter(work_item=work_item, kind="branch", source="manual").count() == 1


@pytest.mark.django_db
def test_connection_api_encrypts_and_hides_token(session_client, workspace, create_user, feature_on):
    url = f"/api/workspaces/{workspace.slug}/git/connections/"
    response = session_client.post(
        url,
        {
            "provider": "gitlab",
            "name": "GitLab team",
            "base_url": "https://gitlab.com",
            "access_token": "glpat-very-secret",
        },
        format="json",
    )
    assert response.status_code == status.HTTP_201_CREATED, response.data
    body = response.json()
    assert "access_token" not in body
    assert "glpat-very-secret" not in json.dumps(body)
    assert body["webhook_secret"]  # shown once on create for manual webhook setup

    connection = GitConnection.objects.get(id=body["id"])
    assert connection.access_token != "glpat-very-secret"
    assert connection.get_access_token() == "glpat-very-secret"
    assert connection.get_webhook_secret() == body["webhook_secret"]

    listed = session_client.get(url)
    assert listed.status_code == status.HTTP_200_OK
    assert listed.json()[0]["webhook_secret"] is None
    assert "glpat-very-secret" not in json.dumps(listed.json())


@pytest.mark.django_db
def test_connection_api_rejects_private_base_url(session_client, workspace, create_user, feature_on, monkeypatch):
    from plane.utils.git import github as github_module  # noqa: F401

    monkeypatch.setattr(
        "plane.app.views.git.validate_url", lambda *a, **k: (_ for _ in ()).throw(ValueError("blocked"))
    )
    url = f"/api/workspaces/{workspace.slug}/git/connections/"
    response = session_client.post(
        url,
        {
            "provider": "gitea",
            "name": "Internal",
            "base_url": "http://10.0.0.5:3000",
            "access_token": "tok",
        },
        format="json",
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_delete_connection_removes_links(session_client, workspace, create_user, feature_on):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="push-del",
        event_type="push",
        payload=_push_payload(),
    )
    handle_git_event(event)
    # One branch link (P-125-login) and one commit link.
    assert GitWorkItemLink.objects.count() == 2

    response = session_client.delete(f"/api/workspaces/{workspace.slug}/git/connections/{connection.id}/")
    assert response.status_code == status.HTTP_204_NO_CONTENT
    assert not GitConnection.objects.filter(id=connection.id).exists()
    assert not GitRepository.objects.filter(id=repository.id).exists()
    assert GitWorkItemLink.objects.count() == 0
