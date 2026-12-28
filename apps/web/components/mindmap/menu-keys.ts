/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { NODE_COLORS } from "./colors";
import type { TKeyAction } from "./keyboard";

export type TMenuCommand =
  | { type: "color"; color: string }
  | { type: "action"; action: TKeyAction }
  | { type: "unbind" }
  | { type: "item"; id: "task" | "assign" | "link" }
  | { type: "slash" }
  | { type: "close" }
  | { type: "step"; step: 1 | -1 }
  | { type: "run" };

const ACTIONS: Record<string, TKeyAction> = {
  KeyC: "child",
  KeyS: "sibling",
  KeyU: "moveUp",
  KeyD: "moveDown",
  KeyX: "delete",
  Backspace: "delete",
  Delete: "delete",
};

/**
 * What a key means while the node menu is open. Letters and digits are read by key position (`code`), so the
 * shortcuts work with a Persian layout too.
 */
export function menuKeyCommand(e: {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
}): TMenuCommand | null {
  if (e.ctrlKey || e.metaKey) return null;
  if (e.key === "/") return { type: "slash" };
  if (e.key === "Escape") return { type: "close" };
  if (e.key === "Enter") return { type: "run" };
  if (e.key === "ArrowDown" || e.key === "ArrowRight") return { type: "step", step: 1 };
  if (e.key === "ArrowUp" || e.key === "ArrowLeft") return { type: "step", step: -1 };
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
  if (digit !== undefined) {
    if (digit === "0") return { type: "color", color: "" };
    const color = NODE_COLORS[Number(digit) - 1];
    return color ? { type: "color", color: color.key } : null;
  }
  if (e.code === "KeyM") return { type: "unbind" };
  if (e.code === "KeyT") return { type: "item", id: "task" };
  if (e.code === "KeyA") return { type: "item", id: "assign" };
  if (e.code === "KeyL") return { type: "item", id: "link" };
  const action = ACTIONS[e.code];
  return action ? { type: "action", action } : null;
}
