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
from plane.utils.chat import access

from .base import ChatBaseView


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
        return Response(status=status.HTTP_204_NO_CONTENT)
