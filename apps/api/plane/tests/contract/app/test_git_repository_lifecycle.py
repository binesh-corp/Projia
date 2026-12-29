# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for repository link lifecycle: unlink, relink and creating branches or PRs from a task."""

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.bgtasks.git_event_task import handle_git_event
from plane.db.models import (
    GitBranch,
    GitConnection,
    GitEvent,
    GitProjectMapping,
    GitRepository,
    GitWorkItemLink,
    Issue,
    Project,
    ProjectMember,
    User,
    WorkspaceMember,
)
from plane.tests.contract.app.test_git_integration_app import _push_payload, _setup
from plane.utils.git.base import ProviderError
from plane.utils.git.github import GitHubProvider

pytestmark = pytest.mark.contract


@pytest.fixture
def feature_on(monkeypatch):
    monkeypatch.setattr("plane.app.permissions.feature_gate.feature_gate_rejection", lambda workspace, code: None)


@pytest.fixture
def github(monkeypatch):
    """Fake GitHub: records webhook and branch writes instead of calling the API."""
    calls = {"register": [], "delete": [], "create_branch": []}

    def get_repository(self, repo):
        return {
            "external_id": "42",
            "name": "app",
            "full_name": "acme/app",
            "url": "https://github.com/acme/app",
            "clone_url": "https://github.com/acme/app.git",
            "default_branch": "main",
            "is_private": False,
        }

    def register_webhook(self, repo, url, secret, events=None):
        calls["register"].append(url)
        return {"id": 555}

    def delete_webhook(self, repo, webhook_id):
        calls["delete"].append(webhook_id)

    def create_branch(self, repo, name, ref):
        calls["create_branch"].append((name, ref))
        return {}

    monkeypatch.setattr(GitHubProvider, "get_repository", get_repository)
    monkeypatch.setattr(GitHubProvider, "register_webhook", register_webhook)
    monkeypatch.setattr(GitHubProvider, "delete_webhook", delete_webhook)
    monkeypatch.setattr(GitHubProvider, "create_branch", create_branch)
    return calls


def _connection(workspace):
    connection = GitConnection(workspace=workspace, provider="github", name="GitHub main", auth_type="token")
    connection.set_access_token("ghp_secret_token")
    connection.set_webhook_secret("hook-secret")
    connection.save()
    return connection


def _project(workspace, user, identifier):
    project = Project.objects.create(
        name=f"Project {identifier}", identifier=identifier, workspace=workspace, created_by=user
    )
    ProjectMember.objects.create(project=project, member=user, workspace=workspace, role=20)
    return project


def _work_item(project, workspace, sequence_id):
    item = Issue.objects.create(project=project, workspace=workspace, name=f"Item {sequence_id}")
    Issue.objects.filter(id=item.id).update(sequence_id=sequence_id)
    item.refresh_from_db()
    return item


def _repos_url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/repositories/"


def _panel_url(workspace, project, work_item):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/work-items/{work_item.id}/git/"


def _link_body(connection, **extra):
    return {"connection_id": str(connection.id), "full_name": "acme/app", "external_id": "42", **extra}


def _push(connection, repository, delivery, payload):
    event = GitEvent.objects.create(
        workspace=repository.workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id=delivery,
        event_type="push",
        payload=payload,
    )
    handle_git_event(event)
    event.refresh_from_db()
    return event


# -- unlink and relink --------------------------------------------------


@pytest.mark.django_db
def test_relink_after_unlink(session_client, workspace, create_user, feature_on, github):
    project = _project(workspace, create_user, "P")
    connection = _connection(workspace)
    url = _repos_url(workspace, project)

    first = session_client.post(url, _link_body(connection), format="json")
    assert first.status_code == status.HTTP_201_CREATED, first.data

    removed = session_client.delete(f"{url}{first.json()['id']}/")
    assert removed.status_code == status.HTTP_204_NO_CONTENT

    relinked = session_client.post(url, _link_body(connection), format="json")
    assert relinked.status_code == status.HTTP_201_CREATED, relinked.data


