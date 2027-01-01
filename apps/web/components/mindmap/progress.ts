/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { colorHex } from "./colors";

/** The colour of a module's progress: the bounds belong to the lower colour. */
export const progressColor = (percent: number): string | undefined => {
  if (percent <= 25) return colorHex("red");
  if (percent <= 50) return colorHex("orange");
  if (percent <= 75) return colorHex("yellow");
  if (percent <= 90) return colorHex("blue");
  return colorHex("green");
};

/** Percent done for a module rollup; 0 when there is no rollup or no work items. Never stored on a node. */
export const progressPercent = (rollup: { completed_issues: number; total_issues: number } | undefined): number => {
  if (!rollup || !rollup.total_issues) return 0;
  return Math.round((100 * rollup.completed_issues) / rollup.total_issues);
};
