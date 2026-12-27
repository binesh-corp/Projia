# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Project spotlight (start, stop) and the presence mode of a workspace."""

import pytest
from rest_framework import status

from plane.billing.models import FeatureFlag
from plane.db.models import DomainEvent, Project, ProjectMember, Workspace, WorkspaceMember
from plane.tests.contract.app.chat_fixtures import make_chat_project, make_member  # noqa: F401

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


def switch_off(code):
    """An active flag no plan grants, so it is off for the workspace."""
    FeatureFlag.objects.filter(code=code).delete()
    FeatureFlag.objects.create(code=code, name=code, limit_type="boolean", is_active=True)


def recorded():
    return DomainEvent.objects.filter(type__startswith="chat.")


def spotlight_url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/spotlight/"


def second_project(workspace):
    """The project of the somebody else, whose admin they are."""
    return Project.objects.get(workspace=workspace, identifier="BBB")


def mode_url(workspace):
    return f"/api/workspaces/{workspace.slug}/presence-mode/"


@pytest.fixture
def team(create_user, make_member, make_chat_project):
    """A project whose admin and member are not workspace admins, and somebody of another project."""
    lead, lead_client = make_member("lead")
    mate, mate_client = make_member("mate")
    stranger, stranger_client = make_member("stranger")
    project = make_chat_project("AAA", lead, mate)
    ProjectMember.objects.filter(project=project, member=lead).update(role=20)
    make_chat_project("BBB", stranger, role=20)
    return {
        "project": project,
        "lead": lead,
        "lead_client": lead_client,
        "mate": mate,
        "mate_client": mate_client,
        "stranger": stranger,
        "stranger_client": stranger_client,
    }


@pytest.mark.parametrize("who", ["mate_client", "stranger_client"])
@pytest.mark.parametrize("method", ["post", "delete"])
def test_only_a_project_admin_may_spotlight(workspace, team, who, method):
    response = getattr(team[who], method)(spotlight_url(workspace, team["project"]))

    assert response.status_code == status.HTTP_403_FORBIDDEN
    assert not recorded().exists()


@pytest.mark.parametrize("method", ["post", "delete"])
def test_flag_off_refuses_and_records_nothing(workspace, team, method):
    switch_off("project_spotlight")

    response = getattr(team["lead_client"], method)(spotlight_url(workspace, team["project"]))

    assert response.status_code == status.HTTP_403_FORBIDDEN
    assert response.data["code"] == "feature_not_in_plan"
    assert not recorded().exists()


@pytest.mark.parametrize("method, event_type", [("post", "spotlight.started"), ("delete", "spotlight.stopped")])
def test_project_admin_starts_and_stops(workspace, team, method, event_type):
    response = getattr(team["lead_client"], method)(spotlight_url(workspace, team["project"]))

    assert response.status_code == status.HTTP_204_NO_CONTENT
    [event] = recorded()
    assert event.type == f"chat.{event_type}"
    assert event.project_id == team["project"].id
    assert sorted(event.current["recipients"]) == sorted([str(team["lead"].id), str(team["mate"].id)])
    assert event.current["data"] == {
        "type": event_type,
        "project_id": str(team["project"].id),
        "user_id": str(team["lead"].id),
    }


def test_workspace_admin_may_spotlight_a_project_they_are_not_in(session_client, workspace, team, create_user):
    response = session_client.post(spotlight_url(workspace, team["project"]))

    assert response.status_code == status.HTTP_204_NO_CONTENT
    [event] = recorded()
    assert str(create_user.id) not in event.current["recipients"]
    assert event.current["data"]["user_id"] == str(create_user.id)


def test_unknown_project_is_not_found(session_client, workspace):
    response = session_client.post(f"/api/workspaces/{workspace.slug}/projects/{workspace.id}/spotlight/")

    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_a_second_project_is_refused_while_a_spotlight_is_active(workspace, team):
    team["lead_client"].post(spotlight_url(workspace, team["project"]))

    response = team["stranger_client"].post(spotlight_url(workspace, second_project(workspace)))

    assert response.status_code == status.HTTP_409_CONFLICT
    assert response.data["code"] == "spotlight_active"
    assert recorded().count() == 1


def test_stopping_frees_the_workspace_for_another_project(workspace, team):
    team["lead_client"].post(spotlight_url(workspace, team["project"]))
    team["lead_client"].delete(spotlight_url(workspace, team["project"]))

    response = team["stranger_client"].post(spotlight_url(workspace, second_project(workspace)))

    assert response.status_code == status.HTTP_204_NO_CONTENT


def test_starting_the_same_project_twice_is_allowed(workspace, team):
    team["lead_client"].post(spotlight_url(workspace, team["project"]))

    response = team["lead_client"].post(spotlight_url(workspace, team["project"]))

    assert response.status_code == status.HTTP_204_NO_CONTENT


def test_stopping_another_project_does_not_release_the_lock(workspace, team):
    other = second_project(workspace)
    team["lead_client"].post(spotlight_url(workspace, team["project"]))

    stopped = team["stranger_client"].delete(spotlight_url(workspace, other))
    response = team["stranger_client"].post(spotlight_url(workspace, other))

    assert stopped.status_code == status.HTTP_204_NO_CONTENT
    assert response.status_code == status.HTTP_409_CONFLICT


def test_another_workspace_is_not_blocked(session_client, create_user, workspace, team):
    other = Workspace.objects.create(name="Other", slug="other-workspace", owner=create_user)
    WorkspaceMember.objects.create(workspace=other, member=create_user, role=20)
    project = Project.objects.create(name="CCC", identifier="CCC", workspace=other)
    team["lead_client"].post(spotlight_url(workspace, team["project"]))

    response = session_client.post(spotlight_url(other, project))

    assert response.status_code == status.HTTP_204_NO_CONTENT


def test_presence_mode_is_read_by_a_member(workspace, team):
    response = team["mate_client"].get(mode_url(workspace))

    assert response.status_code == status.HTTP_200_OK
    assert response.data == {"mode": "project_page", "can_change": False}


def test_workspace_admin_can_change_the_mode_only_when_the_plan_allows(session_client, workspace):
    assert session_client.get(mode_url(workspace)).data["can_change"] is True

    switch_off("project_presence_mode")

    response = session_client.get(mode_url(workspace))
    assert response.data == {"mode": "project_page", "can_change": False}


def test_presence_flag_off_refuses_the_mode(session_client, workspace):
    switch_off("project_presence")

    response = session_client.get(mode_url(workspace))

    assert response.status_code == status.HTTP_403_FORBIDDEN
    assert response.data["code"] == "feature_not_in_plan"
