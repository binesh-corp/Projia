# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The devices a person receives push notifications on."""

# Django imports
from django.conf import settings

# Third party imports
from rest_framework import serializers, status
from rest_framework.response import Response

# Module imports
from plane.billing.services.entitlements import FEATURE_NOT_IN_PLAN_CODE, FEATURE_NOT_IN_PLAN_MESSAGE
from plane.db.models import PushSubscription, Workspace
from plane.utils.push import is_configured, is_push_endpoint, push_allowed

from ..base import BaseAPIView


class PushKeysSerializer(serializers.Serializer):
    p256dh = serializers.RegexField(r"^[A-Za-z0-9_=-]+$", max_length=200)
    auth = serializers.RegexField(r"^[A-Za-z0-9_=-]+$", max_length=100)


class PushSubscriptionSerializer(serializers.Serializer):
    endpoint = serializers.CharField(max_length=1000)
    keys = PushKeysSerializer()

    def validate_endpoint(self, value):
        if not is_push_endpoint(value):
            raise serializers.ValidationError("Not the address of a browser push service")
        return value


class PushSubscriptionEndpoint(BaseAPIView):
    def _allowed(self, user):
        """Push is per workspace: a device is worth registering when any of theirs has it."""
        workspaces = Workspace.objects.filter(
            workspace_member__member=user, workspace_member__is_active=True
        ).distinct()
        return any(push_allowed(workspace) for workspace in workspaces)

    def get(self, request):
        enabled = is_configured() and self._allowed(request.user)
        return Response(
            {"enabled": enabled, "public_key": settings.VAPID_PUBLIC_KEY if enabled else ""},
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        if not is_configured():
            return Response({"error": "Push notifications are not set up"}, status=status.HTTP_400_BAD_REQUEST)
        if not self._allowed(request.user):
            return Response(
                {"error": FEATURE_NOT_IN_PLAN_MESSAGE, "code": FEATURE_NOT_IN_PLAN_CODE},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = PushSubscriptionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # One row per device: whoever turns it on last owns it.
        PushSubscription.objects.update_or_create(
            endpoint=serializer.validated_data["endpoint"],
            defaults={
                "user": request.user,
                **serializer.validated_data["keys"],
                "session_key": request.session.session_key or "",
                "user_agent": request.META.get("HTTP_USER_AGENT", "")[:300],
            },
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request):
        endpoint = str(request.data.get("endpoint") or "")
        PushSubscription.objects.filter(user=request.user, endpoint=endpoint).delete(soft=False)
        return Response(status=status.HTTP_204_NO_CONTENT)
