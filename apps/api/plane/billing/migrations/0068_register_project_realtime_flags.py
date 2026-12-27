"""Register the project realtime flags (spotlight, presence, presence mode); every plan is granted them."""

# Django imports
from django.db import migrations

FLAGS = {
    "project_spotlight": ("اسپات‌لایت پروژه", "مدیر پروژه نمای خود را برای همه‌ی اعضا پخش می‌کند."),
    "project_presence": ("وضعیت آنلاین اعضا", "نمایش وضعیت آنلاین اعضای پروژه در نوار بالا."),
    "project_presence_mode": ("نوع محاسبه‌ی آنلاین", "انتخاب نحوه‌ی محاسبه‌ی آنلاین بودن برای هر پلن."),
}


def register_flags(apps, schema_editor):
    FeatureFlag = apps.get_model("billing", "FeatureFlag")
    Plan = apps.get_model("billing", "Plan")
    PlanFeatureFlag = apps.get_model("billing", "PlanFeatureFlag")
    for code, (name, description) in FLAGS.items():
        flag, _ = FeatureFlag.objects.get_or_create(
            code=code,
            defaults={
                "name": name,
                "description": description,
                "category": "general",
                "limit_type": "boolean",
                "unit_label": "",
                "is_active": True,
                "is_public": True,
            },
        )
        for plan in Plan.objects.all():
            PlanFeatureFlag.objects.get_or_create(plan=plan, feature_flag=flag, defaults={"is_enabled": True})


def unregister_flags(apps, schema_editor):
    apps.get_model("billing", "FeatureFlag").objects.filter(code__in=FLAGS.keys()).delete()


class Migration(migrations.Migration):
    dependencies = [("billing", "0067_merge_20261227_1332")]

    operations = [migrations.RunPython(register_flags, unregister_flags)]
