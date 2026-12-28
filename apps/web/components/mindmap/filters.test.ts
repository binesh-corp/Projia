/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import type { TMindmapNode } from "@plane/types";
import { matchesFilter } from "./filters";

const node = (data: Partial<TMindmapNode>) =>
  ({ is_task: false, issue: null, assignee_ids: [], ...data }) as TMindmapNode;

describe("matchesFilter", () => {
  it("separates task nodes, unlinked tasks and notes", () => {
    const pending = node({ is_task: true });
    expect(matchesFilter(pending, { kind: "tasks", people: [] })).toBe(true);
    expect(matchesFilter(pending, { kind: "unlinked", people: [] })).toBe(true);
    expect(matchesFilter(pending, { kind: "notes", people: [] })).toBe(false);
    expect(matchesFilter(node({}), { kind: "tasks", people: [] })).toBe(false);
  });

  it("combines people with the kind", () => {
    const mine = node({ assignee_ids: ["a"] });
    expect(matchesFilter(mine, { kind: "all", people: ["a"] })).toBe(true);
    expect(matchesFilter(mine, { kind: "all", people: ["b"] })).toBe(false);
    expect(matchesFilter(mine, { kind: "unassigned", people: [] })).toBe(false);
  });
});
