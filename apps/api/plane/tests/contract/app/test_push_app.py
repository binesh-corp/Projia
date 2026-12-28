# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Turning push on and off for a device."""

import pytest
from rest_framework.test import APIClient

from plane.billing.models import FeatureFlag
from plane.db.models import PushSubscription
from plane.tests.contract.app.chat_fixtures import make_member  # noqa: F401

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

URL = "/api/users/me/push/"
ENDPOINT = "https://fcm.googleapis.com/fcm/send/device-1"


@pytest.fixture(autouse=True)
def vapid(settings):
    settings.VAPID_PUBLIC_KEY = "public"
    settings.VAPID_PRIVATE_KEY = "private"


def register(client, endpoint=ENDPOINT):
    body = {"endpoint": endpoint, "keys": {"p256dh": "BPub_key-1", "auth": "secret_1"}}
    return client.post(URL, body, format="json")


def switch_off():
    FeatureFlag.objects.filter(code="push_notifications").delete()
    FeatureFlag.objects.create(code="push_notifications", name="push", is_active=True)


def test_the_browser_gets_the_public_key(session_client, workspace):
    assert session_client.get(URL).data == {"enabled": True, "public_key": "public"}


def test_not_configured_is_hidden_and_refused(session_client, workspace, settings):
    settings.VAPID_PRIVATE_KEY = ""

    assert session_client.get(URL).data == {"enabled": False, "public_key": ""}
    assert register(session_client).status_code == 400


def test_flag_off_is_hidden_and_refused(session_client, workspace):
    switch_off()

    assert session_client.get(URL).data["enabled"] is False
    response = register(session_client)
    assert response.status_code == 403
    assert response.data["code"] == "feature_not_in_plan"
    assert PushSubscription.objects.count() == 0


def test_registering_twice_keeps_one_row(session_client, workspace, create_user):
    assert register(session_client).status_code == 204
    assert register(session_client).status_code == 204

    row = PushSubscription.objects.get()
    assert (row.user, row.endpoint, row.p256dh, row.auth) == (create_user, ENDPOINT, "BPub_key-1", "secret_1")


def test_a_device_belongs_to_whoever_turned_it_on_last(session_client, workspace, make_member):  # noqa: F811
    other, other_client = make_member("other")
    register(session_client)

    register(other_client)

    assert PushSubscription.objects.get().user == other


@pytest.mark.parametrize(
    "endpoint",
    [
        "http://fcm.googleapis.com/fcm/send/x",
        "https://localhost/x",
        "https://169.254.169.254/latest/meta-data",
        "https://fcm.googleapis.com.evil.example/x",
        "https://evilpush.apple.com.example/x",
        "https://fcm.googleapis.com:6379/x",
        "https://fcm.googleapis.com@10.0.0.1/x",
        "https://[bad/x",
        "not a url",
    ],
)
def test_only_push_services_are_accepted(session_client, workspace, endpoint):
    assert register(session_client, endpoint).status_code == 400
    assert PushSubscription.objects.count() == 0


@pytest.mark.parametrize(
    "endpoint",
    [
        "https://web.push.apple.com/abc",
        "https://updates.push.services.mozilla.com/wpush/v2/abc",
        "https://db5p.notify.windows.com/w/?token=abc",
    ],
)
def test_the_other_browsers_are_accepted(session_client, workspace, endpoint):
    assert register(session_client, endpoint).status_code == 204


def test_turning_off_removes_only_my_own_device(session_client, workspace, make_member):  # noqa: F811
    _, other_client = make_member("other")
    register(session_client)

    other_client.delete(URL, {"endpoint": ENDPOINT}, format="json")
    assert PushSubscription.all_objects.count() == 1

    assert session_client.delete(URL, {"endpoint": ENDPOINT}, format="json").status_code == 204
    assert PushSubscription.all_objects.count() == 0


def test_signing_out_ends_push_on_that_device_only(workspace, create_user):
    phone, laptop = APIClient(), APIClient()
    phone.force_login(create_user)
    laptop.force_login(create_user)
    assert register(phone).status_code == 204
    assert register(laptop, ENDPOINT + "-laptop").status_code == 204

    phone.post("/auth/sign-out/")

    assert [row.endpoint for row in PushSubscription.all_objects.all()] == [ENDPOINT + "-laptop"]


def test_a_visitor_is_refused(workspace):
    assert register(APIClient()).status_code in (401, 403)
