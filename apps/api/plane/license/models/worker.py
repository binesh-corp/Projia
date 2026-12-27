# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The chat workers the instance admin registers. The event hub assigns them partitions, so
every column it may leave out has a database default."""

# Django imports
from django.contrib.postgres.functions import RandomUUID
from django.db import models

# Module imports
from plane.db.models.domain_event import DatabaseNow


class ChatWorker(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending"  # added in the panel, not heard from yet
        ACTIVE = "active"
        DISABLED = "disabled"

    id = models.UUIDField(primary_key=True, db_default=RandomUUID(), editable=False)
    name = models.CharField(max_length=80)
    address = models.CharField(max_length=255)
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.PENDING, db_default=Status.PENDING)
    credential_hash = models.CharField(max_length=64, unique=True)
    last_heartbeat_at = models.DateTimeField(null=True, blank=True)
    partition_count = models.PositiveSmallIntegerField(default=0, db_default=0)
    created_at = models.DateTimeField(db_default=DatabaseNow(), editable=False)

    class Meta:
        db_table = "chat_workers"
        ordering = ("created_at",)

    def __str__(self):
        return self.name
