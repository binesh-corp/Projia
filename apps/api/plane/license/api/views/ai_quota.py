# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The instance admin's side of the token quota: capacity, defaults, one workspace's own
figure, and what is being used."""

# Python imports
import logging
import zoneinfo
from datetime import timedelta

# Django imports
from django.db.models import Count, Q, Sum
from django.utils import timezone

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.ai import quota, sales
from plane.billing.models import LedgerEntry, LedgerSource, Plan
from plane.db.models import (
    AIPackPurchase,
    AITokenPack,
    AIUsage,
    AIWorkspaceQuota,
    CongestionPolicy,
    PackConsume,
    PackStart,
    PackWindows,
    SalesPolicy,
    Workspace,
)

from .base import BaseAPIView

logger = logging.getLogger("plane.api")

SHOWN = 100

NUMBERS = {
    "cached_percent": (0, 100),
    "usage_days": (1, 90),
    "usage_percent": (1, 100),
    "alert_percent": (1, 100),
    "workspace_concurrency": (0, 100),
}
CHOICES = {
    "plan_policy": SalesPolicy.values,
    "pack_policy": SalesPolicy.values,
    "congestion_policy": CongestionPolicy.values,
}


PERIODS = (1, 7, 30, 90, 365)
PLAN_SOURCES = (LedgerSource.PLAN_PURCHASE, LedgerSource.UPGRADE)


def _finance(days: int) -> dict:
    """What the models cost over the last ``days``, against what was sold. Toman."""
    since = timezone.now() - timedelta(days=days)
    settled = AIUsage.objects.filter(created_at__gte=since, state=AIUsage.State.SETTLED)
    figures = {
        "calls": Count("id"),
        "input_tokens": Sum("input_tokens", default=0),
        "cached_tokens": Sum("cached_tokens", default=0),
        "output_tokens": Sum("output_tokens", default=0),
        "cost": Sum("cost_toman", default=0),
        # calls of a model that had no price yet: the cost is short of the truth by these
        "unpriced": Count("id", filter=Q(cost_toman__isnull=True)),
    }

    def row(values) -> dict:
        return {**{key: values[key] for key in figures}, "cost": round(values["cost"])}

    by_workspace = settled.values("workspace_id", "workspace__name").annotate(**figures).order_by("-cost")[:SHOWN]
    by_model = settled.values("model__model_id").annotate(**figures).order_by("-cost")
    money = LedgerEntry.objects.filter(created_at__gte=since).aggregate(
        plans=Sum("amount_toman", filter=Q(source__in=PLAN_SOURCES), default=0),
        packs=Sum("amount_toman", filter=Q(source=LedgerSource.AI_TOKEN_PACK), default=0),
    )
    total = row(settled.aggregate(**figures))
    return {
        "days": days,
        "total": total,
        "workspaces": [{"name": r["workspace__name"], **row(r)} for r in by_workspace],
        "models": [{"name": r["model__model_id"] or "?", **row(r)} for r in by_model],
        "revenue_plans": money["plans"],
        "revenue_packs": money["packs"],
        "profit": money["plans"] + money["packs"] - total["cost"],
    }


class AIFinanceEndpoint(BaseAPIView):
    """For the instance admin only: prices and costs are shown nowhere else."""

    def get(self, request):
        try:
            days = int(request.query_params.get("days", 30))
        except ValueError:
            days = 0
        if days not in PERIODS:
            return _refused("days must be 1, 7, 30, 90 or 365")
        return Response(_finance(days))


def _refused(message: str) -> Response:
    return Response({"error": message}, status=status.HTTP_400_BAD_REQUEST)


def _settings(config) -> dict:
    return {
        **{f"capacity_{w}": getattr(config, f"capacity_{w}") for w in quota.WINDOWS},
        **{f"default_{w}": getattr(config, f"default_{w}") for w in quota.WINDOWS},
        "timezone": config.timezone,
        "cached_percent": config.cached_percent,
        "week_start": config.week_start,
        "plan_policy": config.plan_policy,
        "pack_policy": config.pack_policy,
        "congestion_policy": config.congestion_policy,
        "sales_factor": float(config.sales_factor),
        **{field: getattr(config, field) for field in NUMBERS},
    }


class AIQuotaEndpoint(BaseAPIView):
    def get(self, request):
        config = quota.quota_settings()
        spent = quota.spent_by("workspace_id", config=config)
        own = {row.workspace_id: row for row in AIWorkspaceQuota.objects.all()}

        search = request.query_params.get("q", "").strip()
        if search:
            found = Workspace.objects.filter(Q(name__icontains=search) | Q(slug__icontains=search))[:SHOWN]
        else:
            # the busiest first, then those given their own figure
            busiest = sorted(spent, key=lambda key: spent[key]["weekly"], reverse=True)
            found = Workspace.objects.filter(pk__in=(busiest + [key for key in own if key not in spent])[:SHOWN])
        none = dict.fromkeys(quota.WINDOWS, 0)
        workspaces = sorted(
            (
                {
                    "id": str(workspace.pk),
                    "name": workspace.name,
                    "slug": workspace.slug,
                    "own": quota.as_tokens(own.get(workspace.pk)),
                    "limits": quota.workspace_limits(workspace, config),
                    "used": spent.get(workspace.pk, none),
                }
                for workspace in found
            ),
            key=lambda row: row["used"]["weekly"],
            reverse=True,
        )

        by_model = quota.spent_by("model__model_id", config=config)
        return Response(
            {
                "settings": _settings(config),
                "sold": sales.sold(config),
                "peak": sales.peak(config),
                "alerts": sales.alerts(config),
                "usage": quota.usage(None, instance=True),
                "models": [{"model_id": key or "?", "used": used} for key, used in by_model.items()],
                "unsettled": AIUsage.objects.filter(state=AIUsage.State.RESERVED).aggregate(count=Count("id"))["count"],
                "workspaces": workspaces,
            }
        )

    def patch(self, request):
        config = quota.quota_settings()
        for field in [f"capacity_{w}" for w in quota.WINDOWS] + [f"default_{w}" for w in quota.WINDOWS]:
            if field not in request.data:
                continue
            value = request.data[field]
            if value is None and field.startswith("capacity_"):
                setattr(config, field, None)
            elif type(value) is int and 0 <= value <= quota.MAX_TOKENS:
                setattr(config, field, value)
            else:
                return _refused(f"{field} must be a whole number")
        if "timezone" in request.data:
            if request.data["timezone"] not in zoneinfo.available_timezones():
                return _refused("Unknown time zone")
            config.timezone = request.data["timezone"]
        if "week_start" in request.data:
            day = request.data["week_start"]
            if type(day) is not int or not 0 <= day <= 6:
                return _refused("week_start must be from 0 (Monday) to 6")
            config.week_start = day
        for field, allowed in CHOICES.items():
            if field in request.data:
                if request.data[field] not in allowed:
                    return _refused(f"Unknown {field}")
                setattr(config, field, request.data[field])
        for field, (low, high) in NUMBERS.items():
            if field in request.data:
                value = request.data[field]
                if type(value) is not int or not low <= value <= high:
                    return _refused(f"{field} must be a number from {low} to {high}")
                setattr(config, field, value)
        if "sales_factor" in request.data:
            factor = request.data["sales_factor"]
            if type(factor) not in (int, float) or not 1 <= factor <= 100:
                return _refused("sales_factor must be from 1 to 100")
            config.sales_factor = round(factor, 2)
        config.save()
        # who changed how the platform is sold, and to what
        logger.info("ai quota settings changed by %s: %s", request.user.id, dict(request.data))
        quota.forget_counters()
        return Response(_settings(config))


class AIWorkspaceQuotaEndpoint(BaseAPIView):
    def put(self, request, pk):
        workspace = Workspace.objects.filter(pk=pk).first()
        if workspace is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        try:
            values = quota.token_fields(request.data)
        except ValueError as error:
            return _refused(str(error))
        if all(value is None for value in values.values()):
            AIWorkspaceQuota.objects.filter(workspace=workspace).delete()
        else:
            AIWorkspaceQuota.objects.update_or_create(workspace=workspace, defaults=values)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _pack(pack, sold=0) -> dict:
    return {
        "id": str(pack.pk),
        "name": pack.name,
        "tokens": pack.tokens,
        "price_toman": pack.price_toman,
        "plans": [plan.code for plan in pack.plans.all()],
        "monthly_limit": pack.monthly_limit,
        "sort_order": pack.sort_order,
        "is_active": pack.is_active,
        "consume": pack.consume,
        "starts": pack.starts,
        "valid_days": pack.valid_days,
        "windows": pack.windows,
        "member_cap_applies": pack.member_cap_applies,
        "sold_count": sold,
    }


def _apply_pack(pack: AITokenPack, data):
    """Sets the fields given; returns the plans to set, or None to leave them."""
    name = str(data.get("name", pack.name)).strip()
    if not name or len(name) > 80:
        raise ValueError("A name of up to 80 characters is required")
    pack.name = name
    for field, low, high in (("tokens", 1, quota.MAX_TOKENS), ("price_toman", 0, quota.MAX_TOKENS)):
        value = data.get(field, getattr(pack, field))
        if type(value) is not int or not low <= value <= high:
            raise ValueError(f"{field} must be a whole number")
        setattr(pack, field, value)
    for field, low, high in (("monthly_limit", 1, 1000), ("valid_days", 1, 3650)):
        value = data.get(field, getattr(pack, field))
        if value is not None and (type(value) is not int or not low <= value <= high):
            raise ValueError(f"{field} must be a number from {low} to {high}, or null")
        setattr(pack, field, value)
    order = data.get("sort_order", pack.sort_order)
    if type(order) is not int or abs(order) > 10000:
        raise ValueError("sort_order must be a number")
    pack.sort_order = order
    for field, choices in (("consume", PackConsume), ("starts", PackStart), ("windows", PackWindows)):
        value = data.get(field, getattr(pack, field))
        if value not in choices.values:
            raise ValueError(f"Unknown {field}")
        setattr(pack, field, value)
    for field in ("is_active", "member_cap_applies"):
        value = data.get(field, getattr(pack, field))
        if not isinstance(value, bool):
            raise ValueError(f"{field} must be true or false")
        setattr(pack, field, value)
    if "plans" not in data:
        return None
    codes = data["plans"]
    if not isinstance(codes, list):
        raise ValueError("plans must be a list of plan codes")
    plans = list(Plan.objects.filter(code__in=codes))
    if len(plans) != len(set(codes)):
        raise ValueError("Unknown plan")
    return plans


def _save_pack(pack, data, code):
    try:
        plans = _apply_pack(pack, data)
    except ValueError as error:
        return _refused(str(error))
    pack.save()
    if plans is not None:
        pack.plans.set(plans)
    return Response(_pack(pack), status=code)


class AITokenPackEndpoint(BaseAPIView):
    def get(self, request):
        counts = dict(
            AIPackPurchase.objects.values("pack_id").annotate(total=Count("id")).values_list("pack_id", "total")
        )
        return Response(
            {
                "packs": [
                    _pack(pack, counts.get(pack.pk, 0)) for pack in AITokenPack.objects.prefetch_related("plans")
                ],
                "plans": [{"code": plan.code, "name": plan.name} for plan in Plan.objects.filter(is_active=True)],
            }
        )

    def post(self, request):
        return _save_pack(AITokenPack(name="", tokens=0, price_toman=0), request.data, status.HTTP_201_CREATED)


class AITokenPackDetailEndpoint(BaseAPIView):
    def patch(self, request, pk):
        pack = AITokenPack.objects.filter(pk=pk).first()
        if pack is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return _save_pack(pack, request.data, status.HTTP_200_OK)

    def delete(self, request, pk):
        # what was bought keeps its own copy of the terms
        pack = AITokenPack.objects.filter(pk=pk).first()
        if pack is not None:
            pack.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
