# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Web Push: which devices may be reached, and sending one message to one of them."""

# Python imports
import json
import logging
from enum import Enum
from urllib.parse import urlsplit

# Django imports
from django.conf import settings

# Third party imports
import requests
from pywebpush import WebPushException, webpush

# Module imports
from plane.billing.services.entitlements import PUSH_NOTIFICATIONS_FLAG_CODE, feature_gate_rejection

logger = logging.getLogger("plane.worker")

# The server calls the address a browser hands over, so only the browsers' own push services count.
PUSH_HOSTS = ("fcm.googleapis.com", "updates.push.services.mozilla.com")
PUSH_HOST_SUFFIXES = (".push.apple.com", ".notify.windows.com", ".push.services.mozilla.com")

TTL_SECONDS = 24 * 60 * 60
TIMEOUT_SECONDS = 10


class PushResult(Enum):
    SENT = "sent"
    GONE = "gone"  # the device no longer exists: forget it
    RETRY = "retry"
    REFUSED = "refused"


class _NoRedirectSession(requests.Session):
    """A push service never redirects; following one could lead anywhere."""

    def request(self, *args, **kwargs):
        kwargs["allow_redirects"] = False
        return super().request(*args, **kwargs)


def is_configured() -> bool:
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


def is_push_endpoint(url: str) -> bool:
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    return (
        parts.scheme == "https"
        and port in (None, 443)
        and not parts.username
        and (host in PUSH_HOSTS or host.endswith(PUSH_HOST_SUFFIXES))
    )


def push_allowed(workspace) -> bool:
    return feature_gate_rejection(workspace, PUSH_NOTIFICATIONS_FLAG_CODE) is None


def send(subscription, payload: dict) -> PushResult:
    try:
        webpush(
            subscription_info={
                "endpoint": subscription.endpoint,
                "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
            },
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            # a new dict every time: pywebpush writes the audience into it
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            ttl=TTL_SECONDS,
            timeout=TIMEOUT_SECONDS,
            headers={"Urgency": "high"},
            requests_session=_NoRedirectSession(),
        )
        return PushResult.SENT
    except WebPushException as error:
        status = error.response.status_code if error.response is not None else None
        if status in (404, 410):
            return PushResult.GONE
        # The address is a secret, so only the host is logged.
        logger.warning("Push to %s refused with %s", urlsplit(subscription.endpoint).hostname, status)
        return PushResult.RETRY if status == 429 or (status or 0) >= 500 else PushResult.REFUSED
    except requests.RequestException as error:
        logger.warning("Push to %s failed: %s", urlsplit(subscription.endpoint).hostname, type(error).__name__)
        return PushResult.RETRY
    except ValueError:
        # Bad device keys, or ours. Kept, because a wrong key of ours must not wipe every device.
        logger.warning("Push subscription %s could not be encrypted for", subscription.id)
        return PushResult.REFUSED
