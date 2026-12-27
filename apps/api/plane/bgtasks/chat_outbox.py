# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Put chat events into the ``domain_events`` outbox, which the event hub delivers.

The event is a row of the same database as the chat change, so both commit or
neither does. Who hears it is settled here; nothing downstream checks access.

The row reads:

- ``type``: ``chat.<event_type>``
- ``entity_type`` / ``entity_id``: ``conversation`` and its id, which is what keeps order
- ``current``: ``{"recipients": [user ids], "data": payload}``
"""

# Python imports
from uuid import UUID

# Django imports
from django.db import transaction

# Module imports
from plane.db.models import ChatConversation, DomainEvent
from plane.utils.chat import access


def record_chat_event(
    conversation_id: UUID,
    event_type: str,
    payload: dict,
    recipient_ids: list[UUID],
    former_ids: list[UUID] = (),
) -> None:
    """Record one event of a conversation. Call it in the transaction of the chat change.

    ``recipient_ids`` is narrowed to the people in the conversation right now, never
    widened; when nobody is left, nothing is recorded. ``payload`` must be JSON.
    ``former_ids`` are people who were just removed and must hear of it anyway.
    """
    with transaction.atomic():
        # Held until commit, so the ids of one conversation's events follow commit order.
        # NO KEY: a plain FOR UPDATE deadlocks two senders, whose new messages both reference the row.
        conversation = ChatConversation.all_objects.select_for_update(no_key=True).get(pk=conversation_id)
        wanted = {str(i) for i in recipient_ids}
        recipients = [i for i in access.member_ids(conversation) if i in wanted]
        recipients += sorted({str(i) for i in former_ids} - set(recipients))
        if not recipients:
            return
        DomainEvent.objects.create(
            type=f"chat.{event_type}",
            workspace_id=conversation.workspace_id,
            project_id=conversation.project_id,
            entity_type="conversation",
            entity_id=conversation.id,
            actor_type="system",
            origin="chat",
            current={"recipients": recipients, "data": payload},
        )
