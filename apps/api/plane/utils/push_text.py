# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What a push says, in the receiver's language, and the page it opens."""

# Module imports
from plane.db.models import (
    NOTIFICATION_EVENT_COMMENT,
    NOTIFICATION_EVENT_ISSUE_COMPLETED,
    NOTIFICATION_EVENT_MENTION,
    NOTIFICATION_EVENT_STATE_CHANGE,
    ChatConversation,
    ChatNotification,
)

TITLE_LIMIT = 100
BODY_LIMIT = 160

TEXTS = {
    "en": {
        "someone": "Someone",
        "mention": "{actor} mentioned you",
        "comment": "{actor} commented",
        "state": "{actor} changed the state to {state}",
        "completed": "{actor} completed this work item",
        "update": "{actor} updated this work item",
        "chat_mention": "{actor} mentioned you in {chat}",
        "chat_invite": "{actor} added you to a chat",
        "workspace_chat": "Workspace chat",
        "file": "Sent a file",
    },
    "fa": {
        "someone": "یک نفر",
        "mention": "{actor} شما را نام برد",
        "comment": "{actor} نظر داد",
        "state": "{actor} وضعیت را به {state} تغییر داد",
        "completed": "{actor} این تسک را کامل کرد",
        "update": "{actor} این تسک را تغییر داد",
        "chat_mention": "{actor} در {chat} شما را نام برد",
        "chat_invite": "{actor} شما را به یک گفتگو اضافه کرد",
        "workspace_chat": "گفتگوی ورک‌اسپیس",
        "file": "یک فایل فرستاد",
    },
}


def _short(text, limit):
    text = " ".join(str(text or "").split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _name(user, texts):
    return (user.display_name if user else "") or texts["someone"]


def _payload(language, title, body, url, tag):
    return {
        "title": _short(title, TITLE_LIMIT),
        "body": _short(body, BODY_LIMIT),
        "url": url,
        "tag": tag,
        "lang": language,
        "dir": "rtl" if language == "fa" else "ltr",
    }


def work_item_payload(notification, event, language) -> dict:
    texts = TEXTS[language]
    data = notification.data or {}
    issue = data.get("issue") or {}
    activity = data.get("issue_activity") or {}
    actor = _name(notification.triggered_by, texts)
    comment = activity.get("issue_comment") or ""

    if event == NOTIFICATION_EVENT_MENTION or "mentioned" in notification.sender:
        body = texts["mention"].format(actor=actor)
    elif event == NOTIFICATION_EVENT_COMMENT or activity.get("field") == "comment":
        body = f"{actor}: {comment}" if comment else texts["comment"].format(actor=actor)
    elif event == NOTIFICATION_EVENT_ISSUE_COMPLETED:
        body = texts["completed"].format(actor=actor)
    elif event == NOTIFICATION_EVENT_STATE_CHANGE or activity.get("field") == "state":
        body = texts["state"].format(actor=actor, state=activity.get("new_value") or issue.get("state_name"))
    else:
        body = texts["update"].format(actor=actor)

    key = f"{issue.get('identifier')}-{issue.get('sequence_id')}"
    return _payload(
        language,
        f"{key}: {issue.get('name')}",
        body,
        f"/{notification.workspace.slug}/browse/{key}/",
        f"work-item:{notification.entity_identifier}",
    )


def chat_payload(row, language) -> dict:
    texts = TEXTS[language]
    conversation = row.conversation
    actor = _name(row.actor, texts)
    text = (row.message.body_stripped or texts["file"]) if row.message else ""

    if row.kind == ChatNotification.Kind.INVITE:
        title, body = conversation.name or "Projia", texts["chat_invite"].format(actor=actor)
    elif row.kind == ChatNotification.Kind.MENTION:
        names = {
            ChatConversation.Kind.WORKSPACE: texts["workspace_chat"],
            ChatConversation.Kind.PROJECT: conversation.project.name if conversation.project else "",
        }
        chat = names.get(conversation.kind) or conversation.name
        title = texts["chat_mention"].format(actor=actor, chat=chat) if chat else texts["mention"].format(actor=actor)
        body = text
    elif conversation.name:
        title, body = conversation.name, f"{actor}: {text}"
    else:
        title, body = actor, text

    return _payload(
        language,
        title,
        body,
        f"/{conversation.workspace.slug}/chat/{conversation.id}/",
        f"chat:{conversation.id}",
    )
