# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Reliability of the git integration: sync keeps data, events are claimed once and never lost."""

from datetime import timedelta
from types import SimpleNamespace

import pytest
from django.utils import timezone
from rest_framework import status

from plane.bgtasks.git_event_task import handle_git_event
from plane.bgtasks.git_sync_task import _sweep_one, retry_stale_git_events, run_repository_sync, sync_git_repository
from plane.db.models import GitAuditLog, GitConnection, GitEvent, GitPipeline, GitPullRequest
from plane.tests.contract.app.test_git_integration_app import _setup
from plane.utils.git.base import ProviderAuthError
from plane.utils.git.github import GitHubProvider

pytestmark = pytest.mark.contract


class FakeProvider:
    """Stands in for a provider adapter; returns list shapes with None statistics."""

    capabilities = {"pipelines": True}
    PAGE_SIZE = 100
    SYNC_PR_STATES = ("open", "closed", "merged")

    def __init__(self, pulls=(), pipelines=(), auth_error=None, pipeline_error=None):
        self.pulls = list(pulls)
        self.pipelines = list(pipelines)
        self.auth_error = auth_error
        self.pipeline_error = pipeline_error

    def supports(self, capability):
        return bool(self.capabilities.get(capability))

    def list_branches(self, repo, page=1, per_page=100):
        if self.auth_error:
            raise self.auth_error
        return []

    def list_pull_requests(self, repo, state="open", page=1, per_page=50):
        if page > 1 or state != "open":
            return []
        return self.pulls

    def list_pipelines(self, repo, page=1, per_page=20, sha=""):
        if self.pipeline_error:
            raise self.pipeline_error
        return self.pipelines


@pytest.fixture
def no_queue(monkeypatch):
    enqueued = []
    monkeypatch.setattr("plane.app.views.git.enqueue_git_event", lambda event_id: enqueued.append(str(event_id)))
    return enqueued


@pytest.fixture
def feature_on(monkeypatch):
    monkeypatch.setattr("plane.app.permissions.feature_gate.feature_gate_rejection", lambda workspace, code: None)


def _event(workspace, connection, repository, delivery, status_value, age, attempts=0):
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id=delivery,
        event_type="push",
        payload={},
        status=status_value,
        attempts=attempts,
    )
    GitEvent.objects.filter(pk=event.pk).update(updated_at=timezone.now() - age)
    event.refresh_from_db()
    return event


@pytest.mark.django_db
def test_sync_does_not_erase_pr_stats_or_pipeline_link(workspace, create_user, monkeypatch):
    connection, repository, mapping, work_item, project = _setup(workspace, create_user)
    pr = GitPullRequest.objects.create(
        repository=repository,
        external_id="99",
        number=4,
        title="P-125 login page",
        state="open",
        source_branch="P-125-login",
        target_branch="main",
        additions=10,
        mergeable=False,
        has_conflicts=True,
    )
    pipeline = GitPipeline.objects.create(
        repository=repository, external_id="p-1", name="ci", status="running", ref="P-125-login", pull_request=pr
    )
    fake = FakeProvider(
        pulls=[
            {
                "external_id": "99",
                "number": 4,
                "title": "P-125 login page",
                "state": "open",
                "source_branch": "P-125-login",
                "target_branch": "main",
                "additions": None,
                "deletions": None,
                "changed_files": None,
                "commits_count": None,
                "mergeable": None,
                "has_conflicts": False,
                "merged_at": None,
                "closed_at": None,
            }
        ],
        pipelines=[{"external_id": "p-1", "name": "ci", "status": "success", "ref": "P-125-login"}],
    )
    monkeypatch.setattr("plane.bgtasks.git_sync_task.get_provider", lambda conn: fake)

    run_repository_sync(repository)

    pr.refresh_from_db()
    pipeline.refresh_from_db()
    assert pr.additions == 10
    assert pr.mergeable is False
    assert pr.has_conflicts is True
    assert pipeline.pull_request_id == pr.id
    assert pipeline.status == "success"


@pytest.mark.django_db
def test_sweep_requeues_old_received_and_stuck_processing(workspace, create_user, monkeypatch):
    connection, repository, *_ = _setup(workspace, create_user)
    old_received = _event(workspace, connection, repository, "s-1", "received", timedelta(minutes=10))
    stuck = _event(workspace, connection, repository, "s-2", "processing", timedelta(minutes=20), attempts=1)
    _event(workspace, connection, repository, "s-3", "received", timedelta(seconds=0))
    exhausted = _event(workspace, connection, repository, "s-4", "processing", timedelta(minutes=20), attempts=5)

    enqueued = []
    monkeypatch.setattr(
        "plane.bgtasks.git_event_task.enqueue_git_event", lambda event_id: enqueued.append(str(event_id))
    )

    assert retry_stale_git_events() == 2
    assert sorted(enqueued) == sorted([str(old_received.id), str(stuck.id)])
    old_received.refresh_from_db()
    stuck.refresh_from_db()
    exhausted.refresh_from_db()
    assert old_received.status == "received"
    assert stuck.status == "received"
    assert exhausted.status == "dead"
    assert GitAuditLog.objects.filter(action="event.dead", target_id=str(exhausted.id)).count() == 1


