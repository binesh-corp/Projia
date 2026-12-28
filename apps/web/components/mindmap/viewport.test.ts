/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { fitView, panToShow, zoomAt } from "./viewport";

describe("viewport", () => {
  it("keeps the point under the pointer still while zooming", () => {
    const view = zoomAt({ x: 10, y: 20, scale: 1 }, { x: 110, y: 120 }, 2);
    expect(view).toEqual({ x: -90, y: -80, scale: 2 });
  });
  it("clamps the zoom", () => {
    expect(zoomAt({ x: 0, y: 0, scale: 1 }, { x: 0, y: 0 }, 99).scale).toBe(2);
  });
  it("pans only as far as needed to show a node", () => {
    const frame = { width: 500, height: 300 };
    const view = { x: 0, y: 0, scale: 1 };
    expect(panToShow(view, { x: 100, y: 100, width: 100, height: 50 }, frame, 20)).toBe(view);
    expect(panToShow(view, { x: 600, y: -100, width: 100, height: 50 }, frame, 20)).toEqual({
      x: -220,
      y: 120,
      scale: 1,
    });
  });
  it("fits all nodes in the middle of the frame, never above 100%", () => {
    const small = fitView([{ x: 0, y: 0, width: 100, height: 100 }], { width: 500, height: 300 });
    expect(small).toEqual({ x: 200, y: 100, scale: 1 });
    const wide = fitView([{ x: 0, y: 0, width: 1720, height: 100 }], { width: 940, height: 300 }, 40);
    expect(wide.scale).toBeCloseTo(0.5);
    expect(wide.x).toBeCloseTo(40);
  });
});
