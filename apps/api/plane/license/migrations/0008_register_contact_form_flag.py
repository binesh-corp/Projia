# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Register the flag of the contact form.

Visitors have no plan, so only the system default turns the form on and off. The
row starts inactive, which is what "on by default" is stored as, and every plan is
granted it, like the other flags. It is registered here, next to the table it
switches, and not in the billing app's own chain of migrations.
"""

# Django imports
from django.db import migrations

CODE = "contact_form"


def register_flag(apps, schema_editor):
    FeatureFlag = apps.get_model("billing", "FeatureFlag")
    Plan = apps.get_model("billing", "Plan")
    PlanFeatureFlag = apps.get_model("billing", "PlanFeatureFlag")
    flag, _ = FeatureFlag.objects.get_or_create(
        code=CODE,
        defaults={
            "name": "فرم تماس با ما",
            "description": "فرم تماس سایت معرفی. فقط پیش‌فرض سیستم آن را روشن و خاموش می‌کند.",
            "category": "general",
            "limit_type": "boolean",
            "unit_label": "",
            "is_active": False,
            "is_public": False,
        },
    )
    for plan in Plan.objects.all():
        PlanFeatureFlag.objects.get_or_create(plan=plan, feature_flag=flag, defaults={"is_enabled": True})


def unregister_flag(apps, schema_editor):
    apps.get_model("billing", "FeatureFlag").objects.filter(code=CODE).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("license", "0007_contactmessage"),
        ("billing", "0052_register_multi_month_billing_flag"),
    ]

    operations = [migrations.RunPython(register_flag, unregister_flag)]
