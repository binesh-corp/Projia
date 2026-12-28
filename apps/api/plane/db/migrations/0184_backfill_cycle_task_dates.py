# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Give the work items already in a dated cycle that cycle's dates, and note it in their activity.

Only items with neither date are touched, so nothing typed by hand is overwritten.
"""

# Third party imports
import pytz

# Django imports
from django.db import migrations
from django.utils import timezone


def backfill(apps, schema_editor):
    CycleIssue = apps.get_model("db", "CycleIssue")
    Issue = apps.get_model("db", "Issue")
    IssueActivity = apps.get_model("db", "IssueActivity")
    links = CycleIssue._base_manager.filter(
        deleted_at__isnull=True,
        cycle__deleted_at__isnull=True,
        cycle__start_date__isnull=False,
        cycle__end_date__isnull=False,
        issue__deleted_at__isnull=True,
        issue__start_date__isnull=True,
        issue__target_date__isnull=True,
    ).select_related("cycle", "project")
    epoch = int(timezone.now().timestamp())
    activities = []

    for link in links.iterator(chunk_size=500):
        zone = pytz.timezone(link.project.timezone or "UTC")
        start = link.cycle.start_date.astimezone(zone).date()
        target = link.cycle.end_date.astimezone(zone).date()
        Issue._base_manager.filter(pk=link.issue_id).update(start_date=start, target_date=target)
        rows = (
            ("cycle_dates", f"{start.isoformat()} → {target.isoformat()}", link.cycle.name, link.cycle_id),
            ("start_date", start.isoformat(), "updated the start date to ", None),
            ("target_date", target.isoformat(), "updated the target date to", None),
        )
        for field, value, comment, identifier in rows:
            activities.append(
                IssueActivity(
                    issue_id=link.issue_id,
                    project_id=link.project_id,
                    workspace_id=link.workspace_id,
                    actor_id=link.created_by_id,
                    verb="updated",
                    field=field,
                    old_value="",
                    new_value=value,
                    comment=comment,
                    new_identifier=identifier,
                    epoch=epoch,
                )
            )

    IssueActivity._base_manager.bulk_create(activities, batch_size=500)


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0183_module_delivered_status"),
        ("billing", "0070_register_cycle_task_dates_flag"),
    ]

    operations = [migrations.RunPython(backfill, migrations.RunPython.noop)]
