# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The project realtime flags are registered and every new plan is granted them enabled."""

from uuid import uuid4

import pytest

from plane.billing.models import FeatureFlag, Plan, PlanFeatureFlag

pytestmark = pytest.mark.django_db

CODES = ("project_spotlight", "project_presence", "project_presence_mode")


@pytest.mark.parametrize("code", CODES)
def test_new_plan_is_granted_the_flag_enabled(code):
    # the registration migration does not run against the test database, so the flag is created here
    flag = FeatureFlag.objects.create(code=code, name=code, limit_type="boolean", is_active=True)
    plan = Plan.objects.create(code=f"rt-{uuid4().hex[:6]}", name="Plan")
    grant = PlanFeatureFlag.objects.get(plan=plan, feature_flag=flag)
    assert grant.is_enabled is True


def test_a_plan_can_switch_the_flag_off():
    flag = FeatureFlag.objects.create(code="project_spotlight", name="spotlight", limit_type="boolean", is_active=True)
    plan = Plan.objects.create(code=f"rt-{uuid4().hex[:6]}", name="Plan")
    PlanFeatureFlag.objects.filter(plan=plan, feature_flag=flag).update(is_enabled=False)
    grant = PlanFeatureFlag.objects.get(plan=plan, feature_flag=flag)
    assert grant.is_enabled is False
