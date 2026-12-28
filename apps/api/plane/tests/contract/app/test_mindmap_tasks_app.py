# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Task nodes of the mind map: linking, assigning, creating work items and finding maps from a sprint."""

from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone
from rest_framework import status

from plane.db.models import Cycle, CycleIssue, Issue, IssueAssignee, MindMap, MindMapNode, Project, ProjectMember, State

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def no_background_tasks():
    with (
        patch("plane.utils.mindmap_tasks.issue_activity.delay"),
        patch("plane.utils.mindmap_tasks.model_activity.delay"),
    ):
        yield


@pytest.fixture
def project(workspace, create_user):
    project = Project.objects.create(name="Tasks", identifier="TSK", workspace=workspace, cycle_view=True)
    ProjectMember.objects.create(project=project, member=create_user, role=20, is_active=True)
    State.objects.create(name="Todo", color="#000000", group="unstarted", default=True, project=project)
    return project


@pytest.fixture
def mindmap(project):
    return MindMap.objects.create(name="Plan", project=project, workspace=project.workspace)


@pytest.fixture
def root(mindmap):
    return MindMapNode.objects.create(mindmap=mindmap, project=mindmap.project, text="Plan")


@pytest.fixture
def cycle(project, create_user):
    now = timezone.now()
    return Cycle.objects.create(
        name="Now",
        project=project,
        owned_by=create_user,
        start_date=now - timedelta(days=1),
        end_date=now + timedelta(days=5),
    )


def base(project, mindmap):
    return f"/api/workspaces/{project.workspace.slug}/projects/{project.id}/mindmaps/{mindmap.id}/"


def task_node(mindmap, root, text, **fields):
    return MindMapNode.objects.create(
        mindmap=mindmap, project=mindmap.project, parent=root, text=text, is_task=True, **fields
    )


def test_create_tasks_links_assigns_and_adds_to_the_active_sprint(
    session_client, project, mindmap, root, cycle, create_user
):
    node = task_node(mindmap, root, "Write docs\nwith examples", assignee_ids=[create_user.id])
    task_node(mindmap, root, "   ")

    preview = session_client.get(base(project, mindmap) + "create-tasks/")
    assert preview.data["pending"] == 2
    assert str(preview.data["active_cycle"]["id"]) == str(cycle.id)

    response = session_client.post(base(project, mindmap) + "create-tasks/", {"add_to_active_cycle": True}, "json")

    assert response.status_code == status.HTTP_200_OK
    assert (response.data["created"], response.data["skipped"]) == (1, 1)
    node.refresh_from_db()
    issue = Issue.objects.get(pk=node.issue_id)
    assert issue.name == "Write docs"
    assert "with examples" in issue.description_html
    assert list(IssueAssignee.objects.filter(issue=issue).values_list("assignee_id", flat=True)) == [create_user.id]
    assert CycleIssue.objects.filter(cycle=cycle, issue=issue).exists()
    issue.refresh_from_db()
    assert issue.start_date == cycle.start_date.date() and issue.target_date == cycle.end_date.date()

    again = session_client.post(base(project, mindmap) + "create-tasks/", {}, "json")
    assert again.data["created"] == 0

    maps = session_client.get(
        f"/api/workspaces/{project.workspace.slug}/projects/{project.id}/cycles/{cycle.id}/mindmaps/"
    )
    assert [(row["name"], row["task_count"]) for row in maps.data] == [("Plan", 1)]


def test_create_tasks_without_the_sprint(session_client, project, mindmap, root, cycle):
    task_node(mindmap, root, "Later")

    session_client.post(base(project, mindmap) + "create-tasks/", {"add_to_active_cycle": False}, "json")

    assert not CycleIssue.objects.filter(cycle=cycle).exists()


def test_assigning_a_linked_node_assigns_the_work_item(session_client, project, mindmap, root, create_user):
    issue = Issue.objects.create(name="Existing", project=project, workspace=project.workspace)
    node = MindMapNode.objects.create(mindmap=mindmap, project=project, parent=root, text="n")
    url = base(project, mindmap) + f"nodes/{node.id}/"

    linked = session_client.patch(url, {"issue_id": str(issue.id)}, "json")
    assert linked.data["is_task"] is True
    assert linked.data["issue"]["name"] == "Existing"

    assigned = session_client.patch(url, {"assignee_ids": [str(create_user.id)]}, "json")
    assert assigned.data["assignee_ids"] == [create_user.id]
    assert IssueAssignee.objects.filter(issue=issue, assignee=create_user).exists()


def test_a_note_node_only_shows_its_people(session_client, project, mindmap, root, create_user):
    url = base(project, mindmap) + f"nodes/{root.id}/"

    response = session_client.patch(url, {"assignee_ids": [str(create_user.id)]}, "json")

    assert response.data["assignee_ids"] == [create_user.id]
    assert not Issue.objects.filter(project=project).exists()


def test_rejects_outsiders_and_foreign_work_items(session_client, project, mindmap, root, workspace):
    other = Project.objects.create(name="Other", identifier="OTH", workspace=workspace)
    foreign = Issue.objects.create(name="Foreign", project=other, workspace=workspace)
    url = base(project, mindmap) + f"nodes/{root.id}/"

    assert session_client.patch(url, {"issue_id": str(foreign.id)}, "json").status_code == 400
    assert session_client.patch(url, {"assignee_ids": [str(foreign.id)]}, "json").status_code == 400
