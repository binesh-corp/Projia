/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useListRowPropertiesBudget } from "./use-list-row-properties-budget";

const element = (left: number, right: number, direction: "ltr" | "rtl") => {
  const node = document.createElement("div");
  node.style.direction = direction;
  Object.defineProperty(node, "clientWidth", { value: right - left });
  node.getBoundingClientRect = () => ({ left, right }) as DOMRect;
  return node;
};

const budgetOf = (direction: "ltr" | "rtl", leading: [number, number]) => {
  const { result } = renderHook(() => useListRowPropertiesBudget({ enabled: true, singleLineFrom: "lg" }));
  act(() => {
    result.current.rowRef(element(0, 1000, direction));
    result.current.leadingRef(element(leading[0], leading[1], direction));
  });
  return result.current.budgetPx;
};

describe("useListRowPropertiesBudget", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    window.matchMedia = globalThis.matchMedia;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      }
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("gives the chips the same room in both writing directions", () => {
    // 1000 wide row, 100 of it taken by the leading group at the start edge
    const ltr = budgetOf("ltr", [0, 100]);
    expect(ltr).toBe(1000 - 100 - 2 - 240 - 12);
    expect(budgetOf("rtl", [900, 1000])).toBe(ltr);
  });
});
