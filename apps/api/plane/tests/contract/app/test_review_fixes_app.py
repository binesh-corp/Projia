# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Defects found in the product review: a member could not open their own draft, a guest
could read other members' e-mail addresses on the profile page, and the PayPing
``paid`` callback answered 500."""

from uuid import uuid4

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import DraftIssue, User, WorkspaceMember


def _member(workspace, role):
    uid = uuid4().hex[:8]
    user = User.objects.create(email=f"u-{uid}@plane.so", username=f"u_{uid}")
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    client = APIClient()
    client.force_authenticate(user=user)
    return user, client


@pytest.mark.contract
@pytest.mark.django_db
class TestDraftOwnerAccess:
    def test_member_reads_own_draft_but_not_someone_elses(self, workspace):
        user, client = _member(workspace, 15)
        _, other_client = _member(workspace, 15)
        draft = DraftIssue(name="mine", workspace=workspace)
        draft.save(created_by_id=user.id)
        url = f"/api/workspaces/{workspace.slug}/draft-issues/{draft.id}/"

        assert client.get(url).status_code == status.HTTP_200_OK
        assert other_client.get(url).status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.contract
@pytest.mark.django_db
class TestProfileEmail:
    def test_guest_does_not_get_another_members_email(self, workspace, create_user):
        guest, guest_client = _member(workspace, 5)
        _, member_client = _member(workspace, 15)
        url = f"/api/workspaces/{workspace.slug}/user-profile/{create_user.id}/"

        assert guest_client.get(url).data["user_data"]["email"] == ""
        assert member_client.get(url).data["user_data"]["email"] == create_user.email
        own = f"/api/workspaces/{workspace.slug}/user-profile/{guest.id}/"
        assert guest_client.get(own).data["user_data"]["email"] == guest.email


@pytest.mark.contract
@pytest.mark.django_db
class TestPayPingPaidCallback:
    def test_unknown_payment_is_rejected_not_crashed(self):
        response = APIClient().get("/api/billing/callback/payping/paid/unknown-ref/unknown-code/")

        assert response.status_code == status.HTTP_404_NOT_FOUND
