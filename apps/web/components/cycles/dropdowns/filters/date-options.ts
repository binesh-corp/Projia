/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

type TTranslate = (key: string, params?: Record<string, unknown>) => string;

/** The preset date filters come from `@plane/constants` with English names; these keys follow their values. */
export const dateOptionKey = (value: string) => `ui.planning.date_options.${value.replaceAll(";", "_")}`;

export const translateDateOptions = <T extends { name: string; value: string }>(options: T[], t: TTranslate): T[] =>
  options.map((option) => ({ ...option, name: t(dateOptionKey(option.value)) }));

const FILTER_LABEL_KEYS: Record<string, string> = {
  status: "common.status",
  lead: "lead",
  members: "members",
  start_date: "start_date",
  end_date: "end_date",
  target_date: "due_date",
};

/** Heading of an applied filter group in the cycle and module lists. */
export const appliedFilterLabel = (filterKey: string, t: TTranslate) => t(FILTER_LABEL_KEYS[filterKey] ?? filterKey);
