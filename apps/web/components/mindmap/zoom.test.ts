/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { MAX_SCALE, MIN_SCALE, clampScale, wheelScale } from "./zoom";

describe("zoom", () => {
  it("clamps to the allowed range", () => {
    expect(clampScale(10)).toBe(MAX_SCALE);
    expect(clampScale(0.01)).toBe(MIN_SCALE);
    expect(clampScale(1)).toBe(1);
  });
  it("scroll up zooms in, scroll down zooms out, smoothly and within limits", () => {
    expect(wheelScale(1, -4)).toBeGreaterThan(1);
    expect(wheelScale(1, 4)).toBeLessThan(1);
    expect(wheelScale(1, -4)).toBeLessThan(1.05);
    // a mouse notch is capped, so one tick never jumps
    expect(wheelScale(1, -1000)).toBeCloseTo(wheelScale(1, -50));
    expect(wheelScale(MAX_SCALE, -100)).toBe(MAX_SCALE);
    expect(wheelScale(MIN_SCALE, 100)).toBe(MIN_SCALE);
  });
});
