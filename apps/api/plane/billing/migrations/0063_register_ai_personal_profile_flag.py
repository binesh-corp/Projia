"""Register the ai_personal_profile flag; every plan is granted it."""

# Django imports
from django.db import migrations

CODE = "ai_personal_profile"


def register_flag(apps, schema_editor):
    FeatureFlag = apps.get_model("billing", "FeatureFlag")
    Plan = apps.get_model("billing", "Plan")
    PlanFeatureFlag = apps.get_model("billing", "PlanFeatureFlag")
    flag, _ = FeatureFlag.objects.get_or_create(
        code=CODE,
        defaults={
            "name": "معرفی خود به هوش مصنوعی",
            "description": "کاربر خودش را معرفی می‌کند تا پاسخ‌ها متناسب با او باشد.",
            "category": "ai",
            "limit_type": "boolean",
            "unit_label": "",
            "is_active": False,
            "is_public": True,
        },
    )
    for plan in Plan.objects.all():
        PlanFeatureFlag.objects.get_or_create(plan=plan, feature_flag=flag, defaults={"is_enabled": True})


def unregister_flag(apps, schema_editor):
    apps.get_model("billing", "FeatureFlag").objects.filter(code=CODE).delete()


class Migration(migrations.Migration):
    dependencies = [("billing", "0062_register_ai_assistant_plan_flag")]

    operations = [migrations.RunPython(register_flag, unregister_flag)]
