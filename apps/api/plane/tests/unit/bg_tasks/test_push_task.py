# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What is pushed, to whom, and what happens when a push service says no."""

import base64
import json
import uuid
from unittest import mock

import http_ece
import pytest
from celery.exceptions import Retry
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from django.utils import timezone

from plane.billing.models import FeatureFlag
from plane.bgtasks import push_task
from plane.db.models import (
    ChatConversation,
    ChatMessage,
    ChatNotification,
    Notification,
    Profile,
    Project,
    PushSubscription,
    User,
    WorkspaceMember,
)
from plane.utils import push
from plane.utils.push import PushResult

pytestmark = [pytest.mark.unit, pytest.mark.django_db]


def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def public_bytes(key):
    return key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)


@pytest.fixture(autouse=True)
def vapid(settings):
    key = ec.generate_private_key(ec.SECP256R1())
    settings.VAPID_PUBLIC_KEY = b64(public_bytes(key))
    settings.VAPID_PRIVATE_KEY = b64(key.private_numbers().private_value.to_bytes(32, "big"))
    settings.VAPID_SUBJECT = "https://projia.example"


@pytest.fixture
def receiver(workspace):
    user = User.objects.create(email="sara@example.com", username="sara", display_name="Sara")
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=15)
    Profile.objects.create(user=user, language="en")
    return user


@pytest.fixture
def device(receiver):
    return PushSubscription.objects.create(
        user=receiver, endpoint="https://fcm.googleapis.com/fcm/send/1", p256dh="p", auth="a"
    )


@pytest.fixture
def notification(workspace, create_user, receiver):
    create_user.display_name = "Ali"
    create_user.save()

    def make(**kwargs):
        activity = kwargs.pop("activity", {"field": "comment", "verb": "created", "issue_comment": "Looks good"})
        return Notification.objects.create(
            workspace=workspace,
            project=Project.objects.get_or_create(name="Web", identifier="WEB", workspace=workspace)[0],
            receiver=receiver,
            triggered_by=create_user,
            entity_name="issue",
            entity_identifier=uuid.uuid4(),
            sender=kwargs.pop("sender", "in_app:issue_activities:subscribed"),
            title="x",
            data={
                "issue": {"identifier": "WEB", "sequence_id": 7, "name": "Fix login", "state_name": "Done"},
                "issue_activity": activity,
            },
            **kwargs,
        )

    return make


def run(kind, *rows):
    """The payloads the worker hands to devices."""
    with mock.patch.object(push_task.deliver_push, "delay") as delay:
        push_task.push_notifications(kind, [str(row.id) for row in rows])
    return [call.args[2] for call in delay.call_args_list]


def test_comment_says_who_what_and_opens_the_work_item(workspace, device, notification):
    row = notification()

    assert run("work_item", row) == [
        {
            "title": "WEB-7: Fix login",
            "body": "Ali: Looks good",
            "url": f"/{workspace.slug}/browse/WEB-7/",
            "tag": f"work-item:{row.entity_identifier}",
            "lang": "en",
            "dir": "ltr",
        }
    ]


def test_persian_reader_gets_persian(device, notification, receiver):
    Profile.objects.filter(user=receiver).update(language="fa")
    row = notification(activity={"field": "state", "verb": "updated", "new_value": "انجام شد"})

    (payload,) = run("work_item", row)

    assert payload["body"] == "Ali وضعیت را به انجام شد تغییر داد"
    assert payload["dir"] == "rtl"


def test_mention_and_other_changes(device, notification):
    mention = notification(sender="in_app:issue_activities:mentioned")
    change = notification(activity={"field": "priority", "verb": "updated", "new_value": "high"})

    assert [row["body"] for row in run("work_item", mention, change)] == [
        "Ali mentioned you",
        "Ali updated this work item",
    ]


def test_long_text_is_cut(device, notification):
    row = notification(activity={"field": "comment", "issue_comment": "a" * 5000})

    (payload,) = run("work_item", row)

    assert len(payload["body"]) == 160


def test_what_was_already_read_is_not_pushed(device, notification):
    assert run("work_item", notification(read_at=timezone.now())) == []


def test_nobody_without_a_device_or_an_active_account_is_pushed(notification, receiver):
    assert run("work_item", notification()) == []
    PushSubscription.objects.create(user=receiver, endpoint="https://fcm.googleapis.com/2", p256dh="p", auth="a")
    User.objects.filter(pk=receiver.pk).update(is_active=False)
    assert run("work_item", notification()) == []


def test_flag_off_pushes_nothing(device, notification):
    FeatureFlag.objects.filter(code="push_notifications").delete()
    FeatureFlag.objects.create(code="push_notifications", name="push", is_active=True)

    assert run("work_item", notification()) == []


