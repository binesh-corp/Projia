/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { groupDateUpdatesByProject } from "./helpers";

const issues: Record<string, { project_id: string }> = { a: { project_id: "p1" }, b: { project_id: "p2" } };
const lookup = (id: string) => issues[id];
const updates = [{ id: "a" }, { id: "b" }, { id: "gone" }];

describe("groupDateUpdatesByProject", () => {
  it("sends everything to the project of the page", () => {
    expect(groupDateUpdatesByProject(updates, "p9", lookup)).toEqual({ p9: updates });
  });

  it("sends each change to its own project across projects", () => {
    expect(groupDateUpdatesByProject(updates, undefined, lookup)).toEqual({ p1: [{ id: "a" }], p2: [{ id: "b" }] });
  });
});
