/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { beforeEach, describe, expect, it } from "vitest";
import {
  clampPosition,
  isDrag,
  keyStep,
  parsePosition,
  placePanel,
  POSITION_KEY,
  readPosition,
  savePosition,
} from "./dock-position";

const viewport = { width: 1000, height: 800 };

describe("assistant dock position", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps the orb inside the viewport", () => {
    expect(clampPosition({ x: -20, y: -1 }, viewport)).toEqual({ x: 0, y: 0 });
    expect(clampPosition({ x: 5000, y: 5000 }, viewport)).toEqual({ x: 952, y: 752 });
    expect(clampPosition({ x: 100, y: 200 }, viewport)).toEqual({ x: 100, y: 200 });
    expect(clampPosition({ x: 10, y: 10 }, { width: 20, height: 20 })).toEqual({ x: 0, y: 0 });
  });

  it("reads only a well formed saved value", () => {
    expect(parsePosition('{"x":10,"y":20}')).toEqual({ x: 10, y: 20 });
    for (const bad of [null, "", "nope", "null", "[1,2]", '{"x":"1","y":2}', '{"x":1}', '{"x":1e999,"y":1}'])
      expect(parsePosition(bad)).toBeNull();
  });

  it("stores the position and clamps it when read on a smaller screen", () => {
    expect(readPosition(viewport)).toBeNull();
    savePosition({ x: 1800, y: 40 });
    expect(window.localStorage.getItem("projia.assistant-dock.position")).toBe('{"x":1800,"y":40}');
    expect(POSITION_KEY).toBe("projia.assistant-dock.position");
    expect(readPosition(viewport)).toEqual({ x: 952, y: 40 });
  });

  it("treats a move of 5px or more as a drag", () => {
    const start = { x: 100, y: 100 };
    expect(isDrag(start, { x: 100, y: 100 })).toBe(false);
    expect(isDrag(start, { x: 103, y: 103 })).toBe(false);
    expect(isDrag(start, { x: 105, y: 100 })).toBe(true);
    expect(isDrag(start, { x: 97, y: 96 })).toBe(true);
  });

  it("moves 16px by arrow key and 64px with shift", () => {
    expect(keyStep("ArrowLeft", false)).toEqual({ x: -16, y: 0 });
    expect(keyStep("ArrowRight", true)).toEqual({ x: 64, y: 0 });
    expect(keyStep("ArrowUp", false)).toEqual({ x: 0, y: -16 });
    expect(keyStep("ArrowDown", true)).toEqual({ x: 0, y: 64 });
    expect(keyStep("Enter", false)).toBeNull();
    expect(keyStep(" ", false)).toBeNull();
  });

  it("opens the panel inside the viewport from every corner", () => {
    const corners = [
      { x: 0, y: 0 },
      { x: 952, y: 0 },
      { x: 0, y: 752 },
      { x: 952, y: 752 },
      { x: 500, y: 400 },
    ];
    for (const screen of [viewport, { width: 375, height: 667 }])
      for (const corner of corners) {
        const orb = clampPosition(corner, screen);
        const { left, top } = placePanel(orb, screen);
        const width = Math.min(420, screen.width - 32);
        const height = Math.min(640, screen.height - 96);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(top).toBeGreaterThanOrEqual(0);
        expect(left + width).toBeLessThanOrEqual(screen.width);
        expect(top + height).toBeLessThanOrEqual(screen.height);
      }
  });

  it("puts the panel above the orb, or below it when only that side has room", () => {
    // 640px tall panel: a bottom corner opens upward, a top corner downward
    expect(placePanel({ x: 952, y: 752 }, viewport)).toEqual({ left: 572, top: 104 });
    expect(placePanel({ x: 0, y: 0 }, viewport)).toEqual({ left: 8, top: 56 });
  });
});
