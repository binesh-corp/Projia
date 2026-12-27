# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Project view visibility: the project default, the admin's right to lock a view as shared
with everyone, and whether members may change a view's access."""

from uuid import uuid4

import pytest
from rest_framework import status

from plane.app.views.view import base as view_base
from plane.db.models import IssueView, Project, ProjectMember, User


@pytest.fixture(autouse=True)
def _flag_on(monkeypatch):
    # The policy is gated by the project_view_access_policy flag; these tests cover the enabled path.
    monkeypatch.setattr(view_base, "has_feature", lambda workspace, code: True)


def _user(prefix):
    suffix = uuid4().hex[:8]
    return User.objects.create(email=f"{prefix}-{suffix}@plane.so", username=f"{prefix}_{suffix}")


def _project(workspace, identifier, creator, role, **settings):
    project = Project.objects.create(
        name=f"{identifier} project", identifier=identifier, workspace=workspace, **settings
    )
    ProjectMember.objects.create(workspace=workspace, project=project, member=creator, role=role)
    return project


def _views_url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/views/"


@pytest.mark.contract
class TestProjectViewAccessPolicy:
    @pytest.mark.django_db
    def test_member_view_defaults_to_project_default_when_access_omitted(self, session_client, workspace, create_user):
        project = _project(workspace, "DEF", create_user, role=15, default_view_access=0)

        response = session_client.post(_views_url(workspace, project), {"name": "Mine"}, format="json")

        assert response.status_code == status.HTTP_201_CREATED
        assert IssueView.objects.get(pk=response.json()["id"]).access == 0

    @pytest.mark.django_db
    def test_member_can_choose_access_when_policy_allows(self, session_client, workspace, create_user):
        project = _project(workspace, "ALW", create_user, role=15, members_can_change_view_access=True)

        response = session_client.post(_views_url(workspace, project), {"name": "Team", "access": 1}, format="json")

        assert response.status_code == status.HTTP_201_CREATED
        assert IssueView.objects.get(pk=response.json()["id"]).access == 1

    @pytest.mark.django_db
    def test_member_access_is_forced_to_default_when_policy_forbids_changes(
        self, session_client, workspace, create_user
    ):
        project = _project(
            workspace, "FRC", create_user, role=15, default_view_access=0, members_can_change_view_access=False
        )

        response = session_client.post(_views_url(workspace, project), {"name": "Try", "access": 1}, format="json")

        assert response.status_code == status.HTTP_201_CREATED
        assert IssueView.objects.get(pk=response.json()["id"]).access == 0

    @pytest.mark.django_db
    def test_member_cannot_create_locked_view(self, session_client, workspace, create_user):
        project = _project(workspace, "NLK", create_user, role=15)

        response = session_client.post(
            _views_url(workspace, project), {"name": "Nope", "is_locked": True}, format="json"
        )

        assert response.status_code == status.HTTP_201_CREATED
        view = IssueView.objects.get(pk=response.json()["id"])
        assert view.is_locked is False

    @pytest.mark.django_db
    def test_admin_creates_locked_shared_view_visible_to_everyone(self, session_client, workspace, create_user):
        project = _project(workspace, "ADM", create_user, role=20, default_view_access=0)

        response = session_client.post(
            _views_url(workspace, project), {"name": "Team board", "is_locked": True, "access": 0}, format="json"
        )

        assert response.status_code == status.HTTP_201_CREATED
        view = IssueView.objects.get(pk=response.json()["id"])
        assert view.is_locked is True
        assert view.access == 1

    @pytest.mark.django_db
    def test_member_cannot_edit_locked_view(self, session_client, workspace, create_user):
        admin = _user("admin")
        project = _project(workspace, "LCK", admin, role=20)
        ProjectMember.objects.create(workspace=workspace, project=project, member=create_user, role=15)
        view = IssueView.objects.create(
            name="Shared", project=project, workspace=workspace, owned_by=admin, is_locked=True, access=1
        )

        response = session_client.patch(
            f"{_views_url(workspace, project)}{view.id}/", {"name": "Hacked"}, format="json"
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        view.refresh_from_db()
        assert view.name == "Shared"

    @pytest.mark.django_db
    def test_admin_can_edit_locked_shared_view_owned_by_another_admin(self, session_client, workspace, create_user):
        other_admin = _user("admin2")
        project = _project(workspace, "EDT", create_user, role=20)
        ProjectMember.objects.create(workspace=workspace, project=project, member=other_admin, role=20)
        view = IssueView.objects.create(
            name="Shared", project=project, workspace=workspace, owned_by=other_admin, is_locked=True, access=1
        )

        response = session_client.patch(
            f"{_views_url(workspace, project)}{view.id}/", {"name": "Renamed"}, format="json"
        )

        assert response.status_code == status.HTTP_200_OK
        view.refresh_from_db()
        assert view.name == "Renamed"

    @pytest.mark.django_db
    def test_member_cannot_change_access_when_policy_forbids(self, session_client, workspace, create_user):
        project = _project(
            workspace, "PAT", create_user, role=15, default_view_access=1, members_can_change_view_access=False
        )
        view = IssueView.objects.create(
            name="Mine", project=project, workspace=workspace, owned_by=create_user, access=1
        )

        response = session_client.patch(f"{_views_url(workspace, project)}{view.id}/", {"access": 0}, format="json")

        assert response.status_code == status.HTTP_200_OK
        view.refresh_from_db()
        assert view.access == 1

    @pytest.mark.django_db
    def test_project_defaults_are_stored_on_project(self, workspace, create_user):
        project = _project(workspace, "STO", create_user, role=20)

        assert project.default_view_access == 1
        assert project.members_can_change_view_access is True
        assert User.objects.filter(pk=create_user.pk).exists()


@pytest.mark.contract
class TestProjectViewAccessPolicyFlagOff:
    @pytest.fixture(autouse=True)
    def _flag_off(self, monkeypatch):
        monkeypatch.setattr(view_base, "has_feature", lambda workspace, code: False)

    @pytest.mark.django_db
    def test_policy_ignored_when_flag_is_off(self, session_client, workspace, create_user):
        project = _project(
            workspace, "OFF", create_user, role=15, default_view_access=0, members_can_change_view_access=False
        )

        response = session_client.post(
            _views_url(workspace, project), {"name": "Team", "access": 0, "is_locked": True}, format="json"
        )

        assert response.status_code == status.HTTP_201_CREATED
        view = IssueView.objects.get(pk=response.json()["id"])
        assert view.access == 1
        assert view.is_locked is False

    @pytest.mark.django_db
    def test_admin_cannot_lock_view_when_flag_is_off(self, session_client, workspace, create_user):
        project = _project(workspace, "OFA", create_user, role=20)

        response = session_client.post(
            _views_url(workspace, project), {"name": "Shared", "is_locked": True}, format="json"
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert IssueView.objects.get(pk=response.json()["id"]).is_locked is False
