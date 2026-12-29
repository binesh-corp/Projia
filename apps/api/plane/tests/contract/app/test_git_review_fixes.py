# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for the findings of the final review. Provider behaviour is faked at the HTTP layer."""

import hashlib
import json
from datetime import datetime, timezone
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.bgtasks.git_event_task import handle_git_event
from plane.bgtasks.git_sync_task import reconcile_git_repositories, sync_git_repository
from plane.billing.models import FeatureFlag, WorkspaceFeatureFlag
from plane.db.models import (
    GitAutomationRule,
    GitCommit,
    GitConnection,
    GitEvent,
    GitPullRequest,
    GitWorkItemLink,
    ProjectMember,
    State,
    User,
    WorkspaceMember,
)
from plane.tests.contract.app.test_git_integration_app import (
    _pr_payload,
    _push_payload,
    _setup,
    _signed_github_post,
)

pytestmark = pytest.mark.contract


@pytest.fixture
def feature_on(monkeypatch):
    monkeypatch.setattr("plane.app.permissions.feature_gate.feature_gate_rejection", lambda workspace, code: None)


@pytest.fixture
def flag_off(workspace):
    flag = FeatureFlag.objects.create(code="git_integration", name="Git", is_active=True)
    WorkspaceFeatureFlag.objects.create(workspace=workspace, feature_flag=flag, is_enabled=False)


@pytest.fixture
def any_host(monkeypatch):
    monkeypatch.setattr("plane.app.views.git.validate_url", lambda *args, **kwargs: None)


class FakeResponse:
    def __init__(self, status_code=200, payload=None, headers=None, body=None):
        self.status_code = status_code
        self.headers = headers or {"Content-Type": "application/json"}
        self.text = body if body is not None else json.dumps(payload)
        self.content = self.text.encode()

    def json(self):
        return json.loads(self.text)


@pytest.fixture
def http(monkeypatch):
    """Fake the provider's HTTP API. ``routes`` maps a URL path to a response or a ``f(query)``."""
    fake = SimpleNamespace(routes={}, calls=[])

    def fetch(method, url, **kwargs):
        parts = urlsplit(url)
        query = {key: values[0] for key, values in parse_qs(parts.query).items()}
        fake.calls.append((method, parts.path, query))
        route = fake.routes.get(parts.path, FakeResponse(404, {}))
        return route(query) if callable(route) else route

    monkeypatch.setattr("plane.utils.git.base.pinned_fetch", fetch)
    return fake


def _event(workspace, connection, repository, delivery, event_type, payload):
    return GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider=connection.provider,
        delivery_id=delivery,
        event_type=event_type,
        payload=payload,
    )


def _branches(*names):
    return [{"name": name, "commit": {"sha": "a" * 40, "id": "a" * 40}} for name in names]


def _pull(number, merged=False, title="chore"):
    return {
        "id": number,
        "number": number,
        "title": title,
        "state": "closed",
        "merged_at": "2026-01-01T00:00:00Z" if merged else None,
        "head": {"ref": "topic"},
        "base": {"ref": "main"},
    }


def _repo_json(full_name):
    return {"id": 42, "name": full_name.split("/")[1], "full_name": full_name, "default_branch": "main"}


# 1. permissions ---------------------------------------------------------


@pytest.mark.django_db
def test_project_admin_who_is_workspace_member_can_use_member_endpoints(workspace, create_user, feature_on, http):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    user = User.objects.create(email="lead@example.com", username="lead")
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=15)
    ProjectMember.objects.create(project=project, member=user, workspace=workspace, role=20)
    http.routes["/repos/acme/app/branches"] = FakeResponse(200, _branches("main"))
    http.routes["/repos/acme/app/pulls"] = FakeResponse(200, [])
    client = APIClient()
    client.force_authenticate(user=user)

    base = f"/api/workspaces/{workspace.slug}/projects/{project.id}"
    panel = f"{base}/work-items/{work_item.id}/git/"
    for url in (
        f"{base}/git/repositories/",
        f"{base}/git/repositories/{mapping.id}/branches/",
        f"{base}/git/repositories/{mapping.id}/pull-requests/",
        panel,
    ):
        assert client.get(url).status_code == status.HTTP_200_OK, url
    manual = client.post(
        panel,
        {"repository_id": str(repository.id), "kind": "branch", "url": "https://github.com/acme/app/tree/x"},
        format="json",
    )
    assert manual.status_code == status.HTTP_201_CREATED, manual.data


