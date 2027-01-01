/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DIR = "components/issues/issue-detail-widgets/sub-issues/issues-list";
const read = (file: string) => readFileSync(path.resolve(__dirname, "..", DIR, file), "utf8");

// the property chips do not shrink: on one line in a narrow list they leave the title no width at all
describe("sub work item row in a narrow list", () => {
  it("lets the row break, measured by its own width", () => {
    expect(read("list-item.tsx")).toContain("group @container relative flex h-full min-h-11 w-full flex-wrap");
  });

  it("keeps the title on the first line and moves the properties under it", () => {
    const row = read("list-item.tsx");
    expect(row).toContain("flex min-w-0 flex-1 cursor-pointer items-center gap-3");
    expect(row).toContain("order-last w-full ps-5 text-body-xs-regular @2xl:order-none @2xl:w-auto @2xl:ps-0");
  });

  it("wraps the properties themselves", () => {
    expect(read("properties.tsx")).toContain("relative flex flex-wrap items-center gap-2");
  });
});

describe("sub work item title", () => {
  it("takes two lines in a narrow list and one in a wide list", () => {
    expect(read("list-item.tsx")).toContain(
      "line-clamp-2 w-0 flex-1 text-body-xs-regular break-words whitespace-normal"
    );
    expect(read("list-item.tsx")).toContain("@2xl:line-clamp-1");
  });
});
