/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TIssueActivity } from "@plane/types";

export const getRelationActivityContent = (activity: TIssueActivity | undefined): string | undefined => {
  if (!activity) return;

  switch (activity.field) {
    case "blocking":
      return activity.old_value === "" ? "ui.issues.activity.blocking_added" : "ui.issues.activity.blocking_removed";
    case "blocked_by":
      return activity.old_value === ""
        ? "ui.issues.activity.blocked_by_added"
        : "ui.issues.activity.blocked_by_removed";
    case "duplicate":
      return activity.old_value === "" ? "ui.issues.activity.duplicate_added" : "ui.issues.activity.duplicate_removed";
    case "relates_to":
      return activity.old_value === ""
        ? "ui.issues.activity.relates_to_added"
        : "ui.issues.activity.relates_to_removed";
  }

  return;
};