# 2. rule delete ---------------------------------------------------------


@pytest.mark.django_db
def test_rule_delete(session_client, workspace, create_user, feature_on, monkeypatch):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    monkeypatch.setattr("plane.db.mixins.soft_delete_related_objects.delay", lambda *args, **kwargs: None)
    rule = GitAutomationRule.objects.create(
        project=project, workspace=workspace, name="r", trigger="pull_request.merged"
    )
    url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/automation-rules/{rule.id}/"
    assert session_client.delete(url).status_code == status.HTTP_204_NO_CONTENT
    assert session_client.delete(url).status_code == status.HTTP_404_NOT_FOUND


# 3. base_url change -----------------------------------------------------


@pytest.mark.django_db
def test_base_url_change_needs_a_new_token(session_client, workspace, create_user, feature_on, any_host):
    connection, *_ = _setup(workspace, create_user)
    url = f"/api/workspaces/{workspace.slug}/git/connections/{connection.id}/"

    refused = session_client.patch(url, {"base_url": "https://attacker.example"}, format="json")
    assert refused.status_code == status.HTTP_400_BAD_REQUEST
    connection.refresh_from_db()
    assert connection.base_url == ""

    accepted = session_client.patch(
        url, {"base_url": "https://ghe.example", "access_token": "new-token"}, format="json"
    )
    assert accepted.status_code == status.HTTP_200_OK, accepted.data
    connection.refresh_from_db()
    assert connection.get_access_token() == "new-token"


@pytest.mark.django_db
def test_base_url_change_drops_the_cached_app_token(session_client, workspace, create_user, feature_on, any_host):
    connection = GitConnection(workspace=workspace, provider="github", name="app", auth_type="github_app")
    connection.set_access_token("cached-installation-token")
    connection.set_app_private_key("old-key")
    connection.token_expires_at = datetime(2999, 1, 1, tzinfo=timezone.utc)
    connection.save()
    url = f"/api/workspaces/{workspace.slug}/git/connections/{connection.id}/"

    refused = session_client.patch(url, {"base_url": "https://ghe.example"}, format="json")
    assert refused.status_code == status.HTTP_400_BAD_REQUEST

    accepted = session_client.patch(
        url, {"base_url": "https://ghe.example", "app_private_key": "new-key"}, format="json"
    )
    assert accepted.status_code == status.HTTP_200_OK, accepted.data
    connection.refresh_from_db()
    assert connection.access_token == ""
    assert connection.token_expires_at is None


# 4. webhook secrets -----------------------------------------------------


@pytest.mark.django_db
def test_webhook_secrets_are_not_derived_from_guessable_data(
    session_client, workspace, create_user, feature_on, monkeypatch
):
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    monkeypatch.setattr("plane.app.views.git.timezone", SimpleNamespace(now=lambda: now))
    url = f"/api/workspaces/{workspace.slug}/git/connections/"
    created = session_client.post(url, {"provider": "github", "name": "n", "access_token": "t"}, format="json")
    assert created.status_code == status.HTTP_201_CREATED, created.data
    assert created.json()["webhook_secret"] != hashlib.sha256(f"{workspace.id}:n:{now}".encode()).hexdigest()

    connection_id = created.json()["id"]
    rotated = session_client.patch(f"{url}{connection_id}/", {"rotate_webhook_secret": True}, format="json")
    assert rotated.json()["webhook_secret"] != hashlib.sha256(f"{connection_id}:{now}".encode()).hexdigest()
    assert rotated.json()["webhook_secret"] != created.json()["webhook_secret"]


# 5. authoritative pull request fetch ------------------------------------


