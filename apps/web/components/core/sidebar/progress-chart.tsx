/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
import React from "react";
import { observer } from "mobx-react";
// plane imports
import { AreaChart } from "@plane/blocks/charts/area-chart";
import type { TChartData, TModuleCompletionChartDistribution } from "@plane/types";
import { renderFormattedDateWithoutYear } from "@plane/utils";
// hooks
import { useUserProfile } from "@/hooks/store/user";

type Props = {
  distribution: TModuleCompletionChartDistribution;
  totalIssues: number;
  className?: string;
  plotTitle?: string;
};

// The burndown x-axis renders in the user's calendar, so the labels need the profile's system.
// Wrapped in `observer` because the profile store loads asynchronously: a plain function
// component reads `calendarSystem` without subscribing and would keep rendering Gregorian
// labels if the profile landed after this chart mounted.
const ProgressChart = observer(function ProgressChart({
  distribution,
  totalIssues,
  className = "",
  plotTitle = "work items",
}: Props) {
  const { t } = useTranslation();
  // some callers pass the English unit name
  const title = plotTitle === "work items" ? t("work_items") : plotTitle === "points" ? t("points") : plotTitle;
  const { calendarSystem } = useUserProfile();
  const chartData: TChartData<string, string>[] = Object.keys(distribution ?? []).map((key, index) => ({
    name: renderFormattedDateWithoutYear(key, calendarSystem),
    current: distribution[key] ?? 0,
    ideal: totalIssues * (1 - index / (Object.keys(distribution ?? []).length - 1)),
  }));

  return (
    <div className={`flex w-full items-center justify-center ${className}`}>
      <AreaChart
        data={chartData}
        areas={[
          {
            key: "current",
            label: t("ui.content.chart.current", { title }),
            strokeColor: "#3F76FF",
            fill: "#3F76FF33",
            fillOpacity: 1,
            showDot: true,
            smoothCurves: true,
            strokeOpacity: 1,
            stackId: "bar-one",
          },
          {
            key: "ideal",
            label: t("ui.content.chart.ideal", { title }),
            strokeColor: "#A9BBD0",
            fill: "#A9BBD0",
            fillOpacity: 0,
            showDot: true,
            smoothCurves: true,
            strokeOpacity: 1,
            stackId: "bar-two",
            style: {
              strokeDasharray: "6, 3",
              strokeWidth: 1,
            },
          },
        ]}
        xAxis={{ key: "name", label: t("ui.content.chart.date") }}
        yAxis={{ key: "current", label: t("common.completion") }}
        margin={{ bottom: 30 }}
        className="h-[370px] w-full"
        legend={{
          align: "center",
          verticalAlign: "bottom",
          layout: "horizontal",
          wrapperStyles: {
            marginTop: 20,
          },
        }}
      />
    </div>
  );
});

export default ProgressChart;
