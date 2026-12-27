# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Chat events go to the domain_events outbox together with the change they describe."""

from uuid import uuid4

import pytest
from django.db import connection, transaction
from django.test.utils import CaptureQueriesContext

from plane.bgtasks.chat_outbox import record_chat_event
from plane.db.models import (
    ChatConversation,
    ChatMessage,
    ChatParticipant,
    DomainEvent,
    ProjectMember,
    WorkspaceMember,
)
from plane.tests.unit.utils.workflow_factories import make_project, make_user

pytestmark = [pytest.mark.unit, pytest.mark.django_db]


@pytest.fixture
def project(workspace, create_user):
    project = make_project(workspace, create_user)
    ProjectMember.objects.create(project=project, workspace=workspace, member=create_user, role=20)
    return project


def private_chat(workspace, *users):
    conversation = ChatConversation.objects.create(workspace=workspace, kind="private", owner=users[0])
    for user in users:
        ChatParticipant.objects.create(conversation=conversation, user=user)
    return conversation


def only_event():
    return DomainEvent.objects.get(entity_type="conversation")


def recipients_of_only_event():
    return set(only_event().current["recipients"])


def ids(*users):
    return {str(user.id) for user in users}


def test_event_is_recorded_with_conversation_and_payload(workspace, create_user):
    conversation = private_chat(workspace, create_user)
    payload = {"id": str(uuid4()), "body_html": "<p>سلام</p>"}

    with transaction.atomic():
        record_chat_event(conversation.id, "message.created", payload, [create_user.id])

    event = only_event()
    assert event.type == "chat.message.created"
    assert event.entity_id == conversation.id
    assert event.workspace_id == workspace.id
    assert event.project_id is None
    assert event.current == {"recipients": [str(create_user.id)], "data": payload}
    assert event.published_at is None


def test_rollback_drops_the_event_with_the_chat_change(workspace, create_user):
    conversation = private_chat(workspace, create_user)

    with pytest.raises(RuntimeError):
        with transaction.atomic():
            ChatMessage.objects.create(conversation=conversation, sender=create_user, client_id=uuid4())
            record_chat_event(conversation.id, "message.created", {}, [create_user.id])
            assert DomainEvent.objects.filter(entity_type="conversation").exists()
            raise RuntimeError("undo")

    assert not DomainEvent.objects.filter(entity_type="conversation").exists()
    assert not ChatMessage.objects.filter(conversation=conversation).exists()


def test_private_chat_drops_removed_and_outside_people(workspace, create_user):
    stays, removed, left_workspace = (make_user(workspace) for _ in range(3))
    outsider = make_user(workspace)
    conversation = private_chat(workspace, create_user, stays, removed, left_workspace)
    ChatParticipant.objects.filter(conversation=conversation, user=removed).delete(soft=False)
    WorkspaceMember.objects.filter(workspace=workspace, member=left_workspace).update(is_active=False)

    everyone = [create_user.id, stays.id, removed.id, left_workspace.id, outsider.id]
    record_chat_event(conversation.id, "message.created", {}, everyone)

    assert recipients_of_only_event() == ids(create_user, stays)


def test_project_chat_drops_inactive_members_and_non_members(workspace, create_user, project):
    member = make_user(workspace, project)
    inactive = make_user(workspace, project)
    outsider = make_user(workspace)
    ProjectMember.objects.filter(project=project, member=inactive).update(is_active=False)
    conversation = ChatConversation.objects.create(workspace=workspace, kind="project", project=project)

    record_chat_event(conversation.id, "message.created", {}, [member.id, inactive.id, outsider.id])

    assert recipients_of_only_event() == ids(member)
    assert only_event().project_id == project.id


def test_recipients_are_never_added_and_not_repeated(workspace, create_user):
    other = make_user(workspace)
    conversation = private_chat(workspace, create_user, other)

    record_chat_event(conversation.id, "message.created", {}, [other.id, other.id])

    assert only_event().current["recipients"] == [str(other.id)]


def test_no_member_left_to_tell_records_nothing(workspace, create_user):
    conversation = private_chat(workspace, create_user)

    record_chat_event(conversation.id, "message.created", {}, [uuid4()])

    assert not DomainEvent.objects.filter(entity_type="conversation").exists()


def test_conversation_is_locked_so_its_events_keep_their_order(workspace, create_user):
    conversation = private_chat(workspace, create_user)

    with CaptureQueriesContext(connection) as queries:
        record_chat_event(conversation.id, "message.created", {}, [create_user.id])

    assert any("FOR NO KEY UPDATE" in query["sql"] for query in queries.captured_queries)