@pytest.mark.django_db
def test_pr_event_stores_what_the_api_answers(workspace, create_user, http):
    connection, repository, *_ = _setup(workspace, create_user)
    http.routes["/repos/acme/app/pulls/4"] = FakeResponse(200, {**_pull(99, merged=True), "title": "from the API"})
    handle_git_event(_event(workspace, connection, repository, "d", "pull_request.merged", _pr_payload()))
    assert GitPullRequest.objects.get(repository=repository).title == "from the API"


# 6. long values ---------------------------------------------------------


@pytest.mark.django_db
def test_long_branch_urls_and_titles_are_stored(session_client, workspace, create_user, feature_on):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    payload = _push_payload(message="P-125 " + "x" * 600)
    payload["ref"] = "refs/heads/P-125-" + "ورود" * 20
    event = _event(workspace, connection, repository, "long", "push", payload)
    handle_git_event(event)
    event.refresh_from_db()
    assert event.status == "processed", event.error
    assert len(GitCommit.objects.get(repository=repository).title) == 512
    assert len(GitWorkItemLink.objects.get(kind="branch").url) > 200

    response = session_client.post(
        f"/api/workspaces/{workspace.slug}/projects/{project.id}/work-items/{work_item.id}/git/",
        {"repository_id": str(repository.id), "kind": "commit", "url": "https://github.com/" + "a" * 400},
        format="json",
    )
    assert response.status_code == status.HTTP_201_CREATED, response.data


# 7. provider failures are reported --------------------------------------

BROKEN_ANSWERS = {
    "redirect": FakeResponse(301, {}, headers={"Location": "https://api.github.com/x"}),
    "bad_json": FakeResponse(200, body="{oops"),
    "html": FakeResponse(200, headers={"Content-Type": "text/html"}, body="<html></html>"),
}


@pytest.mark.django_db
@pytest.mark.parametrize("answer", BROKEN_ANSWERS)
def test_broken_answers_are_reported(session_client, workspace, create_user, feature_on, http, answer):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    http.routes["/user"] = http.routes["/repos/acme/app/branches"] = BROKEN_ANSWERS[answer]

    verify = session_client.post(f"/api/workspaces/{workspace.slug}/git/connections/{connection.id}/verify/")
    assert verify.status_code == status.HTTP_502_BAD_GATEWAY
    branches = session_client.get(
        f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/repositories/{mapping.id}/branches/"
    )
    assert branches.status_code == status.HTTP_502_BAD_GATEWAY
    with pytest.raises(Exception, match="Provider"):
        sync_git_repository(str(repository.id))
    repository.refresh_from_db()
    assert repository.metadata["sync_error"]


@pytest.mark.django_db
def test_bad_app_key_is_reported(session_client, workspace, create_user, feature_on, http):
    connection, repository, *_ = _setup(workspace, create_user)
    connection.auth_type = "github_app"
    connection.app_id = "1"
    connection.installation_id = "2"
    connection.set_access_token("")
    connection.set_app_private_key("not a key")
    connection.save()

    verify = session_client.post(f"/api/workspaces/{workspace.slug}/git/connections/{connection.id}/verify/")
    assert verify.status_code == status.HTTP_400_BAD_REQUEST
    connection.status = "active"
    connection.save(update_fields=["status"])
    sync_git_repository(str(repository.id))
    connection.refresh_from_db()
    assert connection.status == "error"


@pytest.mark.django_db
def test_sync_follows_a_renamed_repository_by_id(workspace, create_user, http):
    connection, repository, *_ = _setup(workspace, create_user)
    http.routes["/repos/acme/app/branches"] = BROKEN_ANSWERS["redirect"]
    http.routes["/repositories/42"] = FakeResponse(200, _repo_json("acme/renamed"))
    for path in ("branches", "pulls"):
        http.routes[f"/repos/acme/renamed/{path}"] = FakeResponse(200, [])
    http.routes["/repos/acme/renamed/actions/runs"] = FakeResponse(200, {"workflow_runs": []})

    sync_git_repository(str(repository.id))
    repository.refresh_from_db()
    assert repository.full_name == "acme/renamed"
    assert repository.last_synced_at is not None