@pytest.mark.django_db
def test_unlink_hides_that_projects_links_only(session_client, workspace, create_user, feature_on, github):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    other = _project(workspace, create_user, "Q")
    GitProjectMapping.objects.create(project=other, workspace=workspace, repository=repository)
    other_item = _work_item(other, workspace, 7)

    # The commit mentions both projects' identifiers, so both work items get a commit link.
    payload = _push_payload(message="fix P-125 and Q-7")
    _push(connection, repository, "both-1", payload)
    assert GitWorkItemLink.objects.filter(work_item=work_item).exists()
    assert GitWorkItemLink.objects.filter(work_item=other_item, kind="commit").exists()

    removed = session_client.delete(f"{_repos_url(workspace, project)}{mapping.id}/")
    assert removed.status_code == status.HTTP_204_NO_CONTENT

    assert not GitWorkItemLink.objects.filter(work_item=work_item).exists()
    assert GitRepository.objects.filter(id=repository.id).exists()

    own_panel = session_client.get(_panel_url(workspace, project, work_item)).json()
    assert own_panel["repositories"] == []
    assert all(len(group) == 0 for group in own_panel["links"].values())

    other_panel = session_client.get(_panel_url(workspace, other, other_item)).json()
    assert len(other_panel["links"]["commit"]) == 1
    assert len(other_panel["repositories"]) == 1


@pytest.mark.django_db
def test_branch_recreated_after_delete_and_manual_link_readded(session_client, workspace, create_user, feature_on):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    _push(connection, repository, "create-1", _push_payload())
    assert GitBranch.objects.filter(repository=repository, name="P-125-login").exists()

    deleted_payload = {**_push_payload(), "created": False, "deleted": True, "after": "0" * 40}
    deleted = _push(connection, repository, "delete-1", deleted_payload)
    assert deleted.status == "processed"
    assert not GitBranch.objects.filter(repository=repository, name="P-125-login").exists()

    recreated = _push(connection, repository, "create-2", _push_payload())
    assert recreated.status == "processed"
    assert GitBranch.objects.filter(repository=repository, name="P-125-login").count() == 1

    panel = _panel_url(workspace, project, work_item)
    manual_body = {
        "repository_id": str(repository.id),
        "kind": "branch",
        "title": "manual branch",
        "url": "https://github.com/acme/app/tree/feature",
        "branch_name": "feature",
    }
    added = session_client.post(panel, manual_body, format="json")
    assert added.status_code == status.HTTP_201_CREATED, added.data
    link_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/links/{added.json()['id']}/"
    removed = session_client.delete(link_url)
    assert removed.status_code == status.HTTP_204_NO_CONTENT
    readded = session_client.post(panel, manual_body, format="json")
    assert readded.status_code == status.HTTP_201_CREATED, readded.data


@pytest.mark.django_db
def test_second_project_does_not_reinstall_webhook(session_client, workspace, create_user, feature_on, github):
    connection = _connection(workspace)
    first = _project(workspace, create_user, "P")
    second = _project(workspace, create_user, "Q")
    body = _link_body(connection, install_webhook=True)

    one = session_client.post(_repos_url(workspace, first), body, format="json")
    assert one.status_code == status.HTTP_201_CREATED, one.data
    two = session_client.post(_repos_url(workspace, second), body, format="json")
    assert two.status_code == status.HTTP_201_CREATED, two.data

    assert len(github["register"]) == 1
    assert "webhook_error" not in two.json()


@pytest.mark.django_db
def test_unlink_last_project_deletes_remote_webhook(session_client, workspace, create_user, feature_on, github):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    repository.webhook_id = "555"
    repository.save(update_fields=["webhook_id"])

    removed = session_client.delete(f"{_repos_url(workspace, project)}{mapping.id}/")
    assert removed.status_code == status.HTTP_204_NO_CONTENT
    assert github["delete"] == ["555"]
    assert not GitRepository.objects.filter(id=repository.id).exists()


@pytest.mark.django_db
def test_unlink_last_project_still_succeeds_when_remote_webhook_delete_fails(
    session_client, workspace, create_user, feature_on, github, monkeypatch
):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    repository.webhook_id = "555"
    repository.save(update_fields=["webhook_id"])

    def gone(self, repo, webhook_id):
        raise ProviderError("hook already deleted")

    monkeypatch.setattr(GitHubProvider, "delete_webhook", gone)
    removed = session_client.delete(f"{_repos_url(workspace, project)}{mapping.id}/")
    assert removed.status_code == status.HTTP_204_NO_CONTENT
    assert not GitRepository.objects.filter(id=repository.id).exists()


# -- linking permission -------------------------------------------------


