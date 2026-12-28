/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import useLocalStorage, { getValueFromLocalStorage } from "@/hooks/use-local-storage";

/**
 * The project the user picked in the top bar, per workspace. "My work" and the other personal
 * views read it, so that they show the work of that project only. `null` means every project.
 */
export const ACTIVE_PROJECT_SCOPE_KEY = "top_nav_active_project";

type TActiveProjectScopeMap = Record<string, string | null>;

/** The chosen project, for code outside React (stores). Components use `useActiveProjectScope`. */
export const getActiveProjectScope = (workspaceSlug: string): string | null =>
  (getValueFromLocalStorage(ACTIVE_PROJECT_SCOPE_KEY, {}) as TActiveProjectScopeMap)?.[workspaceSlug] ?? null;

export const useActiveProjectScope = (workspaceSlug: string | undefined) => {
  const { storedValue } = useLocalStorage<TActiveProjectScopeMap>(ACTIVE_PROJECT_SCOPE_KEY, {});

  const activeProjectId = (workspaceSlug && storedValue?.[workspaceSlug]) || null;

  const setActiveProjectId = useCallback(
    (projectId: string | null) => {
      if (!workspaceSlug || typeof window === "undefined") return;
      // read the stored map again, so that a change made in another component is not lost
      const current = getValueFromLocalStorage(ACTIVE_PROJECT_SCOPE_KEY, {}) as TActiveProjectScopeMap;
      window.localStorage.setItem(ACTIVE_PROJECT_SCOPE_KEY, JSON.stringify({ ...current, [workspaceSlug]: projectId }));
      window.dispatchEvent(new Event(`local-storage:${ACTIVE_PROJECT_SCOPE_KEY}`));
    },
    [workspaceSlug]
  );

  return { activeProjectId, setActiveProjectId };
};

type TRichFilterNode = Record<string, unknown>;

const isProjectCondition = (node: TRichFilterNode) =>
  Object.keys(node).some((key) => key === "project_id" || key.startsWith("project_id__"));

/**
 * Sets the project condition of a rich filter expression, and keeps the other conditions as they
 * are. A `null` project removes the condition, so the expression shows every project.
 */
export const withProjectScope = (expression: unknown, projectId: string | null): TRichFilterNode => {
  const current = (expression ?? {}) as TRichFilterNode;
  const andGroup = Array.isArray(current.and) ? (current.and as TRichFilterNode[]) : null;
  const nodes: TRichFilterNode[] = andGroup ?? (Object.keys(current).length > 0 ? [current] : []);
  const others = nodes.filter((node) => !isProjectCondition(node));
  const conditions = projectId ? [...others, { project_id__exact: projectId }] : others;

  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0];
  return { and: conditions };
};

/** Narrows the rich filter of a work item request to the chosen project; other parameters stay. */
export const withScopedFilterParams = <T extends Record<string, unknown>>(params: T, projectId: string | null): T => {
  if (!projectId) return params;
  const filters = typeof params.filters === "string" ? JSON.parse(params.filters) : {};
  return { ...params, filters: JSON.stringify(withProjectScope(filters, projectId)) };
};
