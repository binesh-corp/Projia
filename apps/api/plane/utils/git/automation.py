# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Automation rules for git events.

A rule moves a work item to a state when a git event fires its trigger. The move
behaves like a manual update: the blocking rule is checked, the change is written
through ``Issue.save`` and the same activity and webhook tasks that
``IssueViewSet.partial_update`` queues are queued.
"""

# Python imports
import json

# Django imports
from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.utils import timezone

# Module imports
from plane.app.serializers import IssueDetailSerializer
from plane.bgtasks.issue_activities_task import issue_activity
from plane.bgtasks.webhook_task import model_activity
from plane.db.models import GitAuditLog, GitAutomationRule, Issue, State
from plane.utils.issue_blocking import blocked_from_group
from plane.utils.state_rollup import open_children_rejection_for_issue

TRIGGERS = (
    "pull_request.opened",
    "pull_request.reopened",
    "pull_request.merged",
    "pull_request.closed",
    "review.approved",
    "review.changes_requested",
    "pipeline.success",
    "pipeline.failed",
    "branch.created",
)

PR_KINDS = frozenset({"pull_request"})
REVIEW_KINDS = frozenset({"review"})
PIPELINE_KINDS = frozenset({"pipeline"})
BRANCH_KINDS = frozenset({"branch"})


def audit(event, action: str, target_type: str = "", target_id: str = "", metadata: dict = None):
    GitAuditLog.objects.create(
        workspace_id=event.workspace_id,
        connection_id=event.connection_id,
        action=action,
        target_type=target_type,
        target_id=str(target_id or ""),
        metadata=metadata or {},
    )


def classify(event_type: str, data: dict):
    """Map an event and its extracted data to ``(trigger, link kinds)``, or None when no trigger fires."""
    data = data or {}
    if event_type == "push":
        if data.get("created") and data.get("branch") and not data.get("deleted"):
            return "branch.created", BRANCH_KINDS
        return None
    if event_type == "pull_request.merged":
        return ("pull_request.merged", PR_KINDS) if data.get("state") == "merged" else None
    if event_type in ("pull_request.opened", "pull_request.reopened"):
        # A late or retried "opened" for a PR that is no longer open must not move the task.
        return (event_type, PR_KINDS) if data.get("state") == "open" else None
    if event_type == "pull_request.closed":
        return ("pull_request.closed", PR_KINDS) if data.get("state") == "closed" else None
    if event_type == "pull_request.review_submitted":
        if data.get("state") == "approved":
            return "review.approved", REVIEW_KINDS
        if data.get("state") == "changes_requested":
            return "review.changes_requested", REVIEW_KINDS
        return None
    if event_type == "pipeline.completed":
        status = data.get("status")
        if status == "failed":
            return "pipeline.failed", PIPELINE_KINDS
        # A passing check run is one job of many; only a finished pipeline counts as passed.
        if status == "success" and data.get("source") != "check_run":
            return "pipeline.success", PIPELINE_KINDS
    return None


def _conditions_match(rule: GitAutomationRule, link) -> bool:
    conditions = rule.conditions or {}
    if link.kind in ("pull_request", "review") and conditions.get("target_branch"):
        if link.target_branch != conditions["target_branch"]:
            return False
    if conditions.get("source_branch") and link.branch_name != conditions["source_branch"]:
        return False
    return True


def apply_rules(event, links, data: dict) -> None:
    """Run the enabled rules for this event's trigger on the work items it linked. Each change is audited."""
    if not links:
        return
    classified = classify(event.event_type or "", data)
    if classified is None:
        return
    trigger, kinds = classified
    seen = set()
    for link in links:
        if link.kind not in kinds:
            continue
        rules = GitAutomationRule.objects.filter(
            project_id=link.project_id,
            is_enabled=True,
            action_type="set_state",
            trigger=trigger,
        ).select_related("repository")
        for rule in rules:
            if rule.repository_id and rule.repository_id != link.repository_id:
                continue
            if not _conditions_match(rule, link):
                continue
            key = (rule.id, link.work_item_id)
            if key in seen:
                continue
            seen.add(key)
            state_id = (rule.action_config or {}).get("state_id")
            if not state_id:
                continue
            state = State.objects.filter(
                id=state_id, project_id=link.project_id, workspace_id=event.workspace_id
            ).first()
            if state is None:
                continue
            _move_work_item(event, rule, link, state)


def _move_work_item(event, rule: GitAutomationRule, link, state: State) -> None:
    # issue_objects leaves out archived, draft and triage work items, as the manual move does.
    work_item = (
        Issue.issue_objects.select_related("project", "workspace")
        .filter(id=link.work_item_id, deleted_at__isnull=True)
        .first()
    )
    if work_item is None or work_item.state_id == state.id:
        return

    reason = None
    if str(work_item.id) in blocked_from_group([work_item.id], state.group, work_item.workspace):
        reason = "blocked"
    elif open_children_rejection_for_issue(work_item, state) is not None:
        reason = "open_children"
    if reason:
        audit(
            event,
            "automation.blocked",
            target_type="work_item",
            target_id=work_item.id,
            metadata={"rule_id": str(rule.id), "to_state_id": str(state.id), "reason": reason},
        )
        return

    actor_id = rule.created_by_id or work_item.project.created_by_id
    if actor_id is None:
        # The activity log needs an actor; without one the move is held and recorded instead.
        audit(
            event,
            "automation.skipped",
            target_type="work_item",
            target_id=work_item.id,
            metadata={"rule_id": str(rule.id), "reason": "no_actor"},
        )
        return

    old_state_id = work_item.state_id
    current_instance = json.dumps(IssueDetailSerializer(work_item).data, cls=DjangoJSONEncoder)
    requested_data = {"state_id": str(state.id)}

    with transaction.atomic():
        # Only the fields this move owns are written. A full save would reset created_by,
        # because no request user is set in Celery. Issue.save keeps completed_at in step.
        work_item.state = state
        work_item.updated_by_id = actor_id
        work_item.save(
            update_fields=["state", "completed_at", "updated_at", "updated_by"],
            disable_auto_set_user=True,
        )
        audit(
            event,
            "automation.set_state",
            target_type="work_item",
            target_id=work_item.id,
            metadata={
                "rule_id": str(rule.id),
                "from_state_id": str(old_state_id) if old_state_id else None,
                "to_state_id": str(state.id),
            },
        )

    issue_activity.delay(
        type="issue.activity.updated",
        requested_data=json.dumps(requested_data, cls=DjangoJSONEncoder),
        actor_id=str(actor_id),
        issue_id=str(work_item.id),
        project_id=str(work_item.project_id),
        current_instance=current_instance,
        epoch=int(timezone.now().timestamp()),
        notification=True,
    )
    model_activity.delay(
        model_name="issue",
        model_id=str(work_item.id),
        requested_data=requested_data,
        current_instance=current_instance,
        actor_id=str(actor_id),
        slug=work_item.workspace.slug,
    )
