"""Register the project_view_access_policy flag; every plan is granted it."""

# Django imports
from django.db import migrations

CODE = "project_view_access_policy"


def register_flag(apps, schema_editor):
    FeatureFlag = apps.get_model("billing", "FeatureFlag")
    Plan = apps.get_model("billing", "Plan")
    PlanFeatureFlag = apps.get_model("billing", "PlanFeatureFlag")
    flag, _ = FeatureFlag.objects.get_or_create(
        code=CODE,
        defaults={
            "name": "دسترسی ویوهای پروژه",
            "description": "مدیر پروژه دسترسی پیش‌فرض ویوها را تعیین می‌کند و می‌تواند ویوی مشترک برای همه بسازد.",
            "category": "general",
            "limit_type": "boolean",
            "unit_label": "",
            "is_active": True,
            "is_public": True,
        },
    )
    for plan in Plan.objects.all():
        PlanFeatureFlag.objects.get_or_create(plan=plan, feature_flag=flag, defaults={"is_enabled": True})


def unregister_flag(apps, schema_editor):
    apps.get_model("billing", "FeatureFlag").objects.filter(code=CODE).delete()


class Migration(migrations.Migration):
    dependencies = [("billing", "0065_register_instance_favicon_flag")]

    operations = [migrations.RunPython(register_flag, unregister_flag)]
