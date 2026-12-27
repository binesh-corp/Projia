# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
from datetime import timedelta

# Django imports
from django.utils import timezone

# Third party imports
from rest_framework import serializers

# Module imports
from plane.license.models import ChatWorker

# A worker silent for longer than this counts as offline.
ONLINE_WINDOW = timedelta(seconds=15)


class ChatWorkerSerializer(serializers.ModelSerializer):
    online = serializers.SerializerMethodField()

    class Meta:
        model = ChatWorker
        # credential_hash is deliberately absent
        fields = ["id", "name", "address", "status", "online", "last_heartbeat_at", "partition_count", "created_at"]
        read_only_fields = ["status", "last_heartbeat_at", "partition_count", "created_at"]

    def get_online(self, worker) -> bool:
        if worker.status != ChatWorker.Status.ACTIVE or worker.last_heartbeat_at is None:
            return False
        return timezone.now() - worker.last_heartbeat_at <= ONLINE_WINDOW
