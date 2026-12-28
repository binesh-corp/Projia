/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { ISSUE_DISPLAY_FILTERS_BY_PAGE } from "@plane/constants";
import { EIssueLayoutTypes } from "@plane/types";
import type { IIssueDisplayFilterOptions, TIssueGroupByOptions, TWorkItemFilterProperty } from "@plane/types";

/** The layouts "My work" shows its work items in: the ones a project's work item board has. */
export const MY_WORK_LAYOUTS = [
  EIssueLayoutTypes.LIST,
  EIssueLayoutTypes.KANBAN,
  EIssueLayoutTypes.CALENDAR,
  EIssueLayoutTypes.SPREADSHEET,
  EIssueLayoutTypes.GANTT,
];

/** The filters of a project board, plus the ones that only make sense across projects. */
export const MY_WORK_FILTERS: TWorkItemFilterProperty[] = [
  ...ISSUE_DISPLAY_FILTERS_BY_PAGE.issues.filters,
  "state_group",
  "project_id",
  "subscriber_id",
];

/** Grouping that works for work items of several projects. */
const CROSS_PROJECT_GROUPS: TIssueGroupByOptions[] = [
  "state_detail.group",
  "priority",
  "project",
  "labels",
  "assignees",
  "created_by",
];

/** What each grouping that needs one project turns into without one. */
const CROSS_PROJECT_FALLBACK: Partial<Record<string, TIssueGroupByOptions>> = {
  state: "state_detail.group",
  cycle: "priority",
  module: "priority",
};

export const getMyWorkLayoutOptions = (layout: EIssueLayoutTypes, hasProject: boolean) => {
  const options = ISSUE_DISPLAY_FILTERS_BY_PAGE.issues.layoutOptions[layout];
  if (!options || hasProject) return options;

  const { group_by, sub_group_by } = options.display_filters;
  const across = (current: TIssueGroupByOptions[]) =>
    current.includes(null) ? [...CROSS_PROJECT_GROUPS, null] : CROSS_PROJECT_GROUPS;

  return {
    ...options,
    display_filters: {
      ...options.display_filters,
      ...(group_by && { group_by: across(group_by) }),
      ...(sub_group_by && { sub_group_by: across(sub_group_by) }),
    },
  };
};

/** The change a saved board needs to work without a picked project, or null when it needs none. */
export const getScopedDisplayFilters = (
  displayFilters: IIssueDisplayFilterOptions | undefined,
  hasProject: boolean
): Partial<IIssueDisplayFilterOptions> | null => {
  if (hasProject || !displayFilters) return null;

  const { group_by, sub_group_by } = displayFilters;
  const groupBy = (group_by && CROSS_PROJECT_FALLBACK[group_by]) || group_by;
  let subGroupBy = (sub_group_by && CROSS_PROJECT_FALLBACK[sub_group_by]) || sub_group_by;
  if (subGroupBy && subGroupBy === groupBy) subGroupBy = null;

  const patch: Partial<IIssueDisplayFilterOptions> = {
    ...(groupBy !== group_by && { group_by: groupBy }),
    ...(subGroupBy !== sub_group_by && { sub_group_by: subGroupBy }),
  };

  return Object.keys(patch).length > 0 ? patch : null;
};

type TFilterNode = Record<string, unknown>;

const PROJECT_BOUND_CONDITION = /^(state_id|cycle_id|module_id)(__|$)/;

/** A state, sprint or module belongs to one project, so it cannot stay when another project is picked. */
export const dropProjectBoundConditions = (expression: unknown): TFilterNode => {
  const current = (expression ?? {}) as TFilterNode;
  const nodes = Array.isArray(current.and)
    ? (current.and as TFilterNode[])
    : Object.keys(current).length > 0
      ? [current]
      : [];
  const kept = nodes.filter((node) => !Object.keys(node).some((key) => PROJECT_BOUND_CONDITION.test(key)));

  if (kept.length === 0) return {};
  if (kept.length === 1) return kept[0];
  return { and: kept };
};

export const getMyWorkSection = (requested: string | null, allowed: string[]): string =>
  requested && allowed.includes(requested) ? requested : "summary";

/** The filter row is rebuilt for every scope, because its choices are the ones of that scope. */
export const getMyWorkFiltersKey = (userId: string, projectId: string | null): string =>
  `${userId}:${projectId ?? "all"}`;
