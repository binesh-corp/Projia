/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Palette of node colours; the key is what the API stores. Order gives the digit shortcuts 1 to 7. */
export const NODE_COLORS = [
  { key: "red", hex: "#e5484d" },
  { key: "orange", hex: "#f76b15" },
  { key: "yellow", hex: "#d9a400" },
  { key: "green", hex: "#30a46c" },
  { key: "blue", hex: "#3e63dd" },
  { key: "purple", hex: "#8e4ec6" },
  { key: "pink", hex: "#d6409f" },
] as const;

export const colorHex = (key: string | undefined): string | undefined => NODE_COLORS.find((c) => c.key === key)?.hex;
