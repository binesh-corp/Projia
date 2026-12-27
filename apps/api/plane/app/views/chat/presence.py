# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""How "online" is counted in a workspace."""

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.billing.services.entitlements import feature_gate_rejection
from plane.utils.chat import access

from .base import ChatBaseView

# the others are "app" (anywhere in the application) and "last_activity"; nothing stores a choice yet
DEFAULT_PRESENCE_MODE = "project_page"


class PresenceModeEndpoint(ChatBaseView):
    """Gated by presence itself; ``project_presence_mode`` only decides whether the mode may be chosen."""

    feature_flag = "project_presence"

    def get(self, request, slug):
        workspace = self.workspace()
        is_admin = access.workspace_members(workspace.id).filter(member=request.user, role=access.ADMIN_ROLE).exists()
        return Response(
            {
                "mode": DEFAULT_PRESENCE_MODE,
                "can_change": is_admin and feature_gate_rejection(workspace, "project_presence_mode") is None,
            },
            status=status.HTTP_200_OK,
        )
