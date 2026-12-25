/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import type { TAIFinanceRow } from "@plane/types";

import { BillingEmptyState, BillingSection } from "../billing/components/billing-layout";
import { useBillingFormat } from "../billing/use-billing-format";
import { getErrorMessage } from "../billing/utils";
import { LabeledSelect } from "./select";
import { aiQuotaService } from "./shared";

const PERIODS = ["1", "7", "30", "90", "365"];

/** What the models cost in toman, per workspace and per model, against what was sold. */
export function Finance() {
  const { t, formatNumber } = useBillingFormat();
  const [days, setDays] = useState("30");
  const { data, error } = useSWR(["AI_FINANCE", days], () => aiQuotaService.finance(Number(days)), {
    keepPreviousData: true,
  });
  const toman = (value: number) => `${formatNumber(value)} ${t("ai_finance.toman")}`;

  const rows = (title: string, list: (TAIFinanceRow & { name: string })[]) => (
    <div className="flex flex-col gap-1">
      <h4 className="text-body-sm-semibold text-primary">{title}</h4>
      {list.map((row) => (
        <p key={row.name} className="text-body-xs-regular text-secondary">
          <span dir="auto" className="text-body-xs-medium text-primary">
            {row.name}
          </span>
          {" · "}
          {toman(row.cost)}
          {" · "}
          {t("ai_finance.tokens", {
            input: formatNumber(row.input_tokens),
            cached: formatNumber(row.cached_tokens),
            output: formatNumber(row.output_tokens),
          })}
        </p>
      ))}
    </div>
  );

  return (
    <BillingSection title={t("ai_finance.title")}>
      <div className="max-w-48">
        <LabeledSelect
          label={t("ai_finance.period")}
          value={days}
          options={PERIODS.map((value) => ({
            value,
            label: t("ai_finance.days", { days: formatNumber(Number(value)) }),
          }))}
          onChange={setDays}
        />
      </div>
      {error ? (
        <BillingEmptyState message={getErrorMessage(error, t("ai_quota.load_failed"))} />
      ) : !data ? (
        <BillingEmptyState message={t("ai_workers.loading")} />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-4">
            {(
              [
                ["cost", data.total.cost],
                ["revenue_plans", data.revenue_plans],
                ["revenue_packs", data.revenue_packs],
                [data.profit < 0 ? "loss" : "profit", Math.abs(data.profit)],
              ] as const
            ).map(([key, value]) => (
              <div key={key} className="flex flex-col gap-1 rounded-lg border border-subtle p-3">
                <span className="text-body-xs-regular text-tertiary">{t(`ai_finance.${key}`)}</span>
                <span className={`text-body-md-semibold ${key === "loss" ? "text-danger-primary" : "text-primary"}`}>
                  {toman(value)}
                </span>
              </div>
            ))}
          </div>
          <p className="text-body-xs-regular text-tertiary">{t("ai_finance.hint")}</p>
          {data.total.unpriced > 0 && (
            <p className="text-body-xs-medium text-accent-primary">
              {t("ai_finance.unpriced", { calls: formatNumber(data.total.unpriced) })}
            </p>
          )}
          {data.total.calls > 0 && (
            <>
              {rows(t("ai_quota.workspaces"), data.workspaces)}
              {rows(t("ai_quota.models"), data.models)}
            </>
          )}
        </>
      )}
    </BillingSection>
  );
}