@pytest.mark.django_db
def test_project_admin_who_is_not_workspace_admin_cannot_link(workspace, create_user, feature_on, github):
    connection = _connection(workspace)
    project = _project(workspace, create_user, "P")
    member = User.objects.create(username="git-member", email="member@plane.so", first_name="Member", last_name="User")
    WorkspaceMember.objects.create(workspace=workspace, member=member, role=15)
    ProjectMember.objects.create(project=project, member=member, workspace=workspace, role=20)

    client = APIClient()
    client.force_authenticate(user=member)
    response = client.post(_repos_url(workspace, project), _link_body(connection), format="json")
    assert response.status_code == status.HTTP_403_FORBIDDEN
    assert not GitRepository.objects.filter(connection=connection).exists()


# -- create branch and pull request from a task ------------------------


@pytest.mark.django_db
def test_create_branch_links_work_item_without_identifier(session_client, workspace, create_user, feature_on, github):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    response = session_client.post(
        f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/branches/",
        {"repository_id": str(repository.id), "name": "hotfix", "work_item_id": str(work_item.id)},
        format="json",
    )
    assert response.status_code == status.HTTP_201_CREATED, response.data
    assert github["create_branch"] == [("hotfix", "main")]
    assert GitWorkItemLink.objects.filter(work_item=work_item, kind="branch", external_id="hotfix").exists()

    panel = session_client.get(_panel_url(workspace, project, work_item)).json()
    assert len(panel["links"]["branch"]) == 1


@pytest.mark.django_db
def test_create_branch_rejects_work_item_outside_project(session_client, workspace, create_user, feature_on, github):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    other = _project(workspace, create_user, "Q")
    other_item = _work_item(other, workspace, 3)
    response = session_client.post(
        f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/branches/",
        {"repository_id": str(repository.id), "name": "hotfix", "work_item_id": str(other_item.id)},
        format="json",
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert github["create_branch"] == []


@pytest.mark.django_db
def test_unlink_last_project_succeeds_when_provider_is_unreachable(
    session_client, workspace, create_user, feature_on, monkeypatch
):
    import requests

    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    repository.webhook_id = "555"
    repository.save(update_fields=["webhook_id"])

    def unreachable(method, url, **kwargs):
        raise requests.ConnectionError("connection refused")

    # Real delete_webhook runs here, so the transport error travels through BaseGitProvider.request.
    monkeypatch.setattr("plane.utils.git.base.pinned_fetch", unreachable)
    removed = session_client.delete(f"{_repos_url(workspace, project)}{mapping.id}/")
    assert removed.status_code == status.HTTP_204_NO_CONTENT
    assert not GitRepository.objects.filter(id=repository.id).exists()


@pytest.mark.django_db
def test_create_pull_request_links_work_item_without_identifier(
    session_client, workspace, create_user, feature_on, github, monkeypatch
):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)

    def create_pull_request(self, repo, source_branch, target_branch, title, body="", draft=False):
        return {
            "external_id": "77",
            "number": 9,
            "title": title,
            "body": body,
            "state": "open",
            "is_draft": draft,
            "source_branch": source_branch,
            "target_branch": target_branch,
            "url": "https://github.com/acme/app/pull/9",
        }

    monkeypatch.setattr(GitHubProvider, "create_pull_request", create_pull_request)
    response = session_client.post(
        f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/pull-requests/",
        {
            "repository_id": str(repository.id),
            "source_branch": "login-hotfix",
            "target_branch": "main",
            "title": "Login hotfix",
            "work_item_id": str(work_item.id),
        },
        format="json",
    )
    assert response.status_code == status.HTTP_201_CREATED, response.data
    assert GitWorkItemLink.objects.filter(work_item=work_item, kind="pull_request", external_id="77").exists()


@pytest.mark.django_db
def test_create_pull_request_rejects_work_item_outside_project(
    session_client, workspace, create_user, feature_on, github, monkeypatch
):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    other = _project(workspace, create_user, "Q")
    other_item = _work_item(other, workspace, 3)
    calls = []
    monkeypatch.setattr(GitHubProvider, "create_pull_request", lambda *a, **k: calls.append(a) or {})

    response = session_client.post(
        f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/pull-requests/",
        {
            "repository_id": str(repository.id),
            "source_branch": "login-hotfix",
            "title": "Login hotfix",
            "work_item_id": str(other_item.id),
        },
        format="json",
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert calls == []
