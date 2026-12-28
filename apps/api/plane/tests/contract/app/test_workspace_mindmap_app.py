# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Workspace mindmaps: the workspace list, maps without a project, moving a map and the plan gate."""

from unittest import mock

import pytest
from rest_framework import status

from plane.billing.models import FeatureFlag
from plane.billing.services.entitlements import FEATURE_NOT_IN_PLAN_CODE, WORKSPACE_MINDMAP_FLAG_CODE
from plane.db.models import MindMap, MindMapNode, Module, Project, ProjectMember, User, WorkspaceMember


@pytest.fixture(autouse=True)
def quiet_tasks():
    with mock.patch("plane.bgtasks.deletion_task.soft_delete_related_objects.delay"):
        yield


def _project(workspace, user, identifier, member=True, **fields):
    project = Project.objects.create(
        name=identifier, identifier=identifier, workspace=workspace, created_by=user, **fields
    )
    if member:
        ProjectMember.objects.create(project=project, member=user, workspace=workspace, role=20)
    return project


@pytest.fixture
def project(db, workspace, create_user):
    return _project(workspace, create_user, "ONE")


def _base(workspace):
    return f"/api/workspaces/{workspace.slug}/mindmaps/"


def _project_base(project):
    return f"/api/workspaces/{project.workspace.slug}/projects/{project.id}/mindmaps/"


def _create(client, workspace, name="Ideas"):
    response = client.post(_base(workspace), {"name": name}, format="json")
    assert response.status_code == status.HTTP_201_CREATED, response.data
    return response.data


@pytest.mark.contract
@pytest.mark.django_db
def test_workspace_map_holds_nodes_without_a_project(session_client, workspace):
    created = _create(session_client, workspace)
    assert created["project_id"] is None and created["is_locked"] is False

    url = f"{_base(workspace)}{created['id']}/"
    root = session_client.post(url + "nodes/", {"parent_id": None, "text": "root"}, format="json")
    assert root.status_code == status.HTTP_201_CREATED, root.data
    child = session_client.post(url + "nodes/", {"parent_id": root.data["id"], "text": "a"}, format="json")
    assert child.status_code == status.HTTP_201_CREATED, child.data
    link = session_client.post(
        url + "links/", {"source_id": root.data["id"], "target_id": child.data["id"]}, format="json"
    )
    assert link.status_code == status.HTTP_201_CREATED, link.data

    detail = session_client.get(url)
    assert len(detail.data["nodes"]) == 2 and len(detail.data["links"]) == 1


@pytest.mark.contract
@pytest.mark.django_db
@pytest.mark.parametrize("payload", [{"is_task": True}, {"module_id": "00000000-0000-0000-0000-000000000001"}])
def test_workspace_map_refuses_project_features(session_client, workspace, payload):
    url = f"{_base(workspace)}{_create(session_client, workspace)['id']}/nodes/"
    response = session_client.post(url, {"parent_id": None, "text": "root", **payload}, format="json")
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.contract
@pytest.mark.django_db
def test_list_covers_workspace_and_member_projects_only(session_client, workspace, create_user, project):
    hidden = _project(workspace, create_user, "TWO", member=False)
    off = _project(workspace, create_user, "OFF", mindmap_view=False)
    for target in (project, hidden, off):
        MindMap.objects.create(name=target.identifier, project=target, workspace=workspace)
    _create(session_client, workspace, "Ideas")

    listed = session_client.get(_base(workspace))

    assert listed.status_code == status.HTTP_200_OK
    assert {(row["name"], str(row["project_id"]) if row["project_id"] else None) for row in listed.data} == {
        ("ONE", str(project.id)),
        ("Ideas", None),
    }


@pytest.mark.contract
@pytest.mark.django_db
def test_move_to_project_and_back(session_client, workspace, project):
    created = _create(session_client, workspace)
    url = f"{_base(workspace)}{created['id']}/"
    session_client.post(url + "nodes/", {"parent_id": None, "text": "root"}, format="json")

    moved = session_client.post(url + "move/", {"project_id": str(project.id)}, format="json")
    assert moved.status_code == status.HTTP_200_OK, moved.data
    assert str(moved.data["project_id"]) == str(project.id)
    assert MindMapNode.objects.get(mindmap_id=created["id"]).project_id == project.id
    assert [str(row["id"]) for row in session_client.get(_project_base(project)).data] == [str(created["id"])]
    assert session_client.get(url).status_code == status.HTTP_404_NOT_FOUND

    back = session_client.post(f"{_project_base(project)}{created['id']}/move/", {"project_id": None}, format="json")
    assert back.status_code == status.HTTP_200_OK, back.data
    assert MindMapNode.objects.get(mindmap_id=created["id"]).project_id is None


