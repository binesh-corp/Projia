# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A work item in a cycle takes the cycle's dates.

Every change is written to the work item's activity, with a snapshot of the cycle's dates at that moment.
"""

# Third party imports
import pytz

# Django imports
from django.utils import timezone

# Module imports
from plane.billing.services.entitlements import CYCLE_TASK_DATES_FLAG_CODE, feature_gate_rejection
from plane.db.models import CycleIssue, Issue, IssueActivity


def cycle_span(cycle, project_timezone):
    """The cycle's first and last day in the project's timezone, or None when it has no dates."""
    if cycle is None or cycle.start_date is None or cycle.end_date is None:
        return None
    zone = pytz.timezone(project_timezone or "UTC")
    return (cycle.start_date.astimezone(zone).date(), cycle.end_date.astimezone(zone).date())


def _text(span):
    return f"{span[0].isoformat()} → {span[1].isoformat()}" if span else ""


def memberships(project, **filters):
    """{issue_id: (cycle name, span)} for the cycle links as they are now. Read it before changing them."""
    links = CycleIssue.objects.filter(project_id=project.pk, **filters).select_related("cycle")
    return {str(link.issue_id): (link.cycle.name, cycle_span(link.cycle, project.timezone)) for link in links}


def sync_cycle_dates(project, issue_ids, *, actor_id, cycle=None, previous=None):
    """Give the work items the dates of `cycle`; with no `cycle` they have left the one in `previous`.

    A cycle without dates leaves the work item's dates as they are.
    """
    if not issue_ids or feature_gate_rejection(project.workspace, CYCLE_TASK_DATES_FLAG_CODE):
        return
    previous = previous or {}
    new_span = cycle_span(cycle, project.timezone)
    epoch = int(timezone.now().timestamp())
    activities = []

    def record(issue, field, old, new, comment):
        activities.append(
            IssueActivity(
                issue_id=issue.pk,
                project_id=project.pk,
                workspace_id=project.workspace_id,
                actor_id=actor_id,
                verb="updated",
                field=field,
                old_value=old,
                new_value=new,
                comment=comment,
                new_identifier=cycle.pk if cycle and field == "cycle_dates" else None,
                epoch=epoch,
            )
        )

    for issue in Issue.objects.filter(project_id=project.pk, pk__in=list(issue_ids)):
        old_name, old_span = previous.get(str(issue.pk), (None, None))
        if old_span or new_span:
            record(issue, "cycle_dates", _text(old_span), _text(new_span), cycle.name if cycle else old_name)

        if cycle and new_span:
            span = new_span
        elif cycle is None and old_span:
            span = (None, None)
        else:
            continue

        changed = []
        for field, value, comment in (
            ("start_date", span[0], "updated the start date to "),
            ("target_date", span[1], "updated the target date to"),
        ):
            current = getattr(issue, field)
            if current != value:
                old = current.isoformat() if current else ""
                record(issue, field, old, value.isoformat() if value else "", comment)
                setattr(issue, field, value)
                changed.append(field)
        if changed:
            issue.save(update_fields=[*changed, "updated_at"])

    IssueActivity.objects.bulk_create(activities)


def resync_cycle(cycle, old_span, *, actor_id):
    """After a cycle's dates were edited: move its work items with it."""
    project = cycle.project
    if cycle_span(cycle, project.timezone) == old_span:
        return
    issue_ids = [str(pk) for pk in CycleIssue.objects.filter(cycle_id=cycle.pk).values_list("issue_id", flat=True)]
    previous = {pk: (cycle.name, old_span) for pk in issue_ids}
    sync_cycle_dates(project, issue_ids, actor_id=actor_id, cycle=cycle, previous=previous)
