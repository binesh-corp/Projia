# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import pytest

from plane.billing.models import FeatureFlag, Plan, PlanFeatureFlag, Subscription, SubscriptionStatus
from plane.license.api.views.instance import FAVICON_FEATURE_CODE, instance_favicon_allowed


def _subscribe(workspace, *, enabled: bool) -> None:
    flag, _ = FeatureFlag.objects.get_or_create(
        code=FAVICON_FEATURE_CODE,
        defaults={"name": "instance favicon", "limit_type": "boolean", "is_active": True},
    )
    plan = Plan.objects.create(code="favicon-plan", name="Plan", is_active=True)
    Subscription.objects.create(user=workspace.owner, workspace=workspace, plan=plan, status=SubscriptionStatus.ACTIVE)
    # a new plan is already granted the default flags by the signal, so update that row
    PlanFeatureFlag.objects.update_or_create(plan=plan, feature_flag=flag, defaults={"is_enabled": enabled})


@pytest.mark.unit
@pytest.mark.django_db
class TestInstanceFaviconGate:
    def test_allowed_when_the_plan_grants_the_flag(self, workspace):
        _subscribe(workspace, enabled=True)
        assert instance_favicon_allowed() is True

    def test_refused_when_the_plan_switches_the_flag_off(self, workspace):
        _subscribe(workspace, enabled=False)
        assert instance_favicon_allowed() is False

    def test_allowed_while_no_workspace_exists(self):
        assert instance_favicon_allowed() is True
