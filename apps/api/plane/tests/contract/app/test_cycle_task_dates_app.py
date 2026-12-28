# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A work item in a cycle takes the cycle's dates, and every change is kept in its activity."""

from datetime import date, datetime, timezone as dt_timezone
from importlib import import_module
from unittest import mock

import pytest
from django.apps import apps

from plane.billing.models import FeatureFlag
from plane.billing.services.entitlements import CYCLE_TASK_DATES_FLAG_CODE
from plane.db.models import Cycle, CycleIssue, DraftIssue, Issue, IssueActivity, Project, ProjectMember, State


@pytest.fixture(autouse=True)
def quiet_tasks():
    tasks = [
        "plane.bgtasks.issue_activities_task.issue_activity.delay",
        "plane.bgtasks.webhook_task.model_activity.delay",
        "plane.bgtasks.recent_visited_task.recent_visited_task.delay",
        "plane.bgtasks.deletion_task.soft_delete_related_objects.delay",
    ]
    patches = [mock.patch(task) for task in tasks]
    for patch in patches:
        patch.start()
    yield
    for patch in patches:
        patch.stop()


@pytest.fixture
def project(db, workspace, create_user):
    project = Project.objects.create(name="One", identifier="ONE", workspace=workspace, created_by=create_user)
    ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20)
    State.objects.create(name="Todo", project=project, workspace=workspace, group="backlog", default=True)
    return project


def _at(day, hour=0, minute=0):
    return datetime(2030, 1, day, hour, minute, tzinfo=dt_timezone.utc)


def _cycle(project, name, start=1, end=15, dated=True):
    return Cycle.objects.create(
        name=name,
        project=project,
        workspace=project.workspace,
        owned_by=ProjectMember.objects.get(project=project).member,
        start_date=_at(start) if dated else None,
        end_date=_at(end, 23, 59) if dated else None,
    )


def _issue(project, **fields):
    return Issue.objects.create(name="Item", project=project, workspace=project.workspace, **fields)


def _base(project):
    return f"/api/workspaces/{project.workspace.slug}/projects/{project.id}"


def _add(client, cycle, issue):
    url = f"{_base(cycle.project)}/cycles/{cycle.id}/cycle-issues/"
    response = client.post(url, {"issues": [str(issue.id)]}, format="json")
    assert response.status_code == 201, response.data


def _dates(issue):
    issue.refresh_from_db()
    return (issue.start_date, issue.target_date)


def _history(issue, field):
    rows = IssueActivity.objects.filter(issue=issue, field=field).order_by("created_at")
    return [(row.old_value, row.new_value) for row in rows]


SPAN_A = "2030-01-01 → 2030-01-15"
SPAN_B = "2030-01-16 → 2030-01-30"
IN_A = (date(2030, 1, 1), date(2030, 1, 15))
IN_B = (date(2030, 1, 16), date(2030, 1, 30))


@pytest.mark.contract
@pytest.mark.django_db
def test_adding_sets_the_dates_and_records_them(session_client, project):
    cycle, issue = _cycle(project, "A"), _issue(project)

    _add(session_client, cycle, issue)

    assert _dates(issue) == IN_A
    assert _history(issue, "cycle_dates") == [("", SPAN_A)]
    assert _history(issue, "start_date") == [("", "2030-01-01")]
    assert _history(issue, "target_date") == [("", "2030-01-15")]
    assert str(IssueActivity.objects.get(issue=issue, field="cycle_dates").new_identifier) == str(cycle.id)


@pytest.mark.contract
@pytest.mark.django_db
def test_moving_to_another_cycle_keeps_both_spans(session_client, project):
    first, second, issue = _cycle(project, "A"), _cycle(project, "B", 16, 30), _issue(project)
    _add(session_client, first, issue)

    _add(session_client, second, issue)

    assert _dates(issue) == IN_B
    assert _history(issue, "cycle_dates")[-1] == (SPAN_A, SPAN_B)


@pytest.mark.contract
@pytest.mark.django_db
def test_changing_the_cycle_dates_moves_its_items(session_client, project):
    cycle, issue = _cycle(project, "A"), _issue(project)
    _add(session_client, cycle, issue)

    response = session_client.patch(
        f"{_base(project)}/cycles/{cycle.id}/",
        {"start_date": "2030-01-16", "end_date": "2030-01-30"},
        format="json",
    )

    assert response.status_code == 200, response.data
    assert _dates(issue) == IN_B
    assert _history(issue, "cycle_dates")[-1] == (SPAN_A, SPAN_B)
    assert _history(issue, "target_date")[-1] == ("2030-01-15", "2030-01-30")


