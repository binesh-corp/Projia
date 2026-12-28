# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Project Mindmap endpoints. Tree rules live in plane.utils.mindmap; these views only route,
gate (plan + role), scope every lookup to the URL's workspace/project/map, and shape responses."""

# Python imports
import uuid
from collections.abc import Mapping

# Django imports
from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404

# Third party imports
from rest_framework import status
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ProjectEntityPermission
from plane.app.views.base import BaseAPIView
from plane.billing.services.entitlements import project_mindmap_rejection, workspace_mindmap_rejection
from plane.db.models import (
    Cycle,
    CycleIssue,
    MindMap,
    MindMapLink,
    MindMapNode,
    Project,
    ProjectMember,
    Workspace,
    WorkspaceMember,
)
from plane.utils.mindmap import (
    UNSET,
    MindMapRuleError,
    clean_assignee_ids,
    create_link,
    create_node,
    delete_node,
    fill_from_modules,
    move_mindmap,
    serialize_mindmap,
    update_node,
)
from plane.utils.mindmap_tasks import active_cycle, create_tasks, pending_task_nodes, set_issue_assignees
from plane.utils.host import base_host


def _name_from(request):
    name = request.data.get("name")
    if not isinstance(name, str) or not name.strip():
        raise MindMapRuleError("A name is required.")
    return name.strip()[:255]


def _serialize_link(link):
    return {"id": link.id, "source_id": link.source_id, "target_id": link.target_id, "label": link.label}


class WorkspaceMindMapPermission(BasePermission):
    """Workspace maps belong to the workspace's admins and members; guests see none."""

    def has_permission(self, request, view):
        if request.user.is_anonymous:
            return False
        return WorkspaceMember.objects.filter(
            workspace__slug=view.workspace_slug, member=request.user, role__in=[20, 15], is_active=True
        ).exists()


def _maps_of(project_id, slug):
    """The maps of one project, or the workspace's own maps when there is no project."""
    return MindMap.objects.filter(project_id=project_id, workspace__slug=slug)


class MindMapBaseEndpoint(BaseAPIView):
    """Common gate: plan flag first, then rule errors become HTTP 400. Without a project in the URL
    the endpoint serves the workspace's own maps."""

    def get_permissions(self):
        return [ProjectEntityPermission() if self.project_id else WorkspaceMindMapPermission()]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.method in ("POST", "PUT", "PATCH") and not isinstance(request.data, Mapping):
            raise MindMapRuleError("The request body must be an object.")
        self.project = None
        if self.project_id:
            self.project = (
                Project.objects.select_related("workspace")
                .filter(pk=self.project_id, workspace__slug=self.workspace_slug)
                .first()
            )
            if self.project is None:
                raise Http404
            self.workspace = self.project.workspace
        else:
            self.workspace = Workspace.objects.filter(slug=self.workspace_slug).first()

    def handle_exception(self, exc):
        if isinstance(exc, MindMapRuleError):
            return Response({"error": exc.message}, status=status.HTTP_400_BAD_REQUEST)
        return super().handle_exception(exc)

    def rejection(self):
        gate = project_mindmap_rejection if self.project else workspace_mindmap_rejection
        rejection = gate(self.workspace)
        if rejection is None:
            return None
        return Response(rejection, status=status.HTTP_403_FORBIDDEN)

    def get_mindmap(self, mindmap_id, lock=False):
        queryset = _maps_of(self.project_id, self.workspace_slug).filter(pk=mindmap_id)
        if lock:
            # of=("self",): the workspace__slug filter joins workspaces; lock the map row only.
            queryset = queryset.select_for_update(of=("self",))
        mindmap = queryset.first()
        if mindmap is None:
            raise Http404
        return mindmap

    def get_node(self, mindmap, node_id):
        node = MindMapNode.objects.filter(pk=node_id, mindmap=mindmap).select_related("mindmap").first()
        if node is None:
            raise Http404
        return node

    def restricted_to(self):
        """A guest who may not see all features reads only the details of work items they created."""
        if self.project is None or self.project.guest_view_all_features:
            return None
        is_guest = ProjectMember.objects.filter(
            project_id=self.project.pk, member=self.request.user, role=5, is_active=True
        ).exists()
        return self.request.user.id if is_guest else None

    def serialize(self, mindmap):
        return serialize_mindmap(mindmap, only_created_by=self.restricted_to())

    def node_payload(self, mindmap, node_id):
        return next(row for row in self.serialize(mindmap)["nodes"] if row["id"] == node_id)


