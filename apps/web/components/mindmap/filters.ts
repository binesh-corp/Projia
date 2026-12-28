/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TMindmapNode } from "@plane/types";

export const NODE_FILTERS = ["all", "tasks", "unlinked", "notes", "unassigned"] as const;

export type TNodeFilter = { kind: (typeof NODE_FILTERS)[number]; people: string[] };

export const EMPTY_FILTER: TNodeFilter = { kind: "all", people: [] };

/** Whether a node stays highlighted; the others are dimmed, so the tree keeps its shape. */
export const matchesFilter = (node: TMindmapNode, { kind, people }: TNodeFilter): boolean => {
  if (people.length > 0 && !node.assignee_ids.some((id) => people.includes(id))) return false;
  switch (kind) {
    case "tasks":
      return node.is_task;
    case "unlinked":
      return node.is_task && !node.issue;
    case "notes":
      return !node.is_task;
    case "unassigned":
      return node.assignee_ids.length === 0;
    default:
      return true;
  }
};
