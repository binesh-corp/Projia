/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ChartXAxisProperty, ChartYAxisMetric } from "@plane/types";

/** `@plane/constants` carries English axis labels; these are the keys to show instead. */
export const X_AXIS_LABEL_KEYS: Partial<Record<ChartXAxisProperty, string>> = {
  [ChartXAxisProperty.STATES]: "ui.planning.analytics.state_name",
  [ChartXAxisProperty.STATE_GROUPS]: "common.state_group",
  [ChartXAxisProperty.PRIORITY]: "common.priority",
  [ChartXAxisProperty.LABELS]: "common.label",
  [ChartXAxisProperty.ASSIGNEES]: "common.assignee",
  [ChartXAxisProperty.ESTIMATE_POINTS]: "ui.planning.analytics.estimate_point",
  [ChartXAxisProperty.CYCLES]: "common.cycle",
  [ChartXAxisProperty.MODULES]: "common.module",
  [ChartXAxisProperty.COMPLETED_AT]: "ui.planning.analytics.completed_date",
  [ChartXAxisProperty.TARGET_DATE]: "due_date",
  [ChartXAxisProperty.START_DATE]: "start_date",
  [ChartXAxisProperty.CREATED_AT]: "ui.planning.analytics.created_date",
};

export const Y_AXIS_LABEL_KEYS: Partial<Record<ChartYAxisMetric, string>> = {
  [ChartYAxisMetric.WORK_ITEM_COUNT]: "common.work_item",
  [ChartYAxisMetric.ESTIMATE_POINT_COUNT]: "common.estimate",
  [ChartYAxisMetric.EPIC_WORK_ITEM_COUNT]: "common.epic",
};
