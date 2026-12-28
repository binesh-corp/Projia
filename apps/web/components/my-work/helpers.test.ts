/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { EIssueLayoutTypes } from "@plane/types";
import {
  dropProjectBoundConditions,
  getMyWorkFiltersKey,
  getMyWorkLayoutOptions,
  getMyWorkSection,
  getScopedDisplayFilters,
} from "./helpers";

describe("getMyWorkLayoutOptions", () => {
  it("offers the board's own grouping when a project is picked", () => {
    const options = getMyWorkLayoutOptions(EIssueLayoutTypes.KANBAN, true);

    expect(options?.display_filters.group_by).toEqual(expect.arrayContaining(["state", "cycle", "module", "labels"]));
  });

  it("offers only grouping that works across projects otherwise", () => {
    const options = getMyWorkLayoutOptions(EIssueLayoutTypes.KANBAN, false);
    const groupBy = options?.display_filters.group_by ?? [];

    expect(groupBy).toEqual(expect.arrayContaining(["state_detail.group", "priority", "project", "labels"]));
    expect(groupBy).not.toEqual(expect.arrayContaining(["state"]));
    expect(groupBy).not.toContain("cycle");
    expect(groupBy).not.toContain("module");
    expect(options?.display_filters.sub_group_by).toContain(null);
  });

  it("keeps the list's ungrouped choice", () => {
    expect(getMyWorkLayoutOptions(EIssueLayoutTypes.LIST, false)?.display_filters.group_by).toContain(null);
    expect(getMyWorkLayoutOptions(EIssueLayoutTypes.KANBAN, false)?.display_filters.group_by).not.toContain(null);
  });
});

describe("getScopedDisplayFilters", () => {
  it("leaves a board alone while its project is picked", () => {
    expect(getScopedDisplayFilters({ layout: EIssueLayoutTypes.KANBAN, group_by: "cycle" }, true)).toBeNull();
  });

  it("replaces grouping that needs one project", () => {
    expect(getScopedDisplayFilters({ layout: EIssueLayoutTypes.KANBAN, group_by: "state" }, false)).toEqual({
      group_by: "state_detail.group",
    });
    expect(getScopedDisplayFilters({ group_by: "priority", sub_group_by: "module" }, false)).toEqual({
      sub_group_by: null,
    });
    expect(getScopedDisplayFilters({ group_by: "cycle", sub_group_by: "labels" }, false)).toEqual({
      group_by: "priority",
    });
  });

  it("changes nothing that already works", () => {
    expect(getScopedDisplayFilters({ group_by: "priority" }, false)).toBeNull();
    expect(getScopedDisplayFilters(undefined, false)).toBeNull();
  });
});

describe("dropProjectBoundConditions", () => {
  it("removes the conditions that belong to one project and keeps the rest", () => {
    const expression = {
      and: [{ cycle_id__in: "c1" }, { priority__exact: "urgent" }, { module_id__exact: "m1" }, { state_id__in: "s1" }],
    };

    expect(dropProjectBoundConditions(expression)).toEqual({ priority__exact: "urgent" });
  });

  it("keeps state groups and labels", () => {
    const expression = { and: [{ state_group__in: "started" }, { label_id__in: "l1" }] };

    expect(dropProjectBoundConditions(expression)).toEqual(expression);
  });

  it("is empty for an empty expression", () => {
    expect(dropProjectBoundConditions(undefined)).toEqual({});
    expect(dropProjectBoundConditions({ cycle_id__exact: "c1" })).toEqual({});
  });
});

describe("getMyWorkSection", () => {
  it("falls back to the summary for an unknown or forbidden tab", () => {
    expect(getMyWorkSection("assigned", ["summary", "assigned"])).toBe("assigned");
    expect(getMyWorkSection("activity", ["summary", "assigned"])).toBe("summary");
    expect(getMyWorkSection(null, ["summary"])).toBe("summary");
  });
});

describe("getMyWorkFiltersKey", () => {
  it("separates the filter row of each project scope", () => {
    expect(getMyWorkFiltersKey("u1", null)).toBe("u1:all");
    expect(getMyWorkFiltersKey("u1", "p1")).toBe("u1:p1");
  });
});
