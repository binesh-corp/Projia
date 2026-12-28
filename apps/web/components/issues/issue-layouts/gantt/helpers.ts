/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Date changes are saved per project: on a board of several projects each one goes to its own. */
export const groupDateUpdatesByProject = <T extends { id: string }>(
  updates: T[],
  projectId: string | undefined,
  getIssue: (issueId: string) => { project_id?: string | null } | undefined
): Record<string, T[]> => {
  if (projectId) return { [projectId]: updates };

  const grouped: Record<string, T[]> = {};
  for (const update of updates) {
    const owner = getIssue(update.id)?.project_id;
    if (owner) (grouped[owner] ??= []).push(update);
  }
  return grouped;
};
