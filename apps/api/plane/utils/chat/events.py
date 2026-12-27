# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Tell who may hear what happened in a chat.

The event goes to the outbox, so call these in the transaction of the change:
both commit or neither does. The chat workers deliver it from there.
"""

# Module imports
from plane.bgtasks.chat_outbox import record_chat_event
from plane.utils.chat import access


def publish(event_type, conversation, data, recipient_ids, former_ids=()) -> None:
    record_chat_event(conversation.id, event_type, data, list(recipient_ids), former_ids=former_ids)


def publish_to_members(event_type, conversation, data) -> None:
    publish(event_type, conversation, data, access.member_ids(conversation))
