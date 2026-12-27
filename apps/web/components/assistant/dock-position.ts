/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Where the floating assistant button sits: px from the top-left corner of the viewport (physical, also in RTL). */
export type TPosition = { x: number; y: number };
export type TViewport = { width: number; height: number };

export const POSITION_KEY = "projia.assistant-dock.position";
/** the button is size-12 */
export const ORB_SIZE = 48;
const DRAG_THRESHOLD = 5;
const STEP = 16;
const BIG_STEP = 64;
// these mirror the panel's classes: w-[420px] max-w-[calc(100vw-2rem)] h-[640px] max-h-[calc(100vh-6rem)]
const PANEL = { width: 420, height: 640, widthInset: 32, heightInset: 96 };
const GAP = 8;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export const clampPosition = ({ x, y }: TPosition, viewport: TViewport): TPosition => ({
  x: clamp(x, 0, viewport.width - ORB_SIZE),
  y: clamp(y, 0, viewport.height - ORB_SIZE),
});

export function parsePosition(raw: string | null): TPosition | null {
  try {
    const value = JSON.parse(raw ?? "") as Partial<TPosition> | null;
    if (!Number.isFinite(value?.x) || !Number.isFinite(value?.y)) return null;
    return { x: value!.x!, y: value!.y! };
  } catch {
    return null;
  }
}

/** The saved position, moved back inside the viewport; null when the user never moved the button. */
export function readPosition(viewport: TViewport): TPosition | null {
  try {
    const saved = parsePosition(window.localStorage.getItem(POSITION_KEY));
    return saved && clampPosition(saved, viewport);
  } catch {
    return null;
  }
}

export function savePosition(position: TPosition) {
  try {
    window.localStorage.setItem(POSITION_KEY, JSON.stringify(position));
  } catch {
    // storage is full or blocked: the position then lasts until the reload
  }
}

/** Whether the pointer has gone far enough from where it was pressed to be a drag rather than a click. */
export const isDrag = (start: TPosition, current: TPosition) =>
  Math.hypot(current.x - start.x, current.y - start.y) >= DRAG_THRESHOLD;

export function keyStep(key: string, shift: boolean): TPosition | null {
  const step = shift ? BIG_STEP : STEP;
  if (key === "ArrowLeft") return { x: -step, y: 0 };
  if (key === "ArrowRight") return { x: step, y: 0 };
  if (key === "ArrowUp") return { x: 0, y: -step };
  if (key === "ArrowDown") return { x: 0, y: step };
  return null;
}

/**
 * The top-left corner of the panel: above the button when it fits there, else below, always inside the viewport.
 * When neither side has room the panel covers the button.
 */
export function placePanel(orb: TPosition, viewport: TViewport): { left: number; top: number } {
  const width = Math.min(PANEL.width, viewport.width - PANEL.widthInset);
  const height = Math.min(PANEL.height, viewport.height - PANEL.heightInset);
  // grow away from the nearer side edge
  const left = orb.x + ORB_SIZE / 2 > viewport.width / 2 ? orb.x + ORB_SIZE - width : orb.x;
  const above = orb.y - GAP - height;
  const below = orb.y + ORB_SIZE + GAP;
  const top = above >= GAP || below + height > viewport.height - GAP ? above : below;
  return {
    left: clamp(left, GAP, viewport.width - GAP - width),
    top: clamp(top, GAP, viewport.height - GAP - height),
  };
}
