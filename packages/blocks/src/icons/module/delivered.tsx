/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import * as React from "react";

export type ModuleDeliveredIconProps = React.ComponentPropsWithoutRef<"svg">;

/** A closed parcel with a tick: finished and handed over. */
export function ModuleDeliveredIcon({ width = "20", height = "20", className, color }: ModuleDeliveredIconProps) {
  return (
    <svg
      width={width}
      height={height}
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      color={color}
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M14 7V4.8L8 1.5 2 4.8v6.4l6 3.3 1-.55" />
      <path d="M2 4.8 8 8l6-3.2M8 8v6.5" />
      <path d="m10 11.5 1.7 1.7 3-3.2" />
    </svg>
  );
}
