# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Turn the built-in grey of the not-started states purple. A colour someone picked stays."""

# Django imports
from django.db import migrations

# the colours a "not started" state was created with: the model default and the workspace seed
BUILT_IN = ["#60646C", "#3A3A3A"]
PURPLE = "#8b5cf6"


def recolour(apps, schema_editor):
    State = apps.get_model("db", "State")
    State._base_manager.filter(group="unstarted", color__in=BUILT_IN).update(color=PURPLE)


class Migration(migrations.Migration):
    dependencies = [("db", "0184_backfill_cycle_task_dates")]

    operations = [migrations.RunPython(recolour, migrations.RunPython.noop)]
