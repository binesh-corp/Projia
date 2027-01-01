# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Drop redundant issue_assignees indexes.

issue_assignees is the largest hot table. The unique_together tuple is
superseded by the partial unique constraint on active rows, and the four
single-column FK indexes are not used by any query (lookups go by issue_id,
assignee_id or the unique constraints).
"""

from django.db import migrations

REDUNDANT_INDEXES = (
    "issue_assignee_project_id_61c18bf2",
    "issue_assignee_workspace_id_9aad55b7",
    "issue_assignee_created_by_id_f693d43b",
    "issue_assignee_updated_by_id_c54088aa",
)

REVERSE_INDEXES = (
    ("issue_assignee_project_id_61c18bf2", "project_id"),
    ("issue_assignee_workspace_id_9aad55b7", "workspace_id"),
    ("issue_assignee_created_by_id_f693d43b", "created_by_id"),
    ("issue_assignee_updated_by_id_c54088aa", "updated_by_id"),
)


class Migration(migrations.Migration):
    dependencies = [("db", "0185_git_long_urls")]

    operations = [
        migrations.AlterUniqueTogether(name="issueassignee", unique_together=set()),
        migrations.RunSQL(
            sql=[f'DROP INDEX IF EXISTS "{name}"' for name in REDUNDANT_INDEXES],
            reverse_sql=[
                f'CREATE INDEX IF NOT EXISTS "{name}" ON issue_assignees ({column})'
                for name, column in REVERSE_INDEXES
            ],
        ),
    ]
