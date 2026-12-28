# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Send the notifications a person already gets to the devices they turned push on for."""

# Python imports
import logging

# Django imports
from django.db import transaction

# Third party imports
from celery import shared_task

# Module imports
from plane.bgtasks.notification_channel_task import resolve_channel_event
from plane.billing.services.entitlements import CHAT_FLAG_CODE, feature_gate_rejection
from plane.db.models import ChatNotification, Notification, Profile, PushSubscription
from plane.utils.chat import access
from plane.utils.push import PushResult, is_configured, push_allowed, send
from plane.utils.push_text import chat_payload, work_item_payload

logger = logging.getLogger("plane.worker")

WORK_ITEM = "work_item"
CHAT = "chat"
MAX_RETRIES = 3


def queue_push(kind, rows) -> None:
    """Hand saved notifications to the worker. Push is an extra, so this never fails its caller."""
    ids = [str(row.id) for row in rows]
    if not ids or not is_configured():
        return

    def enqueue():
        try:
            push_notifications.delay(kind, ids)
        except Exception:
            logger.warning("Could not queue push notifications", exc_info=True)

    transaction.on_commit(enqueue)


def _work_item_rows(ids):
    rows = Notification.objects.filter(id__in=ids, read_at__isnull=True, receiver__is_active=True)
    return [
        (row, row.workspace, lambda language, row=row: work_item_payload(row, resolve_channel_event(row), language))
        for row in rows.select_related("workspace", "triggered_by").order_by("created_at")
    ]


def _chat_rows(ids):
    rows = ChatNotification.objects.filter(id__in=ids, read_at__isnull=True, receiver__is_active=True)
    found = []
    for row in rows.select_related("conversation__workspace", "conversation__project", "message", "actor"):
        conversation = row.conversation
        # removed from the chat, or the message deleted, before the worker got here
        if str(row.receiver_id) not in access.member_ids(conversation) or (row.message and row.message.removed_at):
            continue
        if feature_gate_rejection(conversation.workspace, CHAT_FLAG_CODE) is None:
            found.append((row, conversation.workspace, lambda language, row=row: chat_payload(row, language)))
    return found


@shared_task
def push_notifications(kind, ids):
    if not is_configured():
        return
    rows = _chat_rows(ids) if kind == CHAT else _work_item_rows(ids)
    receivers = {row.receiver_id for row, _, _ in rows}
    devices = {}
    for device in PushSubscription.objects.filter(user_id__in=receivers):
        devices.setdefault(device.user_id, []).append(device)
    if not devices:
        return

    languages = dict(Profile.objects.filter(user_id__in=devices).values_list("user_id", "language"))
    allowed = {}
    for row, workspace, build in rows:
        if row.receiver_id not in devices:
            continue
        if workspace.id not in allowed:
            allowed[workspace.id] = push_allowed(workspace)
        if not allowed[workspace.id]:
            continue
        language = "fa" if (languages.get(row.receiver_id) or "").lower().startswith("fa") else "en"
        payload = build(language)
        for device in devices[row.receiver_id]:
            deliver_push.delay(str(device.id), str(row.receiver_id), payload)


@shared_task(bind=True, max_retries=MAX_RETRIES)
def deliver_push(self, subscription_id, receiver_id, payload):
    # The device may have changed hands since this was queued.
    device = PushSubscription.objects.filter(id=subscription_id, user_id=receiver_id).first()
    if device is None:
        return
    result = send(device, payload)
    if result is PushResult.GONE:
        device.delete(soft=False)
    elif result is PushResult.RETRY and self.request.retries < MAX_RETRIES:
        raise self.retry(countdown=30 * 2**self.request.retries)
