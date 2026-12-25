# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A member's profile, and the AI's note on their notifications."""

# Python imports
import json
from importlib import import_module

# Third party imports
import pytest
from django.apps import apps
from rest_framework.test import APIClient

# Module imports
from plane.ai import client
from plane.assistant import notify, profile
from plane.billing.models import FeatureFlag
from plane.db.models import (
    AIUserProfile,
    Issue,
    Notification,
    Project,
    ProjectMember,
    User,
    WorkspaceMember,
)


@pytest.fixture(autouse=True)
def flags(db):
    for name in ("0063_register_ai_personal_profile_flag", "0064_register_ai_notifications_flag"):
        import_module(f"plane.billing.migrations.{name}").register_flag(apps, None)


@pytest.fixture
def project(workspace, create_user):
    project = Project.objects.create(name="Apollo", identifier="APL", workspace=workspace)
    ProjectMember.objects.create(project=project, member=create_user, role=20)
    return project


@pytest.fixture
def told(workspace, project, create_user):
    """A notification for the test user about a change to a work item."""
    actor = User.objects.create(email="a@plane.so", username="a", display_name="Asghar")
    issue = Issue.objects.create(project=project, workspace=workspace, name="Check etcd")
    return Notification.objects.create(
        workspace=workspace,
        project=project,
        receiver=create_user,
        triggered_by=actor,
        sender="in_app:issue_activities:assigned",
        entity_name="issue",
        entity_identifier=issue.pk,
        title="assigned you",
        data={"issue_activity": {"field": "assignees", "verb": "updated", "new_value": "me"}},
    )


@pytest.fixture
def model(monkeypatch):
    script = {"answer": '{"summary": "Asghar gave you APL-1.", "important": true}', "calls": []}

    def complete(role, messages, **options):
        script["calls"].append({"messages": messages, "user": options["user"]})
        if isinstance(script["answer"], Exception):
            raise script["answer"]
        return {"choices": [{"message": {"content": script["answer"]}}]}

    monkeypatch.setattr(client, "complete", complete)
    return script


def wants_ai(workspace, user, **fields):
    return AIUserProfile.objects.create(workspace=workspace, user=user, notification_mode="ai", **fields)


def url(workspace):
    return f"/api/workspaces/{workspace.slug}/ai-profile/"


@pytest.mark.django_db
class TestProfile:
    def test_a_member_keeps_their_own(self, session_client, workspace, create_user):
        assert session_client.get(url(workspace)).data["notification_mode"] == "ordinary"
        body = {"about": "Junior developer", "notification_mode": "ai"}
        assert session_client.put(url(workspace), body, format="json").data["about"] == "Junior developer"
        assert "Junior developer" in profile.prompt(workspace, create_user)

    def test_nobody_reads_anothers(self, session_client, workspace, create_user):
        session_client.put(url(workspace), {"about": "SECRET"}, format="json")
        other = User.objects.create(email="o@plane.so", username="o")
        WorkspaceMember.objects.create(workspace=workspace, member=other, role=15)
        api = APIClient()
        api.force_authenticate(user=other)
        assert "SECRET" not in json.dumps(api.get(url(workspace)).data)

    def test_without_the_feature(self, session_client, workspace):
        FeatureFlag.objects.filter(code__in=["ai_personal_profile", "ai_notifications"]).delete()
        assert session_client.put(url(workspace), {"notification_mode": "ai"}, format="json").status_code == 403
        assert session_client.put(url(workspace), {"about": "x"}, format="json").status_code == 403


@pytest.mark.django_db
class TestNotifications:
    def test_a_note_is_added_for_the_reader(self, told, model, workspace, create_user):
        wants_ai(workspace, create_user, about="Junior", notification_instruction="Explain terms")
        notify.explain([str(told.pk)])
        told.refresh_from_db()
        assert told.data["ai"] == {"summary": "Asghar gave you APL-1.", "important": True}
        assert told.title == "assigned you" and told.data["issue_activity"]["field"] == "assignees"
        assert model["calls"][0]["user"] == create_user
        system = model["calls"][0]["messages"][0]["content"]
        assert "Junior" in system and "Explain terms" in system

    @pytest.mark.parametrize("answer", ["not json", client.AIError("down"), '{"important": true}'])
    def test_a_bad_answer_leaves_the_ordinary_one(self, told, model, workspace, create_user, answer):
        wants_ai(workspace, create_user)
        model["answer"] = answer
        notify.explain([str(told.pk)])
        told.refresh_from_db()
        assert "ai" not in told.data

    def test_only_who_asked_is_queued(
        self, told, workspace, create_user, monkeypatch, django_capture_on_commit_callbacks
    ):
        sent = []
        monkeypatch.setattr(notify, "_send", lambda task, ids: sent.append(ids))
        with django_capture_on_commit_callbacks(execute=True):
            notify.queue([told])
        assert sent == []
        wants_ai(workspace, create_user)
        with django_capture_on_commit_callbacks(execute=True):
            notify.queue([told, told])
        assert len(sent) == 1

    def test_nothing_is_told_to_someone_who_left_the_project(self, told, model, workspace, create_user):
        wants_ai(workspace, create_user)
        ProjectMember.objects.filter(member=create_user).update(is_active=False)
        notify.explain([str(told.pk)])
        assert model["calls"] == []
