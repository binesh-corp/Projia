/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const card = readFileSync(path.resolve(__dirname, "../components/home/home-project-report-card.tsx"), "utf8");

// on one line, a phone has no room left for the project select: it is squeezed to nothing
describe("project report header on a narrow screen", () => {
  it("breaks into lines instead of squeezing the selects", () => {
    expect(card).toContain('<div className="flex flex-wrap items-center justify-between gap-3">');
    expect(card).toContain('<div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">');
  });
});
