# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The instance admin registers chat workers; a worker is accepted only with its credential."""

import hashlib
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from plane.billing.tests.conftest import force_instance_admin_login, instance, instance_admin  # noqa: F401
from plane.db.models import User
from plane.license.models import ChatWorker

URL = "/api/instances/chat-workers/"
HEARTBEAT = f"{URL}heartbeat/"
DATA = {"name": "Relay 1", "address": "10.0.0.5:3020"}


@pytest.fixture
def god(db, instance_admin):  # noqa: F811
    User.objects.filter(pk=instance_admin.pk).update(username="instance-admin")
    client = APIClient()
    force_instance_admin_login(client, instance_admin)
    return client


@pytest.fixture
def outsider(db, instance, create_user):  # noqa: F811
    client = APIClient()
    force_instance_admin_login(client, create_user)
    return client


def _add(god):
    response = god.post(URL, DATA, format="json")
    assert response.status_code == status.HTTP_201_CREATED
    return response.data["worker"]["id"], response.data["credential"]


def _beat(credential=None):
    headers = {} if credential is None else {"HTTP_AUTHORIZATION": f"Bearer {credential}"}
    return APIClient().post(HEARTBEAT, **headers)


@pytest.mark.contract
class TestOnlyTheInstanceAdmin:
    def test_a_non_admin_gets_403_on_list_and_create(self, outsider):
        assert outsider.get(URL).status_code == status.HTTP_403_FORBIDDEN
        assert outsider.post(URL, DATA, format="json").status_code == status.HTTP_403_FORBIDDEN
        assert not ChatWorker.objects.exists()

    def test_a_non_admin_cannot_disable_or_delete(self, god, outsider):
        pk, _ = _add(god)

        assert (
            outsider.patch(f"{URL}{pk}/", {"status": "disabled"}, format="json").status_code
            == status.HTTP_403_FORBIDDEN
        )
        assert outsider.delete(f"{URL}{pk}/").status_code == status.HTTP_403_FORBIDDEN
        assert ChatWorker.objects.get(pk=pk).status == "pending"

    def test_an_anonymous_caller_is_refused(self, db):
        assert APIClient().get(URL).status_code in (401, 403)


@pytest.mark.contract
class TestManaging:
    def test_the_credential_is_shown_once_and_only_its_hash_is_stored(self, god):
        pk, credential = _add(god)

        worker = ChatWorker.objects.get(pk=pk)
        assert worker.credential_hash == hashlib.sha256(credential.encode()).hexdigest()
        assert credential not in str(list(ChatWorker.objects.values()))
        listed = str(god.get(URL).data)
        assert credential not in listed and worker.credential_hash not in listed

    def test_a_created_worker_is_listed_and_can_be_disabled(self, god):
        pk, _ = _add(god)

        (listed,) = god.get(URL).data["workers"]
        assert (listed["name"], listed["address"], listed["status"]) == ("Relay 1", "10.0.0.5:3020", "pending")
        assert (listed["online"], listed["last_heartbeat_at"], listed["partition_count"]) == (False, None, 0)

        response = god.patch(f"{URL}{pk}/", {"status": "disabled"}, format="json")

        assert response.status_code == status.HTTP_200_OK
        assert response.data["status"] == "disabled"
        assert ChatWorker.objects.get(pk=pk).status == "disabled"

    def test_an_enabled_again_worker_waits_for_its_next_heartbeat(self, god):
        pk, credential = _add(god)
        god.patch(f"{URL}{pk}/", {"status": "disabled"}, format="json")

        response = god.patch(f"{URL}{pk}/", {"status": "active"}, format="json")

        assert response.status_code == status.HTTP_200_OK
        assert response.data["online"] is False
        assert _beat(credential).status_code == status.HTTP_200_OK

    @pytest.mark.parametrize(
        "data",
        [{}, {"name": "w"}, {"address": "a:1"}, {"name": "  ", "address": "a:1"}, {"name": "x" * 81, "address": "a:1"}],
    )
    def test_a_name_and_an_address_are_required(self, god, data):
        assert god.post(URL, data, format="json").status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.parametrize("data", [{}, {"status": "pending"}, {"status": "nonsense"}])
    def test_only_active_and_disabled_can_be_set(self, god, data):
        pk, _ = _add(god)

        assert god.patch(f"{URL}{pk}/", data, format="json").status_code == status.HTTP_400_BAD_REQUEST

    def test_deleting_removes_the_worker_and_its_credential(self, god):
        pk, credential = _add(god)

        assert god.delete(f"{URL}{pk}/").status_code == status.HTTP_204_NO_CONTENT
        assert not ChatWorker.objects.exists()
        assert _beat(credential).status_code == status.HTTP_401_UNAUTHORIZED
        assert god.delete(f"{URL}{pk}/").status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.contract
class TestAWorkerNeedsItsCredential:
    @pytest.mark.parametrize("credential", [None, "", "wrong"])
    def test_without_a_valid_credential_it_is_not_accepted(self, god, credential):
        _add(god)

        assert _beat(credential).status_code == status.HTTP_401_UNAUTHORIZED
        assert ChatWorker.objects.get().last_heartbeat_at is None

    def test_the_stored_hash_is_not_a_credential(self, god):
        _add(god)

        assert _beat(ChatWorker.objects.get().credential_hash).status_code == status.HTTP_401_UNAUTHORIZED

    def test_a_valid_credential_is_accepted_and_the_worker_goes_online(self, god):
        pk, credential = _add(god)

        response = _beat(credential)

        assert response.status_code == status.HTTP_200_OK
        assert response.data["id"] == pk
        (listed,) = god.get(URL).data["workers"]
        assert (listed["status"], listed["online"]) == ("active", True)

    def test_a_disabled_worker_is_not_accepted(self, god):
        pk, credential = _add(god)
        god.patch(f"{URL}{pk}/", {"status": "disabled"}, format="json")

        assert _beat(credential).status_code == status.HTTP_401_UNAUTHORIZED
        assert ChatWorker.objects.get(pk=pk).status == "disabled"

    def test_a_silent_worker_is_offline(self, god):
        pk, credential = _add(god)
        _beat(credential)
        ChatWorker.objects.filter(pk=pk).update(last_heartbeat_at=timezone.now() - timedelta(seconds=30))

        assert god.get(URL).data["workers"][0]["online"] is False