@pytest.mark.contract
@pytest.mark.django_db
def test_move_refuses_projects_the_user_cannot_use(session_client, workspace, create_user):
    url = f"{_base(workspace)}{_create(session_client, workspace)['id']}/move/"
    for target in (
        _project(workspace, create_user, "NO", member=False),
        _project(workspace, create_user, "OFF", mindmap_view=False),
    ):
        response = session_client.post(url, {"project_id": str(target.id)}, format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert session_client.post(url, {"project_id": "junk"}, format="json").status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.contract
@pytest.mark.django_db
def test_bound_map_is_locked(session_client, workspace, project):
    mindmap = MindMap.objects.create(name="Bound", project=project, workspace=workspace)
    module = Module.objects.create(name="m", project=project, workspace=workspace)
    MindMapNode.objects.create(mindmap=mindmap, project=project, workspace=workspace, module=module)
    url = f"{_project_base(project)}{mindmap.id}/"

    assert session_client.get(url).data["is_locked"] is True
    response = session_client.post(url + "move/", {"project_id": None}, format="json")
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.contract
@pytest.mark.django_db
def test_unlinked_task_nodes_cannot_go_to_the_workspace(session_client, workspace, project):
    mindmap = MindMap.objects.create(name="Tasks", project=project, workspace=workspace)
    MindMapNode.objects.create(mindmap=mindmap, project=project, workspace=workspace, is_task=True)

    response = session_client.post(f"{_project_base(project)}{mindmap.id}/move/", {"project_id": None}, format="json")

    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.contract
@pytest.mark.django_db
def test_guests_do_not_see_workspace_maps(session_client, workspace, create_user):
    created = _create(session_client, workspace)
    WorkspaceMember.objects.filter(workspace=workspace, member=create_user).update(role=5)

    assert session_client.get(_base(workspace)).status_code == status.HTTP_403_FORBIDDEN
    assert session_client.get(f"{_base(workspace)}{created['id']}/").status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.contract
@pytest.mark.django_db
def test_plan_without_the_flag_is_refused(session_client, workspace, project):
    FeatureFlag.objects.update_or_create(
        code=WORKSPACE_MINDMAP_FLAG_CODE, defaults={"name": "workspace mindmap", "is_active": True}
    )

    refused = session_client.get(_base(workspace))
    assert refused.status_code == status.HTTP_403_FORBIDDEN
    assert refused.data["code"] == FEATURE_NOT_IN_PLAN_CODE

    mindmap = MindMap.objects.create(name="Own", project=project, workspace=workspace)
    # project maps keep working, but cannot leave the project
    assert session_client.get(f"{_project_base(project)}{mindmap.id}/").status_code == status.HTTP_200_OK
    moved = session_client.post(f"{_project_base(project)}{mindmap.id}/move/", {"project_id": None}, format="json")
    assert moved.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.contract
@pytest.mark.django_db
def test_workspace_map_assigns_workspace_members(session_client, workspace, create_user, project):
    url = f"{_base(workspace)}{_create(session_client, workspace)['id']}/"
    node = session_client.post(url + "nodes/", {"parent_id": None, "text": "root"}, format="json").data
    node_url = f"{url}nodes/{node['id']}/"

    stranger = session_client.patch(node_url, {"assignee_ids": [str(project.id)]}, format="json")
    assert stranger.status_code == status.HTTP_400_BAD_REQUEST
    assigned = session_client.patch(node_url, {"assignee_ids": [str(create_user.id)]}, format="json")
    assert assigned.status_code == status.HTTP_200_OK, assigned.data
    assert session_client.get(url).data["is_locked"] is False

    # the person must be in the project the map goes to
    other = _project(workspace, create_user, "TWO")
    ProjectMember.objects.filter(project=other, member=create_user).update(role=5)
    ProjectMember.objects.create(
        project=other,
        member=User.objects.create(email="w@example.com", username="writer"),
        workspace=workspace,
        role=20,
    )
    moved = session_client.post(url + "move/", {"project_id": str(project.id)}, format="json")
    assert moved.status_code == status.HTTP_200_OK, moved.data


@pytest.mark.contract
@pytest.mark.django_db
def test_move_refused_when_an_assignee_is_not_in_the_project(session_client, workspace, project):
    person = User.objects.create(email="p@example.com", username="person")
    WorkspaceMember.objects.create(workspace=workspace, member=person, role=15)
    url = f"{_base(workspace)}{_create(session_client, workspace)['id']}/"
    node = session_client.post(url + "nodes/", {"parent_id": None, "text": "root"}, format="json").data
    session_client.patch(f"{url}nodes/{node['id']}/", {"assignee_ids": [str(person.id)]}, format="json")

    response = session_client.post(url + "move/", {"project_id": str(project.id)}, format="json")

    assert response.status_code == status.HTTP_400_BAD_REQUEST
