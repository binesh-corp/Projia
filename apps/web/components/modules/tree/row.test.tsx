/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TreeBranch } from "./row";

const lines = (depth: number) =>
  render(
    <TreeBranch depth={depth}>
      <p>row</p>
    </TreeBranch>
  ).container.querySelectorAll<HTMLElement>("[data-branch-line]");

describe("TreeBranch", () => {
  it("draws no connector at the root", () => {
    expect(lines(0)).toHaveLength(0);
  });

  it("draws a vertical and a horizontal line under its parent's toggle", () => {
    const [vertical, horizontal] = lines(2);

    expect(vertical.style.insetInlineStart).toBe("2.875rem");
    expect(horizontal.style.insetInlineStart).toBe("2.875rem");
  });
});