@pytest.mark.django_db
def test_event_is_claimed_once(workspace, create_user):
    connection, repository, *_ = _setup(workspace, create_user)
    event = GitEvent.objects.create(
        workspace=workspace,
        connection=connection,
        repository=repository,
        provider="github",
        delivery_id="claimed-1",
        event_type="push",
        payload={},
        status="processing",
        attempts=2,
    )

    assert handle_git_event(event) is None

    event.refresh_from_db()
    assert event.status == "processing"
    assert event.attempts == 2


@pytest.mark.django_db
def test_replay_allows_stuck_processing(session_client, workspace, create_user, feature_on, no_queue):
    connection, repository, *_ = _setup(workspace, create_user)
    stuck = _event(workspace, connection, repository, "r-1", "processing", timedelta(minutes=20), attempts=1)
    fresh = _event(workspace, connection, repository, "r-2", "processing", timedelta(seconds=0), attempts=1)

    stuck_response = session_client.post(f"/api/workspaces/{workspace.slug}/git/events/{stuck.id}/replay/")
    fresh_response = session_client.post(f"/api/workspaces/{workspace.slug}/git/events/{fresh.id}/replay/")

    assert stuck_response.status_code == status.HTTP_202_ACCEPTED
    assert fresh_response.status_code == status.HTTP_409_CONFLICT
    assert str(stuck.id) in no_queue
    assert str(fresh.id) not in no_queue


@pytest.mark.django_db
def test_sync_auth_failure_marks_connection_error(workspace, create_user, monkeypatch):
    connection, repository, *_ = _setup(workspace, create_user)
    fake = FakeProvider(auth_error=ProviderAuthError("token revoked", status_code=401))
    monkeypatch.setattr("plane.bgtasks.git_sync_task.get_provider", lambda conn: fake)

    # A revoked token must not raise a retry; the result is shown on the connection.
    assert sync_git_repository(str(repository.id)) is None

    connection = GitConnection.objects.get(pk=connection.pk)
    assert connection.status == "error"
    assert "token revoked" in connection.last_error


def test_github_app_verify_uses_installation_endpoint(monkeypatch):
    calls = []

    def fake_request(self, method, path, **kwargs):
        calls.append((method, path, kwargs.get("params")))
        return {"repositories": []}

    monkeypatch.setattr(GitHubProvider, "request", fake_request)
    connection = SimpleNamespace(auth_type="github_app", base_url="", get_access_token=lambda: "installation-token")

    result = GitHubProvider(connection).verify_credentials()

    assert calls == [("GET", "/installation/repositories", {"per_page": 1})]
    assert result == {"login": "", "name": "GitHub App", "url": ""}


@pytest.mark.django_db
def test_pipeline_403_is_skipped_and_connection_stays_active(workspace, create_user, monkeypatch):
    connection, repository, *_ = _setup(workspace, create_user)
    fake = FakeProvider(
        pulls=[{"external_id": "7", "number": 7, "title": "t", "state": "open", "source_branch": "b"}],
        pipeline_error=ProviderAuthError("no actions permission", status_code=403),
    )
    monkeypatch.setattr("plane.bgtasks.git_sync_task.get_provider", lambda conn: fake)

    stats = run_repository_sync(repository)

    assert stats["pipelines"] == 0
    assert stats["pull_requests"] == 1
    connection = GitConnection.objects.get(pk=connection.pk)
    assert connection.status == "active"


@pytest.mark.django_db
def test_pipeline_401_still_marks_connection_error(workspace, create_user, monkeypatch):
    connection, repository, *_ = _setup(workspace, create_user)
    fake = FakeProvider(pipeline_error=ProviderAuthError("token revoked", status_code=401))
    monkeypatch.setattr("plane.bgtasks.git_sync_task.get_provider", lambda conn: fake)

    with pytest.raises(ProviderAuthError):
        run_repository_sync(repository)

    assert sync_git_repository(str(repository.id)) is None
    connection = GitConnection.objects.get(pk=connection.pk)
    assert connection.status == "error"
    assert "token revoked" in connection.last_error


@pytest.mark.django_db
def test_sweep_skips_row_that_finished_after_selection(workspace, create_user, monkeypatch):
    connection, repository, *_ = _setup(workspace, create_user)
    stale = _event(workspace, connection, repository, "race-1", "received", timedelta(minutes=10))
    enqueued = []
    monkeypatch.setattr("plane.bgtasks.git_event_task.enqueue_git_event", lambda event_id: enqueued.append(event_id))

    # The worker finishes the row after the sweep selected it but before its conditional UPDATE.
    GitEvent.objects.filter(pk=stale.pk).update(status="processed", updated_at=timezone.now())

    assert _sweep_one(stale.id, timezone.now()) is False
    stale.refresh_from_db()
    assert stale.status == "processed"
    assert enqueued == []
