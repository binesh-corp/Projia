# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Thinking levels, cached tokens and what calls cost."""

# Python imports
from decimal import Decimal

# Third party imports
import pytest
from django.utils import timezone

# Module imports
from plane.ai import client, quota
from plane.db.models import AIModel, AIProvider, AIUsage
from plane.license.models import Instance, InstanceAdmin


@pytest.fixture
def model(db):
    provider = AIProvider.objects.create(name="p", base_url="https://example.com")
    return AIModel.objects.create(
        provider=provider,
        model_id="m",
        supports_thinking=True,
        price_input=1000,
        price_cached_input=100,
        price_output=2000,
    )


@pytest.mark.django_db
def test_thinking_fields(model):
    assert client._thinking_fields(model, "off") == {"thinking": {"type": "disabled"}}
    assert client._thinking_fields(model, "max")["reasoning_effort"] == "max"
    assert client._thinking_fields(model, None) == {}
    model.supports_thinking = False
    assert client._thinking_fields(model, "high") == {}


@pytest.mark.django_db
def test_cost_counts_cached_input_at_its_price(model):
    assert quota.cost_of(model, 1_000_000, 1_000_000, 500_000) == Decimal("2550.0000")
    model.price_input = None
    assert quota.cost_of(model, 10, 10) is None


@pytest.mark.django_db
def test_cached_tokens_reach_the_quota(workspace, create_user, model):
    config = quota.quota_settings()
    config.cached_percent = 10
    config.save()
    quota.forget_counters()
    held = quota.reserve(workspace, create_user, 5000, model)
    client._account(
        held,
        {"usage": {"prompt_tokens": 1000, "completion_tokens": 100, "prompt_tokens_details": {"cached_tokens": 800}}},
        model,
    )
    row = AIUsage.objects.get()
    assert (row.tokens, row.input_tokens, row.cached_tokens) == (380, 1000, 800)
    assert row.cost_toman == Decimal("0.4800")
    for scope in (quota.usage(workspace), quota.usage(workspace, create_user), quota.usage(None, instance=True)):
        assert scope["daily"]["used"] == 380 and scope["daily"]["cached"] == 800


@pytest.mark.django_db
def test_only_the_instance_admin_sees_money(session_client, workspace, create_user, model):
    AIUsage.objects.create(
        workspace=workspace,
        model=model,
        state="settled",
        tokens=10,
        input_tokens=10,
        cost_toman=Decimal("7"),
        created_at=timezone.now(),
    )
    url = "/api/instances/ai-finance/"
    assert session_client.get(url).status_code == 403
    instance = Instance.objects.first() or Instance.objects.create(
        instance_name="i", instance_id="i", current_version="1", last_checked_at=timezone.now()
    )
    InstanceAdmin.objects.create(instance=instance, user=create_user, role=20)
    body = session_client.get(url).data
    assert body["total"]["cost"] == 7 and body["profit"] == -7
    assert body["workspaces"][0]["name"] == workspace.name