@pytest.mark.contract
@pytest.mark.django_db
@pytest.mark.parametrize("how", ["remove the item", "delete the cycle"])
def test_leaving_a_cycle_clears_the_dates(session_client, project, how):
    cycle, issue = _cycle(project, "A"), _issue(project)
    _add(session_client, cycle, issue)

    url = f"{_base(project)}/cycles/{cycle.id}/"
    response = session_client.delete(url + f"cycle-issues/{issue.id}/" if how == "remove the item" else url)

    assert response.status_code == 204, response.data
    assert _dates(issue) == (None, None)
    assert _history(issue, "cycle_dates")[-1] == (SPAN_A, "")


@pytest.mark.contract
@pytest.mark.django_db
def test_a_cycle_without_dates_leaves_them_alone(session_client, project):
    cycle = _cycle(project, "A", dated=False)
    issue = _issue(project, start_date=date(2030, 3, 1), target_date=date(2030, 3, 2))

    _add(session_client, cycle, issue)
    session_client.delete(f"{_base(project)}/cycles/{cycle.id}/cycle-issues/{issue.id}/")

    assert _dates(issue) == (date(2030, 3, 1), date(2030, 3, 2))
    assert _history(issue, "cycle_dates") == []


@pytest.mark.contract
@pytest.mark.django_db
def test_the_days_are_the_project_timezone_ones(session_client, project):
    project.timezone = "Asia/Tehran"
    project.save(update_fields=["timezone"])
    cycle = _cycle(project, "A")
    # midnight of the 1st and the last minute of the 15th in Tehran (UTC+3:30)
    Cycle.objects.filter(pk=cycle.pk).update(
        start_date=datetime(2029, 12, 31, 20, 30, tzinfo=dt_timezone.utc), end_date=_at(15, 20, 29)
    )
    issue = _issue(project)

    _add(session_client, cycle, issue)

    assert _dates(issue) == IN_A


@pytest.mark.contract
@pytest.mark.django_db
def test_transferred_items_take_the_new_dates(session_client, project):
    first, second, issue = _cycle(project, "A"), _cycle(project, "B", 16, 30), _issue(project)
    _add(session_client, first, issue)

    response = session_client.post(
        f"{_base(project)}/cycles/{first.id}/transfer-issues/", {"new_cycle_id": str(second.id)}, format="json"
    )

    assert response.status_code == 200, response.data
    assert _dates(issue) == IN_B
    assert _history(issue, "cycle_dates")[-1] == (SPAN_A, SPAN_B)


@pytest.mark.contract
@pytest.mark.django_db
def test_a_published_draft_takes_the_cycle_dates(session_client, project):
    cycle = _cycle(project, "A")
    draft = DraftIssue.objects.create(
        name="Draft",
        project=project,
        workspace=project.workspace,
        created_by=ProjectMember.objects.get(project=project).member,
    )

    DraftIssue.objects.filter(pk=draft.pk).update(created_by=ProjectMember.objects.get(project=project).member)

    response = session_client.post(
        f"/api/workspaces/{project.workspace.slug}/draft-to-issue/{draft.id}/",
        {"name": "Draft", "project_id": str(project.id), "cycle_id": str(cycle.id)},
        format="json",
    )

    assert response.status_code == 201, response.data
    assert _dates(CycleIssue.objects.get(cycle=cycle).issue) == IN_A


@pytest.mark.contract
@pytest.mark.django_db
def test_off_in_the_plan_changes_nothing(session_client, project):
    FeatureFlag.objects.create(
        code=CYCLE_TASK_DATES_FLAG_CODE, name="Cycle dates", limit_type="boolean", is_active=True
    )
    cycle, issue = _cycle(project, "A"), _issue(project)

    _add(session_client, cycle, issue)

    assert _dates(issue) == (None, None)
    assert _history(issue, "cycle_dates") == []


@pytest.mark.contract
@pytest.mark.django_db
def test_backfill_fills_only_items_without_dates(project):
    backfill = import_module("plane.db.migrations.0184_backfill_cycle_task_dates").backfill
    cycle = _cycle(project, "A")
    empty = _issue(project)
    dated = _issue(project, start_date=date(2030, 3, 1))
    for issue in (empty, dated):
        CycleIssue.objects.create(issue=issue, cycle=cycle, project=project, workspace=project.workspace)

    backfill(apps, None)

    assert _dates(empty) == IN_A
    assert _history(empty, "cycle_dates") == [("", SPAN_A)]
    assert _dates(dated) == (date(2030, 3, 1), None)
    assert _history(dated, "cycle_dates") == []
