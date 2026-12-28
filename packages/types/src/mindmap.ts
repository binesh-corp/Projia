/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TMindmapIssue = {
  id: string;
  sequence_id: number;
  name: string;
  priority: string;
  state_group: string | null;
  state_color: string | null;
  assignee_ids: string[];
};

export type TMindmapNode = {
  id: string;
  parent_id: string | null;
  text: string;
  position: number;
  color?: string;
  module_id: string | null;
  module_unavailable: boolean;
  /** Stands for a work item: linked through `issue`, or waiting for it to be created. */
  is_task: boolean;
  issue: TMindmapIssue | null;
  issue_unavailable: boolean;
  /** The work item's assignees for a linked node, else people shown on the node only. */
  assignee_ids: string[];
};

export type TMindmapTaskPreview = {
  pending: number;
  active_cycle: { id: string; name: string } | null;
};

export type TCycleMindmap = {
  id: string;
  name: string;
  task_count: number;
};

export type TMindmapLink = {
  id: string;
  source_id: string;
  target_id: string;
  label: string;
};

export type TMindmap = {
  id: string;
  name: string;
  /** Null for a map that belongs to the workspace. */
  project_id: string | null;
  /** Tied to its project's modules, work items or members, so it cannot move. */
  is_locked: boolean;
  nodes: TMindmapNode[];
  links: TMindmapLink[];
};

export type TMindmapListItem = {
  id: string;
  name: string;
  project_id: string | null;
};
