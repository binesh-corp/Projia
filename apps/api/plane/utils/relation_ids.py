# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Attach relation id lists with grouped queries instead of join ArrayAgg.

Join-based ArrayAgg annotations multiply rows across relations. With large
relation tables PostgreSQL builds very large intermediate results and the
planner falls back to slow subplans. These helpers keep the list query flat
and load the ids for the page of rows with one GROUP BY query per relation.
"""

# Django imports
from django.contrib.postgres.aggregates import ArrayAgg

# Module imports
from plane.db.models import (
    DraftIssueAssignee,
    DraftIssueLabel,
    DraftIssueModule,
    IssueAssignee,
    IssueLabel,
    ModuleIssue,
)


def _row_value(row, field):
    if isinstance(row, dict):
        return row.get(field)
    return getattr(row, field, None)


def _set_value(row, field, value):
    if isinstance(row, dict):
        row[field] = value
    else:
        setattr(row, field, value)


def _grouped(model, key_field, value_field, filter_kwargs):
    return dict(
        model.objects.filter(**filter_kwargs)
        .order_by()
        .values(key_field)
        .annotate(arr=ArrayAgg(value_field, distinct=True))
        .values_list(key_field, "arr")
    )


def _distinct_keys(rows, key_field):
    return list({key for row in rows if (key := _row_value(row, key_field))})


def attach_issue_ids(issues, key_field="id", labels=True, assignees=True, modules=True):
    """Set label_ids/assignee_ids/module_ids on issue rows (dict or model)."""
    rows = list(issues)
    issue_ids = _distinct_keys(rows, key_field)

    label_map = {}
    assignee_map = {}
    module_map = {}

    if issue_ids:
        if labels:
            label_map = _grouped(
                IssueLabel,
                "issue_id",
                "label_id",
                {"issue_id__in": issue_ids, "deleted_at__isnull": True},
            )
        if assignees:
            assignee_map = _grouped(
                IssueAssignee,
                "issue_id",
                "assignee_id",
                {
                    "issue_id__in": issue_ids,
                    "deleted_at__isnull": True,
                    "assignee__member_project__is_active": True,
                },
            )
        if modules:
            module_map = _grouped(
                ModuleIssue,
                "issue_id",
                "module_id",
                {
                    "issue_id__in": issue_ids,
                    "deleted_at__isnull": True,
                    "module__archived_at__isnull": True,
                },
            )

    for row in rows:
        key = _row_value(row, key_field)
        if labels:
            _set_value(row, "label_ids", label_map.get(key, []))
        if assignees:
            _set_value(row, "assignee_ids", assignee_map.get(key, []))
        if modules:
            _set_value(row, "module_ids", module_map.get(key, []))

    return rows


def attach_draft_issue_ids(drafts, key_field="id"):
    """Set label_ids/assignee_ids/module_ids on draft issue rows (dict or model)."""
    rows = list(drafts)
    draft_ids = _distinct_keys(rows, key_field)

    label_map = {}
    assignee_map = {}
    module_map = {}

    if draft_ids:
        label_map = _grouped(
            DraftIssueLabel,
            "draft_issue_id",
            "label_id",
            {"draft_issue_id__in": draft_ids, "deleted_at__isnull": True},
        )
        assignee_map = _grouped(
            DraftIssueAssignee,
            "draft_issue_id",
            "assignee_id",
            {
                "draft_issue_id__in": draft_ids,
                "deleted_at__isnull": True,
                "assignee__member_project__is_active": True,
            },
        )
        module_map = _grouped(
            DraftIssueModule,
            "draft_issue_id",
            "module_id",
            {
                "draft_issue_id__in": draft_ids,
                "deleted_at__isnull": True,
                "module__archived_at__isnull": True,
            },
        )

    for row in rows:
        key = _row_value(row, key_field)
        _set_value(row, "label_ids", label_map.get(key, []))
        _set_value(row, "assignee_ids", assignee_map.get(key, []))
        _set_value(row, "module_ids", module_map.get(key, []))

    return rows
