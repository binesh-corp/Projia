# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.conf import settings
from django.db import models

from .base import BaseModel


class PushSubscription(BaseModel):
    """One browser or installed app that a person asked to be notified on.

    Rows are always deleted for real: a kept one would still hold a working address.
    """

    user = models.ForeignKey(settings.AUTH_USER_MODEL, related_name="push_subscriptions", on_delete=models.CASCADE)
    # the address the browser's push service gave this device
    endpoint = models.CharField(max_length=1000, unique=True)
    p256dh = models.CharField(max_length=200)
    auth = models.CharField(max_length=100)
    # the sign-in that made it, so signing out ends it
    session_key = models.CharField(max_length=128, blank=True, default="", db_index=True)
    user_agent = models.CharField(max_length=300, blank=True, default="")

    class Meta:
        db_table = "push_subscriptions"
        ordering = ("-created_at",)
