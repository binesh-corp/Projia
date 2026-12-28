/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { withProjectScope, withScopedFilterParams } from "./active-project-scope";

describe("withProjectScope", () => {
  it("adds the project condition to an empty expression", () => {
    expect(withProjectScope({}, "p1")).toEqual({ project_id__exact: "p1" });
    expect(withProjectScope(undefined, "p1")).toEqual({ project_id__exact: "p1" });
  });

  it("keeps the user's other conditions and replaces an old project condition", () => {
    const expression = { and: [{ priority__exact: "urgent" }, { project_id__exact: "old" }] };
    expect(withProjectScope(expression, "p2")).toEqual({
      and: [{ priority__exact: "urgent" }, { project_id__exact: "p2" }],
    });
  });

  it("removes the project condition when no project is picked", () => {
    expect(withProjectScope({ project_id__exact: "p1" }, null)).toEqual({});
    expect(withProjectScope({ and: [{ priority__exact: "urgent" }, { project_id__exact: "p1" }] }, null)).toEqual({
      priority__exact: "urgent",
    });
  });

  it("treats a single condition as a list of one", () => {
    expect(withProjectScope({ priority__exact: "urgent" }, "p1")).toEqual({
      and: [{ priority__exact: "urgent" }, { project_id__exact: "p1" }],
    });
  });
});

describe("withScopedFilterParams", () => {
  it("leaves the request alone when no project is picked", () => {
    const params = { per_page: "100" };
    expect(withScopedFilterParams(params, null)).toBe(params);
  });

  it("narrows the request to the project and keeps the other filters", () => {
    const params = { per_page: "100", filters: JSON.stringify({ priority__exact: "urgent" }) };
    const scoped = withScopedFilterParams(params, "p1");
    expect(scoped.per_page).toBe("100");
    expect(JSON.parse(scoped.filters)).toEqual({ and: [{ priority__exact: "urgent" }, { project_id__exact: "p1" }] });
  });
});
