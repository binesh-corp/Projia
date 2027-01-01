# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Work items made from, and assigned through, mind map task nodes. Both go through the same serializer and
activity tasks as the work item API, so validation, history and notifications match."""

# Python imports
import json

# Django imports
from django.core import serializers
from django.db import transaction
from django.utils import timezone
from django.utils.html import escape

# Module imports
from plane.app.serializers import IssueCreateSerializer
from plane.bgtasks.issue_activities_task import issue_activity
from plane.bgtasks.webhook_task import model_activity
from plane.db.models import Cycle, CycleIssue, Issue, IssueAssignee, MindMapNode
from plane.utils.cycle_dates import sync_cycle_dates
from plane.utils.mindmap import MindMapRuleError

NAME_LENGTH = 255


def active_cycle(project):
    """The sprint running now, when the project uses sprints."""
    if not project.cycle_view:
        return None
    now = timezone.now()
    return (
        Cycle.objects.filter(project_id=project.pk, start_date__lte=now, end_date__gte=now, archived_at__isnull=True)
        .order_by("start_date")
        .first()
    )


def pending_task_nodes(mindmap) -> list:
    """Task nodes without a live work item."""
    nodes = list(MindMapNode.objects.filter(mindmap=mindmap, is_task=True).order_by("position", "created_at"))
    live = set(Issue.objects.filter(id__in=[n.issue_id for n in nodes if n.issue_id]).values_list("id", flat=True))
    return [node for node in nodes if node.issue_id not in live]


def _issue_data(text, assignee_ids):
    """The first line is the title; a longer text is kept whole in the description."""
    lines = text.strip().splitlines()
    name = lines[0].strip()[:NAME_LENGTH]
    data = {"name": name, "assignee_ids": [str(value) for value in assignee_ids]}
    if text.strip() != name:
        data["description_html"] = "".join(f"<p>{escape(line)}</p>" for line in lines)
    return data


def create_tasks(mindmap, project, actor, *, cycle, origin) -> tuple[int, int]:
    """Create and link a work item for every pending task node. Returns (created, skipped for having no text)."""
    created = []
    skipped = 0
    for node in pending_task_nodes(mindmap):
        if not node.text.strip():
            skipped += 1
            continue
        data = _issue_data(node.text, node.assignee_ids)
        serializer = IssueCreateSerializer(
            data=data,
            context={
                "project_id": project.pk,
                "workspace_id": project.workspace_id,
                "default_assignee_id": project.default_assignee_id,
            },
        )
        if not serializer.is_valid():
            raise MindMapRuleError("A work item could not be created from a task node.")
        issue = serializer.save()
        node.issue_id = issue.id
        node.save(update_fields=["issue", "updated_at"])
        created.append((issue, data))

    records = []
    if cycle and created:
        records = CycleIssue.objects.bulk_create(
            [
                CycleIssue(
                    project_id=project.pk,
                    workspace_id=project.workspace_id,
                    cycle_id=cycle.pk,
                    issue_id=issue.pk,
                    created_by_id=actor.id,
                    updated_by_id=actor.id,
                )
                for issue, _ in created
            ]
        )

    if records:
        sync_cycle_dates(project, [str(issue.pk) for issue, _ in created], actor_id=actor.id, cycle=cycle)

    def record_activity():
        epoch = int(timezone.now().timestamp())
        for issue, data in created:
            issue_activity.delay(
                type="issue.activity.created",
                requested_data=json.dumps(data),
                actor_id=str(actor.id),
                issue_id=str(issue.pk),
                project_id=str(project.pk),
                current_instance=None,
                epoch=epoch,
                notification=True,
                origin=origin,
            )
            model_activity.delay(
                model_name="issue",
                model_id=str(issue.pk),
                requested_data=data,
                current_instance=None,
                actor_id=actor.id,
                slug=project.workspace.slug,
                origin=origin,
            )
        if records:
            issue_activity.delay(
                type="cycle.activity.created",
                requested_data=json.dumps({"cycles_list": [str(issue.pk) for issue, _ in created]}),
                actor_id=str(actor.id),
                issue_id=None,
                project_id=str(project.pk),
                current_instance=json.dumps(
                    {"updated_cycle_issues": [], "created_cycle_issues": serializers.serialize("json", records)}
                ),
                epoch=epoch,
                notification=True,
                origin=origin,
            )

    transaction.on_commit(record_activity)
    return len(created), skipped


def set_issue_assignees(node, assignee_ids, actor, origin) -> None:
    """Assign the node's work item, as editing it would."""
    issue = Issue.objects.filter(pk=node.issue_id, project_id=node.project_id).first()
    if issue is None:
        raise MindMapRuleError("This work item is not available in this project.")
    before = [str(v) for v in IssueAssignee.objects.filter(issue=issue).values_list("assignee_id", flat=True)]
    if set(before) == set(assignee_ids):
        return
    data = {"assignee_ids": assignee_ids}
    serializer = IssueCreateSerializer(issue, data=data, partial=True, context={"project_id": node.project_id})
    if not serializer.is_valid():
        raise MindMapRuleError("This work item could not be assigned.")
    serializer.save()
    transaction.on_commit(
        lambda: issue_activity.delay(
            type="issue.activity.updated",
            requested_data=json.dumps(data),
            actor_id=str(actor.id),
            issue_id=str(issue.pk),
            project_id=str(node.project_id),
            current_instance=json.dumps({"assignee_ids": before}),
            epoch=int(timezone.now().timestamp()),
            notification=True,
            origin=origin,
        )
    )
