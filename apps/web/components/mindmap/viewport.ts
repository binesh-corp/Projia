/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { clampScale } from "./zoom";

export type TView = { x: number; y: number; scale: number };
type TPoint = { x: number; y: number };
type TRect = { x: number; y: number; width: number; height: number };
type TSize = { width: number; height: number };

/** Zooms to `scale` while the world point under `point` (frame coordinates) stays where it is. */
export function zoomAt(view: TView, point: TPoint, scale: number): TView {
  const next = clampScale(scale);
  const ratio = next / view.scale;
  return { x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio, scale: next };
}

const shift = (from: number, to: number, limit: number, margin: number): number => {
  if (from < margin) return margin - from;
  if (to > limit - margin) return Math.max(limit - margin - to, margin - from);
  return 0;
};

/** Pans as little as needed to show `rect` (world coordinates); returns `view` itself if it is visible. */
export function panToShow(view: TView, rect: TRect, frame: TSize, margin = 48): TView {
  const left = view.x + rect.x * view.scale;
  const top = view.y + rect.y * view.scale;
  const dx = shift(left, left + rect.width * view.scale, frame.width, margin);
  const dy = shift(top, top + rect.height * view.scale, frame.height, margin);
  return dx === 0 && dy === 0 ? view : { ...view, x: view.x + dx, y: view.y + dy };
}

/** Centres all rects in the frame, zooming out if needed but never past 100%. */
export function fitView(rects: TRect[], frame: TSize, margin = 48): TView {
  if (rects.length === 0) return { x: margin, y: margin, scale: 1 };
  const minX = Math.min(...rects.map((r) => r.x));
  const minY = Math.min(...rects.map((r) => r.y));
  const width = Math.max(...rects.map((r) => r.x + r.width)) - minX;
  const height = Math.max(...rects.map((r) => r.y + r.height)) - minY;
  const scale = clampScale(Math.min(1, (frame.width - 2 * margin) / width, (frame.height - 2 * margin) / height));
  return {
    x: (frame.width - width * scale) / 2 - minX * scale,
    y: (frame.height - height * scale) / 2 - minY * scale,
    scale,
  };
}