@pytest.fixture
def chat_row(workspace, create_user, receiver):
    create_user.display_name = "Ali"
    create_user.save()

    def make(kind="message", chat_kind="private", text="Hi there", name=""):
        chat = ChatConversation.objects.create(workspace=workspace, kind=chat_kind, name=name)
        for user in (create_user, receiver):
            chat.participants.create(user=user)
        message = None
        if kind != "invite":
            message = ChatMessage.objects.create(
                conversation=chat, sender=create_user, body_stripped=text, client_id=uuid.uuid4()
            )
        return ChatNotification.objects.create(
            receiver=receiver, conversation=chat, message=message, actor=create_user, kind=kind
        )

    return make


def test_private_message_opens_the_chat(workspace, device, chat_row):
    row = chat_row()

    (payload,) = run("chat", row)

    assert (payload["title"], payload["body"]) == ("Ali", "Hi there")
    assert payload["url"] == f"/{workspace.slug}/chat/{row.conversation_id}/"
    assert payload["tag"] == f"chat:{row.conversation_id}"


def test_the_other_chat_notifications(device, chat_row):
    rows = [
        chat_row(name="Design"),
        chat_row(kind="mention", chat_kind="workspace"),
        chat_row(kind="invite"),
        chat_row(text=""),
    ]

    assert {(row["title"], row["body"]) for row in run("chat", *rows)} == {
        ("Design", "Ali: Hi there"),
        ("Ali mentioned you in Workspace chat", "Hi there"),
        ("Projia", "Ali added you to a chat"),
        ("Ali", "Sent a file"),
    }


def test_left_chat_deleted_message_or_chat_off_pushes_nothing(device, chat_row, receiver):
    left, deleted, off = chat_row(), chat_row(), chat_row()
    left.conversation.participants.filter(user=receiver).delete(soft=False)
    ChatMessage.objects.filter(pk=deleted.message_id).update(removed_at=timezone.now())
    assert run("chat", left, deleted) == []

    FeatureFlag.objects.filter(code="chat").delete()
    FeatureFlag.objects.create(code="chat", name="chat", is_active=True)
    assert run("chat", off) == []


def test_a_dead_broker_never_reaches_the_caller(notification, django_capture_on_commit_callbacks):
    with mock.patch.object(push_task.push_notifications, "delay", side_effect=OSError) as delay:
        with django_capture_on_commit_callbacks(execute=True):
            push_task.queue_push("work_item", [notification()])
    delay.assert_called_once()


def test_nothing_is_queued_without_keys(notification, settings, django_capture_on_commit_callbacks):
    settings.VAPID_PUBLIC_KEY = ""
    with mock.patch.object(push_task.push_notifications, "delay") as delay:
        with django_capture_on_commit_callbacks(execute=True):
            push_task.queue_push("work_item", [notification()])
    delay.assert_not_called()


def answer(status_code):
    return mock.Mock(status_code=status_code, text="", reason="", headers={})


def test_the_device_can_read_what_was_sent(device):
    browser, secret = ec.generate_private_key(ec.SECP256R1()), b"0123456789abcdef"
    device.p256dh, device.auth = b64(public_bytes(browser)), b64(secret)

    with mock.patch.object(push.requests.Session, "request", return_value=answer(201)) as request:
        assert push.send(device, {"title": "سلام"}) is PushResult.SENT

    sent = request.call_args.kwargs
    assert sent["allow_redirects"] is False
    body = http_ece.decrypt(sent["data"], private_key=browser, auth_secret=secret, version="aes128gcm")
    assert json.loads(body) == {"title": "سلام"}


@pytest.mark.parametrize(
    "status, result",
    [
        (404, PushResult.GONE),
        (410, PushResult.GONE),
        (429, PushResult.RETRY),
        (503, PushResult.RETRY),
        (302, PushResult.REFUSED),
        (403, PushResult.REFUSED),
    ],
)
def test_what_a_refusal_means(device, status, result):
    device.p256dh = b64(public_bytes(ec.generate_private_key(ec.SECP256R1())))
    device.auth = b64(b"0123456789abcdef")
    with mock.patch.object(push.requests.Session, "request", return_value=answer(status)):
        assert push.send(device, {}) is result


def test_unusable_device_keys_do_not_raise(device):
    assert push.send(device, {}) is PushResult.REFUSED


def deliver(device, result, user_id=None):
    with mock.patch.object(push_task, "send", return_value=result) as send:
        push_task.deliver_push(str(device.id), str(user_id or device.user_id), {})
    return send


def test_a_gone_device_is_forgotten(device):
    deliver(device, PushResult.GONE)
    assert PushSubscription.all_objects.count() == 0


def test_a_refused_device_is_kept(device):
    deliver(device, PushResult.REFUSED)
    assert PushSubscription.objects.count() == 1


def test_a_busy_service_is_tried_again(device):
    with mock.patch.object(push_task.deliver_push, "retry", return_value=Retry()) as retry:
        with pytest.raises(Retry):
            deliver(device, PushResult.RETRY)
    retry.assert_called_once_with(countdown=30)


def test_a_device_that_changed_hands_gets_nothing(device, create_user):
    deliver(device, PushResult.SENT, user_id=create_user.id).assert_not_called()
