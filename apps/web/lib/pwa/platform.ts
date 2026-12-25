/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TMobilePlatform = "ios" | "android";

/** The phone or tablet this page is on, or null on a desktop. */
export const getMobilePlatform = (): TMobilePlatform | null => {
  const { userAgent, maxTouchPoints } = window.navigator;
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  // an iPad introduces itself as a Mac
  if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  return null;
};

/** Whether the page runs as an installed app and not in a browser tab. */
export const isInstalledApp = (): boolean =>
  window.matchMedia?.("(display-mode: standalone)").matches === true ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
