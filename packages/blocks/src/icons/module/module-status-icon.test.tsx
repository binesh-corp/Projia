/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MODULE_STATUS_COLORS } from "@plane/constants";
import { ModuleStatusIcon, type ModuleStatus } from "./module-status-icon";

describe("ModuleStatusIcon", () => {
  // the module widgets draw each status with MODULE_STATUS_COLORS; the icon has to match them
  it.each(Object.keys(MODULE_STATUS_COLORS) as ModuleStatus[])("uses the widget colour for %s", (status) => {
    const svg = render(<ModuleStatusIcon status={status} />).container.querySelector("svg");

    expect(svg?.getAttribute("color")).toBe(MODULE_STATUS_COLORS[status]);
  });
});
