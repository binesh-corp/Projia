/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import {
  ModuleBacklog,
  ModuleCancelled,
  ModuleCompleted,
  ModuleInProgress,
  ModulePaused,
  ModulePlanned,
} from "@makeplane/propel/icons";
import { MODULE_STATUS_COLORS } from "@plane/constants";
import { ModuleDeliveredIcon } from "./delivered";

export type ModuleStatus = "backlog" | "planned" | "in-progress" | "paused" | "completed" | "delivered" | "cancelled";

/** @deprecated Use ModuleStatus instead. */
export type TModuleStatus = ModuleStatus;

export type ModuleStatusIconProps = {
  status: ModuleStatus;
  className?: string;
  height?: string;
  width?: string;
};

const ICONS = {
  backlog: ModuleBacklog,
  planned: ModulePlanned,
  "in-progress": ModuleInProgress,
  paused: ModulePaused,
  completed: ModuleCompleted,
  delivered: ModuleDeliveredIcon,
  cancelled: ModuleCancelled,
};

/** Drawn in the colour the module widgets use for the same status. */
export function ModuleStatusIcon({ status, className, height = "12px", width = "12px" }: ModuleStatusIconProps) {
  const Icon = ICONS[status] ?? ModulePlanned;
  return (
    <Icon
      className={className}
      height={height}
      width={width}
      color={MODULE_STATUS_COLORS[status] ?? MODULE_STATUS_COLORS.planned}
    />
  );
}
