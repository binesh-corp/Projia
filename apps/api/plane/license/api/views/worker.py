# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The instance admin's chat workers, and the heartbeat a worker proves itself with."""

# Python imports
import hashlib
import secrets

# Django imports
from django.utils import timezone

# Third party imports
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

# Module imports
from plane.license.api.serializers import ChatWorkerSerializer
from plane.license.models import ChatWorker

from .base import BaseAPIView


def _hash(credential: str) -> str:
    return hashlib.sha256(credential.encode()).hexdigest()


class ChatWorkerEndpoint(BaseAPIView):
    def get(self, request):
        return Response({"workers": ChatWorkerSerializer(ChatWorker.objects.all(), many=True).data})

    def post(self, request):
        serializer = ChatWorkerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # shown in this response only; the database keeps the hash
        credential = secrets.token_urlsafe(32)
        worker = serializer.save(credential_hash=_hash(credential))
        worker.refresh_from_db()
        return Response(
            {"worker": ChatWorkerSerializer(worker).data, "credential": credential},
            status=status.HTTP_201_CREATED,
        )


class ChatWorkerDetailEndpoint(BaseAPIView):
    def patch(self, request, pk):
        worker = ChatWorker.objects.filter(pk=pk).first()
        if worker is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        new_status = request.data.get("status")
        if new_status not in (ChatWorker.Status.ACTIVE, ChatWorker.Status.DISABLED):
            return Response({"error": "status must be active or disabled"}, status=status.HTTP_400_BAD_REQUEST)
        if new_status != worker.status:
            worker.status = new_status
            # it holds no partitions and is offline until its next heartbeat
            worker.last_heartbeat_at = None
            worker.partition_count = 0
            worker.save(update_fields=["status", "last_heartbeat_at", "partition_count"])
        return Response(ChatWorkerSerializer(worker).data)

    def delete(self, request, pk):
        deleted, _ = ChatWorker.objects.filter(pk=pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT if deleted else status.HTTP_404_NOT_FOUND)


class ChatWorkerHeartbeatEndpoint(BaseAPIView):
    """Called by a worker, not by a person: the bearer credential is the only way in."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        scheme, _, credential = request.headers.get("Authorization", "").partition(" ")
        workers = ChatWorker.objects.exclude(status=ChatWorker.Status.DISABLED)
        worker = workers.filter(credential_hash=_hash(credential)).first() if scheme == "Bearer" else None
        # one statement, so a disable arriving meanwhile is not undone
        if worker is None or not workers.filter(pk=worker.pk).update(
            status=ChatWorker.Status.ACTIVE, last_heartbeat_at=timezone.now()
        ):
            return Response({"error": "Unknown or disabled worker"}, status=status.HTTP_401_UNAUTHORIZED)
        return Response({"id": str(worker.pk)})
