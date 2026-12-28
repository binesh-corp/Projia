/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TMindmapNode } from "@plane/types";

export type TKeyAction =
  | "sibling"
  | "child"
  | "parent"
  | "firstChild"
  | "up"
  | "down"
  | "moveUp"
  | "moveDown"
  | "delete"
  | "task";

export type TKeyInput = {
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
  /** Physical key, so that letter shortcuts work with any keyboard layout. */
  code?: string;
};

export type TKeyContext = {
  value: string;
  caretStart: number;
  caretEnd: number;
  /** Writing direction of the node's text. */
  textRtl: boolean;
  /** Direction the map grows in. */
  direction: "ltr" | "rtl";
  isRoot: boolean;
  /** The text takes one visual line, so Up/Down have nowhere to go inside it. */
  singleLine: boolean;
};

/** What a key pressed inside a node means; null leaves it to the text field. */
export function nodeKeyAction(e: TKeyInput, ctx: TKeyContext): TKeyAction | null {
  if (e.isComposing || e.altKey) return null;
  const mod = e.metaKey || e.ctrlKey;
  if (!mod && e.shiftKey && e.code === "KeyT") return "task";
  if (e.key === "Backspace" || e.key === "Delete") {
    if (mod) return "delete";
    return ctx.value === "" ? "delete" : null;
  }
  if (mod) return null;
  if (e.key === "Enter") {
    if (e.shiftKey) return null;
    return ctx.isRoot ? "child" : "sibling";
  }
  if (e.key === "Tab") return e.shiftKey ? "parent" : "child";
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    const up = e.key === "ArrowUp";
    if (e.shiftKey) return up ? "moveUp" : "moveDown";
    const edge = up ? 0 : ctx.value.length;
    if (!ctx.singleLine && !(ctx.caretStart === edge && ctx.caretEnd === edge)) return null;
    return up ? "up" : "down";
  }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    if (e.shiftKey || ctx.caretStart !== ctx.caretEnd) return null;
    const right = e.key === "ArrowRight";
    // in rtl text the caret moves right toward the start
    const edge = right !== ctx.textRtl ? ctx.value.length : 0;
    if (ctx.caretStart !== edge) return null;
    return right === (ctx.direction === "ltr") ? "firstChild" : "parent";
  }
  return null;
}

const bySibling = (a: TMindmapNode, b: TMindmapNode): number =>
  a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const siblingsOf = (nodes: TMindmapNode[], parent: string | null): TMindmapNode[] =>
  nodes.filter((n) => n.parent_id === parent).sort(bySibling); // oxlint-disable-line no-array-sort -- sorts a copy

export const parentId = (nodes: TMindmapNode[], id: string): string | null =>
  nodes.find((n) => n.id === id)?.parent_id ?? null;

export const firstChildId = (nodes: TMindmapNode[], id: string): string | null => siblingsOf(nodes, id)[0]?.id ?? null;

/** The nearest node above (-1) or below (1) in the same column. */
export function verticalNeighbor(
  positions: Record<string, { x: number; y: number }>,
  id: string,
  step: -1 | 1
): string | null {
  const from = positions[id];
  if (!from) return null;
  let best: string | null = null;
  let distance = Infinity;
  for (const [other, p] of Object.entries(positions)) {
    const d = (p.y - from.y) * step;
    if (other === id || p.x !== from.x || d <= 0 || d >= distance) continue;
    best = other;
    distance = d;
  }
  return best;
}

/** New positions after moving a node one step among its siblings; empty at either end. */
export function reorderSiblings(nodes: TMindmapNode[], id: string, step: -1 | 1): { id: string; position: number }[] {
  const node = nodes.find((n) => n.id === id);
  if (!node) return [];
  const order = siblingsOf(nodes, node.parent_id);
  const from = order.findIndex((n) => n.id === id);
  const to = from + step;
  if (to < 0 || to >= order.length) return [];
  [order[from], order[to]] = [order[to], order[from]];
  return order.flatMap((n, position) => (n.position === position ? [] : [{ id: n.id, position }]));
}

export function focusAfterDelete(nodes: TMindmapNode[], id: string): string | null {
  const node = nodes.find((n) => n.id === id);
  if (!node) return null;
  const order = siblingsOf(nodes, node.parent_id);
  const at = order.findIndex((n) => n.id === id);
  return (order[at - 1] ?? order[at + 1])?.id ?? node.parent_id;
}

export function subtreeSize(nodes: TMindmapNode[], id: string): number {
  return siblingsOf(nodes, id).reduce((sum, child) => sum + 1 + subtreeSize(nodes, child.id), 0);
}