class MindMapListEndpoint(MindMapBaseEndpoint):
    def get(self, request, slug, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        maps = _maps_of(project_id, slug) if project_id else self.visible_maps()
        return Response(
            [{"id": m.id, "name": m.name, "project_id": m.project_id} for m in maps], status=status.HTTP_200_OK
        )

    def visible_maps(self):
        """The workspace's own maps and those of the user's projects that have mindmaps switched on."""
        maps = MindMap.objects.filter(workspace_id=self.workspace.pk)
        if project_mindmap_rejection(self.workspace) is not None:
            return maps.filter(project__isnull=True)
        mine = ProjectMember.objects.filter(
            workspace_id=self.workspace.pk, member=self.request.user, is_active=True
        ).values("project_id")
        return maps.filter(
            Q(project__isnull=True)
            | Q(
                project_id__in=mine,
                project__mindmap_view=True,
                project__archived_at__isnull=True,
                project__deleted_at__isnull=True,
            )
        )

    def post(self, request, slug, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        mindmap = MindMap.objects.create(
            name=_name_from(request), project_id=project_id, workspace_id=self.workspace.pk
        )
        return Response(self.serialize(mindmap), status=status.HTTP_201_CREATED)


class MindMapDetailEndpoint(MindMapBaseEndpoint):
    def get(self, request, slug, mindmap_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        return Response(self.serialize(self.get_mindmap(mindmap_id)), status=status.HTTP_200_OK)

    def patch(self, request, slug, mindmap_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        mindmap = self.get_mindmap(mindmap_id)
        mindmap.name = _name_from(request)
        mindmap.save(update_fields=["name", "updated_at"])
        return Response(self.serialize(mindmap), status=status.HTTP_200_OK)

    def delete(self, request, slug, mindmap_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        self.get_mindmap(mindmap_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MindMapMoveEndpoint(MindMapBaseEndpoint):
    """Gives a map to a project the user can write to, or to the workspace."""

    def post(self, request, slug, mindmap_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        if "project_id" not in request.data:
            raise MindMapRuleError("Choose a project or the workspace.")
        target_id = request.data["project_id"]
        if target_id is None:
            if (blocked := workspace_mindmap_rejection(self.workspace)) is not None:
                return Response(blocked, status=status.HTTP_403_FORBIDDEN)
            if not WorkspaceMindMapPermission().has_permission(request, self):
                return Response({"error": "You cannot write to the workspace."}, status=status.HTTP_403_FORBIDDEN)
        else:
            if (blocked := project_mindmap_rejection(self.workspace)) is not None:
                return Response(blocked, status=status.HTTP_403_FORBIDDEN)
            target_id = self.writable_project(target_id).pk
        with transaction.atomic():
            mindmap = self.get_mindmap(mindmap_id, lock=True)
            move_mindmap(mindmap, target_id)
        return Response(self.serialize_moved(mindmap), status=status.HTTP_200_OK)

    def writable_project(self, project_id):
        try:
            member = ProjectMember.objects.filter(
                project_id=uuid.UUID(str(project_id)),
                workspace_id=self.workspace.pk,
                member=self.request.user,
                role__in=[20, 15],
                is_active=True,
                project__mindmap_view=True,
                project__archived_at__isnull=True,
                project__deleted_at__isnull=True,
            ).select_related("project")
            found = member.first()
        except ValueError:
            found = None
        if found is None:
            raise MindMapRuleError("This project is not available.")
        return found.project

    def serialize_moved(self, mindmap):
        # a map that left a restricted project has no work items, so nothing needs hiding
        return serialize_mindmap(mindmap)


class MindMapNodeListEndpoint(MindMapBaseEndpoint):
    def post(self, request, slug, mindmap_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        # Lock the map row so two concurrent creates cannot both see "no root" and add two roots.
        with transaction.atomic():
            mindmap = self.get_mindmap(mindmap_id, lock=True)
            text = request.data.get("text", "")
            if not isinstance(text, str):
                raise MindMapRuleError("The text must be a string.")
            node = create_node(
                mindmap,
                parent_id=request.data.get("parent_id"),
                text=text,
                module_id=request.data.get("module_id"),
                is_task=request.data.get("is_task", False),
            )
        return Response(self.node_payload(mindmap, node.id), status=status.HTTP_201_CREATED)


class MindMapNodeDetailEndpoint(MindMapBaseEndpoint):
    def patch(self, request, slug, mindmap_id, node_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        data = request.data
        text = data.get("text")
        if text is not None and not isinstance(text, str):
            raise MindMapRuleError("The text must be a string.")
        # Lock the map, then read the node and run every tree rule against the locked state, so two
        # concurrent moves cannot both pass the cycle check and a parent cannot be deleted under a move.
        with transaction.atomic():
            mindmap = self.get_mindmap(mindmap_id, lock=True)
            node = self.get_node(mindmap, node_id)
            update_node(
                node,
                text=text,
                parent_id=data["parent_id"] if "parent_id" in data else UNSET,
                position=data.get("position"),
                module_id=data["module_id"] if "module_id" in data else UNSET,
                color=data.get("color"),
                is_task=data.get("is_task"),
                issue_id=data["issue_id"] if "issue_id" in data else UNSET,
            )
            if "assignee_ids" in data:
                assignee_ids = clean_assignee_ids(mindmap, data["assignee_ids"])
                # a linked node assigns the work item itself
                if node.issue_id:
                    set_issue_assignees(node, assignee_ids, request.user, base_host(request=request, is_app=True))
                else:
                    node.assignee_ids = assignee_ids
                    node.save(update_fields=["assignee_ids", "updated_at"])
        return Response(self.node_payload(mindmap, node.id), status=status.HTTP_200_OK)

    def delete(self, request, slug, mindmap_id, node_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        with transaction.atomic():
            mindmap = self.get_mindmap(mindmap_id, lock=True)
            delete_node(self.get_node(mindmap, node_id))
        return Response(status=status.HTTP_204_NO_CONTENT)


class MindMapLinkListEndpoint(MindMapBaseEndpoint):
    def post(self, request, slug, mindmap_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        label = request.data.get("label", "")
        if not isinstance(label, str):
            raise MindMapRuleError("The label must be a string.")
        # Lock the map so two opposite-direction POSTs cannot both pass the undirected duplicate check.
        with transaction.atomic():
            mindmap = self.get_mindmap(mindmap_id, lock=True)
            link = create_link(
                mindmap,
                source_id=request.data.get("source_id"),
                target_id=request.data.get("target_id"),
                label=label[:255],
            )
        return Response(_serialize_link(link), status=status.HTTP_201_CREATED)


class MindMapLinkDetailEndpoint(MindMapBaseEndpoint):
    def get_link(self, mindmap_id, link_id):
        mindmap = self.get_mindmap(mindmap_id)
        link = MindMapLink.objects.filter(pk=link_id, mindmap=mindmap).first()
        if link is None:
            raise Http404
        return link

    def patch(self, request, slug, mindmap_id, link_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        link = self.get_link(mindmap_id, link_id)
        label = request.data.get("label")
        if not isinstance(label, str):
            raise MindMapRuleError("The label must be a string.")
        link.label = label[:255]
        link.save(update_fields=["label", "updated_at"])
        return Response(_serialize_link(link), status=status.HTTP_200_OK)

    def delete(self, request, slug, mindmap_id, link_id, project_id=None):
        if (blocked := self.rejection()) is not None:
            return blocked
        self.get_link(mindmap_id, link_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MindMapFillFromModulesEndpoint(MindMapBaseEndpoint):
    def post(self, request, slug, project_id, mindmap_id):
        if (blocked := self.rejection()) is not None:
            return blocked
        with transaction.atomic():
            mindmap = self.get_mindmap(mindmap_id, lock=True)
            added = fill_from_modules(mindmap)
        return Response({"added": added, "mindmap": self.serialize(mindmap)}, status=status.HTTP_200_OK)


class MindMapCreateTasksEndpoint(MindMapBaseEndpoint):
    """Turns the map's task nodes that have no work item yet into work items."""

    def get(self, request, slug, project_id, mindmap_id):
        if (blocked := self.rejection()) is not None:
            return blocked
        mindmap = self.get_mindmap(mindmap_id)
        cycle = active_cycle(self.project)
        return Response(
            {
                "pending": len(pending_task_nodes(mindmap)),
                "active_cycle": {"id": cycle.id, "name": cycle.name} if cycle else None,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request, slug, project_id, mindmap_id):
        if (blocked := self.rejection()) is not None:
            return blocked
        add_to_cycle = request.data.get("add_to_active_cycle", False)
        if not isinstance(add_to_cycle, bool):
            raise MindMapRuleError("The sprint choice must be true or false.")
        with transaction.atomic():
            mindmap = self.get_mindmap(mindmap_id, lock=True)
            created, skipped = create_tasks(
                mindmap,
                self.project,
                request.user,
                cycle=active_cycle(self.project) if add_to_cycle else None,
                origin=base_host(request=request, is_app=True),
            )
        return Response(
            {"created": created, "skipped": skipped, "mindmap": self.serialize(mindmap)}, status=status.HTTP_200_OK
        )


class CycleMindMapsEndpoint(MindMapBaseEndpoint):
    """The maps whose task nodes point at work items of one sprint."""

    def get(self, request, slug, project_id, cycle_id):
        if (blocked := self.rejection()) is not None:
            return blocked
        if not Cycle.objects.filter(pk=cycle_id, project_id=self.project.pk, workspace__slug=slug).exists():
            raise Http404
        issue_ids = CycleIssue.objects.filter(cycle_id=cycle_id, issue__deleted_at__isnull=True).values("issue_id")
        maps = (
            MindMap.objects.filter(project_id=self.project.pk, workspace__slug=slug)
            .annotate(
                task_count=Count(
                    "nodes", filter=Q(nodes__deleted_at__isnull=True, nodes__issue_id__in=issue_ids), distinct=True
                )
            )
            .filter(task_count__gt=0)
            .order_by("-created_at")
        )
        return Response(
            [{"id": m.id, "name": m.name, "task_count": m.task_count} for m in maps], status=status.HTTP_200_OK
        )
