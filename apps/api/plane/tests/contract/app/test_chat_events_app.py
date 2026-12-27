# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Which events a chat change puts into the outbox, and for whom."""

import pytest

from plane.db.models import ChatMessage, DomainEvent, ProjectMember
from plane.tests.contract.app.chat_fixtures import (  # noqa: F401
    chat_url,
    direct,
    make_chat_project,
    make_member,
    of_kind,
    say,
)

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture
def published(workspace):
    """Run a call and return the events it recorded."""

    def run(call):
        last = DomainEvent.objects.order_by("-id").values_list("id", flat=True).first() or 0
        call()
        return [
            {
                "type": row.type.removeprefix("chat."),
                "conversation_id": str(row.entity_id),
                "workspace_id": row.workspace_id,
                **row.current,
            }
            for row in DomainEvent.objects.filter(id__gt=last).order_by("id")
        ]

    return run


def of_type(events, event_type):
    return [event for event in events if event["type"] == event_type]


def test_message_is_published_to_members_only(session_client, workspace, create_user, make_member, published):
    other, _ = make_member("other")
    make_member("bystander")
    room = direct(session_client, workspace, other).data["id"]

    events = published(lambda: say(session_client, workspace, room, "<p>hi</p>"))

    [event] = of_type(events, "message.created")
    assert sorted(event["recipients"]) == sorted([str(create_user.id), str(other.id)])
    assert event["workspace_id"] == workspace.id
    assert event["conversation_id"] == room
    assert event["data"]["body_html"] == "<p>hi</p>"
    [notification] = of_type(events, "notification.created")
    assert notification["recipients"] == [str(other.id)]


def test_removed_project_member_is_not_a_recipient(
    session_client, workspace, create_user, make_member, make_chat_project, published
):
    leaver, _ = make_member("leaver")
    project = make_chat_project("AAA", create_user, leaver)
    room = of_kind(session_client, workspace, "project")[0]["id"]
    ProjectMember.objects.filter(project=project, member=leaver).update(is_active=False)

    [event] = of_type(published(lambda: say(session_client, workspace, room, "<p>hi</p>")), "message.created")

    assert event["recipients"] == [str(create_user.id)]


def test_edit_and_removal_are_published(session_client, workspace, published):
    room = of_kind(session_client, workspace, "workspace")[0]["id"]
    message_id = say(session_client, workspace, room, "<p>hi</p>").data["id"]
    url = chat_url(workspace, "conversations", room, "messages", message_id)

    edited = published(lambda: session_client.patch(url, {"body_html": "<p>yo</p>"}, format="json"))
    assert of_type(edited, "message.updated")[0]["data"]["body_html"] == "<p>yo</p>"
    removed = published(lambda: session_client.delete(url))
    assert of_type(removed, "message.removed")[0]["data"]["is_removed"] is True


def test_removed_participant_is_told_of_the_removal(session_client, workspace, make_member, published):
    second, _ = make_member("second")
    third, _ = make_member("third")
    room = direct(session_client, workspace, second, third).data["id"]
    url = chat_url(workspace, "conversations", room, "members", third.id)

    [event] = of_type(published(lambda: session_client.delete(url)), "conversation.updated")

    assert str(third.id) in event["recipients"]


def test_new_private_chat_is_announced(session_client, workspace, make_member, published):
    other, _ = make_member("other")

    events = published(lambda: direct(session_client, workspace, other))

    assert str(other.id) in of_type(events, "conversation.updated")[0]["recipients"]


def test_leaver_of_an_emptied_chat_is_told(session_client, workspace, create_user, make_member, published):
    second, _ = make_member("second")
    third, third_client = make_member("third")
    room = direct(session_client, workspace, second, third).data["id"]
    session_client.delete(chat_url(workspace, "conversations", room, "members", second.id))
    session_client.delete(chat_url(workspace, "conversations", room, "members", third.id))
    url = chat_url(workspace, "conversations", room, "members", create_user.id)

    [event] = of_type(published(lambda: session_client.delete(url)), "conversation.updated")

    assert event["recipients"] == [str(create_user.id)]


def test_message_is_not_stored_without_its_event(session_client, workspace, monkeypatch):
    room = of_kind(session_client, workspace, "workspace")[0]["id"]

    def broken(*args, **kwargs):
        raise RuntimeError("outbox is broken")

    monkeypatch.setattr("plane.utils.chat.events.record_chat_event", broken)
    session_client.raise_request_exception = False

    response = say(session_client, workspace, room, "<p>hi</p>")

    assert response.status_code == 500
    assert not ChatMessage.objects.exists()