# 9. a 403 concerns one repository ---------------------------------------


@pytest.mark.django_db
def test_403_is_recorded_on_the_repository_only(session_client, workspace, create_user, feature_on, http):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    http.routes["/repos/acme/app/branches"] = FakeResponse(403, {})
    sync_git_repository(str(repository.id))

    connection.refresh_from_db()
    assert connection.status == "active"
    url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/git/repositories/"
    assert "403" in session_client.get(url).json()[0]["repository"]["sync_error"]

    http.routes["/repos/acme/app/branches"] = FakeResponse(200, [])
    http.routes["/repos/acme/app/pulls"] = FakeResponse(200, [])
    http.routes["/repos/acme/app/actions/runs"] = FakeResponse(200, {"workflow_runs": []})
    sync_git_repository(str(repository.id))
    assert session_client.get(url).json()[0]["repository"]["sync_error"] == ""


# 10. pagination ---------------------------------------------------------


@pytest.mark.django_db
@pytest.mark.parametrize("provider", ["github", "gitea"])
def test_sync_paginates_on_the_raw_page_size(workspace, create_user, http, provider):
    connection, repository, *_ = _setup(workspace, create_user)
    connection.provider = provider
    connection.save(update_fields=["provider"])
    prefix = "/api/v1/repos/acme/app" if provider == "gitea" else "/repos/acme/app"
    first_size = 50 if provider == "gitea" else 100

    def branches(query):
        page = int(query["page"])
        size = {1: first_size, 2: 1}.get(page, 0)
        return FakeResponse(200, _branches(*[f"b{page}-{i}" for i in range(size)]))

    def pulls(query):
        if query["state"] == "open":
            return FakeResponse(200, [])
        # A full page with a single merged pull request, then one more page.
        if query["page"] == "1":
            return FakeResponse(200, [_pull(1, merged=True), *[_pull(n) for n in range(2, 51)]])
        return FakeResponse(200, [_pull(51, merged=True)])

    http.routes[f"{prefix}/branches"] = branches
    http.routes[f"{prefix}/pulls"] = pulls
    http.routes[f"{prefix}/actions/runs"] = FakeResponse(200, {"workflow_runs": []})

    stats = sync_git_repository(str(repository.id))
    assert stats["branches"] == first_size + 1
    assert stats["pull_requests"] == 51
    closed_pages = [q["page"] for _, path, q in http.calls if path.endswith("/pulls") and q["state"] == "closed"]
    assert closed_pages == ["1", "2"]


# 11. flag off stops automation ------------------------------------------


@pytest.mark.django_db
def test_flag_off_runs_no_rules(workspace, create_user, flag_off, http):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    done = State.objects.create(name="Done", group="completed", project=project, workspace=workspace)
    GitAutomationRule.objects.create(
        project=project,
        workspace=workspace,
        name="r",
        trigger="pull_request.merged",
        action_config={"state_id": str(done.id)},
        is_enabled=True,
    )
    handle_git_event(_event(workspace, connection, repository, "off", "pull_request.merged", _pr_payload()))
    work_item.refresh_from_db()
    assert work_item.state_id != done.id


@pytest.mark.django_db
def test_flag_off_webhook_is_acknowledged_and_dropped(workspace, create_user, flag_off, monkeypatch):
    connection, *_ = _setup(workspace, create_user)
    queued = []
    monkeypatch.setattr("plane.app.views.git.enqueue_git_event", queued.append)
    response = _signed_github_post(APIClient(), connection, _pr_payload())
    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"status": "ignored"}
    assert not queued and not GitEvent.objects.exists()


@pytest.mark.django_db
def test_flag_off_queues_no_sync(workspace, create_user, flag_off, monkeypatch):
    _setup(workspace, create_user)
    queued = []
    monkeypatch.setattr(sync_git_repository, "delay", queued.append)
    assert reconcile_git_repositories() == 0
    assert not queued
