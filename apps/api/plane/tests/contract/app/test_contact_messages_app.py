# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The contact form of the marketing site, and its list in god mode."""

from importlib import import_module

import pytest
from django.apps import apps
from django.core.cache import cache
from rest_framework.test import APIClient

from plane.billing.models import FeatureFlag, Plan, PlanFeatureFlag
from plane.db.models import User
from plane.license.models import ContactMessage, Instance, InstanceAdmin

FORM = "/api/instances/contact/"
LIST = "/api/instances/contact-messages/"
SENT = {"name": "سارا احمدی", "phone": "+98 912 123 4567", "email": "sara@example.com", "message": "سلام"}


@pytest.fixture(autouse=True)
def open_form(db):
    """The tests build their tables without migrations, so the flag is registered the way the migration does it."""
    cache.clear()
    import_module("plane.license.migrations.0008_register_contact_form_flag").register_flag(apps, None)


@pytest.fixture
def user(db):
    return User.objects.create(email="admin@example.com", username="contact-admin")


@pytest.fixture
def admin(user):
    instance = Instance.objects.first() or Instance.objects.create(
        instance_name="test", instance_id="test", current_version="1", last_checked_at="2026-01-01T00:00:00Z"
    )
    InstanceAdmin.objects.create(instance=instance, user=user, role=20)
    client = APIClient()
    client.force_authenticate(user)
    return client


def send(**changes):
    return APIClient().post(FORM, {**SENT, **changes}, format="json")


@pytest.mark.contract
@pytest.mark.django_db
class TestContactForm:
    def test_the_flag_is_registered_on_and_new_plans_get_it(self):
        assert FeatureFlag.objects.get(code="contact_form").on_by_default
        plan = Plan.objects.create(code="new", name="new")
        assert PlanFeatureFlag.objects.get(plan=plan, feature_flag__code="contact_form").is_enabled

    def test_a_visitor_leaves_a_message(self):
        assert send(language="fa").status_code == 201
        message = ContactMessage.objects.get()
        assert (message.name, message.phone, message.language) == ("سارا احمدی", "+989121234567", "fa")
        assert not message.is_handled

    def test_email_and_message_are_optional(self):
        assert send(email="", message="").status_code == 201

    @pytest.mark.parametrize("typed", ["۰۹۱۲-۱۲۳-۴۵۶۷", "٠٩١٢ ١٢٣ ٤٥٦٧", "(0912) 123.4567"])
    def test_a_number_is_kept_the_way_it_is_dialled(self, typed):
        assert send(phone=typed).status_code == 201
        assert ContactMessage.objects.get().phone == "09121234567"

    @pytest.mark.parametrize(
        "wrong",
        [
            {"name": " "},
            {"phone": ""},
            {"phone": "12345"},
            {"phone": "call me"},
            {"phone": "+" + "1" * 16},
            {"email": "nobody"},
            {"message": "x" * 2001},
        ],
    )
    def test_what_cannot_be_answered_is_refused(self, wrong):
        response = send(**wrong)
        assert response.status_code == 400
        assert list(response.json()) == list(wrong)
        assert not ContactMessage.objects.exists()

    def test_a_visitor_cannot_mark_a_message_handled(self):
        send(is_handled=True)
        assert not ContactMessage.objects.get().is_handled

    def test_a_filled_trap_field_is_answered_but_not_kept(self):
        assert send(website="http://spam.example").status_code == 201
        assert not ContactMessage.objects.exists()

    def test_the_form_can_be_switched_off(self):
        # ``is_active`` True is what "off by default" is stored as
        FeatureFlag.objects.filter(code="contact_form").update(is_active=True)
        assert send().status_code == 404
        assert not ContactMessage.objects.exists()

    def test_too_many_messages_are_held_back(self):
        assert [send().status_code for _ in range(6)] == [201] * 5 + [429]


@pytest.mark.contract
@pytest.mark.django_db
class TestContactMessages:
    def test_only_an_instance_admin_reads_them(self, user):
        send()
        message = ContactMessage.objects.get()
        member = APIClient()
        member.force_authenticate(user)
        for client in (APIClient(), member):
            for response in (
                client.get(LIST),
                client.patch(f"{LIST}{message.id}/", {"is_handled": True}, format="json"),
                client.delete(f"{LIST}{message.id}/"),
            ):
                assert response.status_code in (401, 403)
        assert APIClient().get(FORM).status_code == 405

    def test_the_newest_comes_first_and_the_list_can_be_narrowed(self, admin):
        send(name="first")
        send(name="second")
        ContactMessage.objects.filter(name="first").update(is_handled=True)

        def names(query=""):
            return [row["name"] for row in admin.get(LIST + query).json()["results"]]

        assert names() == ["second", "first"]
        assert names("?is_handled=false") == ["second"]
        assert names("?is_handled=true") == ["first"]

    def test_only_the_handled_mark_changes(self, admin):
        send()
        message = ContactMessage.objects.get()
        response = admin.patch(f"{LIST}{message.id}/", {"is_handled": True, "phone": "1"}, format="json")
        assert response.status_code == 200
        message.refresh_from_db()
        assert message.is_handled and message.phone == "+989121234567"

    def test_a_deleted_message_is_gone_from_the_database(self, admin):
        send()
        message = ContactMessage.objects.get()
        assert admin.delete(f"{LIST}{message.id}/").status_code == 204
        assert not ContactMessage.all_objects.exists()
        assert admin.delete(f"{LIST}{message.id}/").status_code == 404
