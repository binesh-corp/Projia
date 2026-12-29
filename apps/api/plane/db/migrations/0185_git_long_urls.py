# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Widen the git URL columns: branch and pipeline URLs easily pass 200 characters."""

from django.db import migrations, models

URL_FIELDS = (
    ("gitconnection", "base_url"),
    ("gitrepository", "url"),
    ("gitrepository", "clone_url"),
    ("gitbranch", "url"),
    ("gitcommit", "url"),
    ("gitpullrequest", "url"),
    ("gitreview", "url"),
    ("gitpipeline", "url"),
    ("gitworkitemlink", "url"),
)


class Migration(migrations.Migration):
    dependencies = [("db", "0184_remove_old_integrations")]

    operations = [
        *[
            migrations.AlterField(
                model_name=model_name,
                name=name,
                field=models.URLField(blank=True, default="", max_length=2000),
            )
            for model_name, name in URL_FIELDS
        ],
        migrations.AlterField(model_name="gitwebhook", name="url", field=models.URLField(max_length=2000)),
    ]
