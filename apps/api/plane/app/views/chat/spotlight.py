# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A project admin starts and stops broadcasting their view to the project."""

# Django imports
from django.db import transaction
from django.shortcuts import get_object_or_404

# Third party imports
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

# Module imports
from plane.bgtasks.chat_outbox import record_chat_event
from plane.db.models import ChatConversation, Project, ProjectMember
from plane.settings.redis import redis_instance
from plane.utils.chat import access

from .base import ChatBaseView

# The same safety TTL as the live server's spotlight state
LOCK_TTL_SECONDS = 12 * 60 * 60

RELEASE_LOCK = """
if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
end
return 0
"""


def lock_key(workspace_id):
    """One spotlight at a time in a workspace; the value is its project."""
    return f"spotlight-lock:{workspace_id}"


class ProjectSpotlightEndpoint(ChatBaseView):
    """Has its own flag instead of the chat one; only the delivery is the chat's."""

    feature_flag = "project_spotlight"

    def post(self, request, slug, project_id):
        return self._record("spotlight.started", project_id)

    def delete(self, request, slug, project_id):
        return self._record("spotlight.stopped", project_id)

    def _record(self, event_type, project_id):
        workspace, user = self.workspace(), self.request.user
        project = get_object_or_404(Project, pk=project_id, workspace=workspace)
        is_admin = (
            access.workspace_members(workspace.id).filter(member=user, role=access.ADMIN_ROLE).exists()
            or ProjectMember.objects.filter(
                project=project, member=user, role=access.ADMIN_ROLE, is_active=True
            ).exists()
        )
        if not is_admin:
            raise PermissionDenied("Only a project admin can use spotlight")
        if event_type == "spotlight.started" and project.archived_at:
            raise ValidationError({"error": "This project is archived"})

        key, redis_client = lock_key(workspace.id), redis_instance()
        acquired = False
        if event_type == "spotlight.started":
            acquired = redis_client.set(key, str(project.id), nx=True, ex=LOCK_TTL_SECONDS)
            if not acquired:
                if redis_client.get(key) != str(project.id).encode():
                    return Response(
                        {"error": "Another spotlight is active in this workspace", "code": "spotlight_active"},
                        status=status.HTTP_409_CONFLICT,
                    )
                redis_client.expire(key, LOCK_TTL_SECONDS)

        try:
            self._publish(event_type, workspace, project, user)
        except Exception:
            # Nobody was told of this spotlight, so it must not hold the workspace
            if acquired:
                redis_client.eval(RELEASE_LOCK, 1, key, str(project.id))
            raise
        if event_type == "spotlight.stopped":
            redis_client.eval(RELEASE_LOCK, 1, key, str(project.id))
        return Response(status=status.HTTP_204_NO_CONTENT)

    def _publish(self, event_type, workspace, project, user):
        with transaction.atomic():
            conversation, _ = ChatConversation.objects.get_or_create(
                workspace=workspace, project=project, kind=access.Kind.PROJECT
            )
            record_chat_event(
                conversation.id,
                event_type,
                {"type": event_type, "project_id": str(project.id), "user_id": str(user.id)},
                access.member_ids(conversation),
            )
