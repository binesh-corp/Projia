# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The instance favicon is a registered capability that every new plan is granted."""

from uuid import uuid4

import pytest

from plane.billing.models import FeatureFlag, Plan, PlanFeatureFlag

pytestmark = pytest.mark.django_db

CODE = "instance_favicon"


def test_new_plan_is_granted_the_flag_enabled():
    # the registration migration does not run against the test database, so the row is created here
    flag = FeatureFlag.objects.create(code=CODE, name="instance favicon", limit_type="boolean", is_active=True)
    plan = Plan.objects.create(code=f"fav-{uuid4().hex[:6]}", name="Plan")
    grant = PlanFeatureFlag.objects.get(plan=plan, feature_flag=flag)
    assert grant.is_enabled is True
