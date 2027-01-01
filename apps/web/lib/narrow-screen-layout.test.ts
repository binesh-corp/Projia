/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.resolve(__dirname, "..", file), "utf8");
const PROJECT = "app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]";

// each of these was cut off, or showed nothing, on a 375px wide screen
describe("layout on a phone", () => {
  it("shows the chosen layout in the layout switcher", () => {
    expect(read(`${PROJECT}/issues/(list)/mobile-header.tsx`)).toMatch(
      /<MobileLayoutSelection\s[^>]*activeLayout=\{activeLayout\}/
    );
  });

  it("leaves the work item count out of the header, to keep room for the add button", () => {
    expect(read("components/issues/header.tsx")).toContain('<div className="hidden sm:block">\n              <Tooltip');
  });

  it("keeps the profile panel inside its page, not as wide as the window", () => {
    expect(read("components/profile/sidebar.tsx")).toContain("`absolute z-5 h-full w-full");
  });

  it("lets the workspace selects shrink to their column", () => {
    const form = read("components/workspace/settings/workspace-details.tsx");
    expect(form.match(/\[&_button\]:max-w-full \[&_button\]:min-w-0/g)).toHaveLength(2);
  });

  it("moves the donut legend under the chart rather than squeezing its names away", () => {
    const charts = read("components/home/home-project-report-charts.tsx");
    expect(charts).toContain('<div className="flex flex-wrap items-center justify-center gap-4">');
    expect(charts).toContain('<ul className="flex min-w-36 flex-1 flex-col gap-1">');
  });

  it("keeps the figures of a module row on one line", () => {
    expect(read("components/modules/tree/root.tsx")).toContain("min-w-20 text-right whitespace-nowrap tabular-nums");
  });
});
