/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import {
  buildFavicon,
  clampCrop,
  FAVICON_MAX_FILE_BYTES,
  getFaviconFileError,
  getInitialCrop,
  getRasterSize,
  panCrop,
  toSourceRect,
  zoomCrop,
} from "./favicon";

const wide = { width: 400, height: 200 };

describe("favicon crop math", () => {
  it("starts with the largest centered square", () => {
    expect(toSourceRect(wide, getInitialCrop(wide))).toEqual({ x: 100, y: 0, size: 200 });
  });

  it("limits the zoom to the cover size and four times", () => {
    expect(zoomCrop(wide, getInitialCrop(wide), 0.5).zoom).toBe(1);
    expect(zoomCrop(wide, getInitialCrop(wide), 10).zoom).toBe(4);
  });

  it("keeps the square inside the image", () => {
    expect(toSourceRect(wide, { zoom: 2, centerX: -50, centerY: 999 })).toEqual({ x: 0, y: 100, size: 100 });
  });

  it("pulls the crop back inside after zooming out near an edge", () => {
    const corner = clampCrop(wide, { zoom: 4, centerX: 400, centerY: 200 });
    expect(toSourceRect(wide, zoomCrop(wide, corner, 1))).toEqual({ x: 200, y: 0, size: 200 });
  });

  it("moves the crop against the drag, scaled from frame pixels to image pixels", () => {
    const moved = panCrop(wide, getInitialCrop(wide), 30, 30, 100);
    // 100 frame pixels show 200 image pixels, and there is no room to move vertically
    expect(moved).toEqual({ zoom: 1, centerX: 140, centerY: 100 });
  });

  it("renders the three required sizes", () => {
    expect(buildFavicon((size) => `png-${size}`)).toEqual({ "32": "png-32", "180": "png-180", "512": "png-512" });
  });

  it("caps large rasters and enlarges small vectors", () => {
    expect(getRasterSize({ width: 4096, height: 1024 }, false)).toEqual({ width: 2048, height: 512 });
    expect(getRasterSize({ width: 64, height: 64 }, false)).toEqual({ width: 64, height: 64 });
    expect(getRasterSize({ width: 24, height: 12 }, true)).toEqual({ width: 1024, height: 512 });
  });
});

describe("favicon file check", () => {
  it("rejects non-images and files over 10 MB", () => {
    expect(getFaviconFileError({ type: "application/pdf", size: 10 })).toBe("type");
    expect(getFaviconFileError({ type: "image/png", size: FAVICON_MAX_FILE_BYTES + 1 })).toBe("size");
    expect(getFaviconFileError({ type: "image/svg+xml", size: FAVICON_MAX_FILE_BYTES })).toBeNull();
  });
});
