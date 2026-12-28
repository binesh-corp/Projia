/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export const MIN_SCALE = 0.3;
export const MAX_SCALE = 2;

export const clampScale = (scale: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/**
 * New scale after a wheel event: scroll up zooms in, down zooms out, always clamped. Proportional to the delta, so a
 * trackpad pinch (many small deltas) is smooth, and capped so that one mouse notch does not jump.
 */
export const wheelScale = (scale: number, deltaY: number): number =>
  clampScale(scale * Math.exp(-Math.max(-50, Math.min(50, deltaY)) * 0.006));
