/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import type { TMindmapNode } from "@plane/types";
import { nodeKeyAction, parentId, firstChildId, verticalNeighbor, reorderSiblings, focusAfterDelete } from "./keyboard";
import type { TKeyContext, TKeyInput } from "./keyboard";

const press = (key: string, mods: Partial<TKeyInput> = {}): TKeyInput => ({
  key,
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...mods,
});
const ctx = (over: Partial<TKeyContext> = {}): TKeyContext => ({
  value: "abc",
  caretStart: 3,
  caretEnd: 3,
  textRtl: false,
  direction: "ltr",
  isRoot: false,
  singleLine: true,
  ...over,
});
const node = (id: string, parent_id: string | null, position = 0): TMindmapNode => ({
  id,
  parent_id,
  position,
  text: id,
  module_id: null,
  module_unavailable: false,
  is_task: false,
  issue: null,
  issue_unavailable: false,
  assignee_ids: [],
});

describe("nodeKeyAction", () => {
  it("Enter makes a sibling, but a child on the root", () => {
    expect(nodeKeyAction(press("Enter"), ctx())).toBe("sibling");
    expect(nodeKeyAction(press("Enter"), ctx({ isRoot: true }))).toBe("child");
  });
  it("Shift+Enter is left to the textarea as a new line", () => {
    expect(nodeKeyAction(press("Enter", { shiftKey: true }), ctx())).toBeNull();
  });
  it("Tab makes a child and Shift+Tab goes back to the parent", () => {
    expect(nodeKeyAction(press("Tab"), ctx())).toBe("child");
    expect(nodeKeyAction(press("Tab", { shiftKey: true }), ctx())).toBe("parent");
  });
  it("Shift+Up/Down reorder the node", () => {
    expect(nodeKeyAction(press("ArrowUp", { shiftKey: true }), ctx())).toBe("moveUp");
    expect(nodeKeyAction(press("ArrowDown", { shiftKey: true }), ctx())).toBe("moveDown");
  });
  it("Backspace deletes only an empty node; with Cmd/Ctrl it always deletes", () => {
    expect(nodeKeyAction(press("Backspace"), ctx())).toBeNull();
    expect(nodeKeyAction(press("Backspace"), ctx({ value: "", caretStart: 0, caretEnd: 0 }))).toBe("delete");
    expect(nodeKeyAction(press("Backspace", { metaKey: true }), ctx())).toBe("delete");
    expect(nodeKeyAction(press("Delete", { ctrlKey: true }), ctx())).toBe("delete");
  });
  it("Up/Down move between nodes on a one-line node, and only from the text edge on a longer one", () => {
    expect(nodeKeyAction(press("ArrowUp"), ctx())).toBe("up");
    expect(nodeKeyAction(press("ArrowDown"), ctx())).toBe("down");
    const long = ctx({ singleLine: false, caretStart: 1, caretEnd: 1 });
    expect(nodeKeyAction(press("ArrowUp"), long)).toBeNull();
    expect(nodeKeyAction(press("ArrowDown"), long)).toBeNull();
    expect(nodeKeyAction(press("ArrowUp"), { ...long, caretStart: 0, caretEnd: 0 })).toBe("up");
  });
  it("Left/Right follow the direction of the map, from the text edge only", () => {
    expect(nodeKeyAction(press("ArrowRight"), ctx())).toBe("firstChild");
    expect(nodeKeyAction(press("ArrowRight"), ctx({ caretStart: 1, caretEnd: 1 }))).toBeNull();
    expect(nodeKeyAction(press("ArrowLeft"), ctx({ caretStart: 0, caretEnd: 0 }))).toBe("parent");
    // rtl map and rtl text: left goes to the child, and is the end of the text
    const rtl = ctx({ direction: "rtl", textRtl: true });
    expect(nodeKeyAction(press("ArrowLeft"), rtl)).toBe("firstChild");
    expect(nodeKeyAction(press("ArrowRight"), { ...rtl, caretStart: 0, caretEnd: 0 })).toBe("parent");
  });
  it("ignores keys while an input method is composing", () => {
    expect(nodeKeyAction(press("Enter", { isComposing: true }), ctx())).toBeNull();
  });
});

describe("tree moves", () => {
  const nodes = [node("r", null), node("b", "r", 1), node("a", "r", 0), node("c", "r", 2), node("a1", "a")];

  it("finds the parent and the first child", () => {
    expect(parentId(nodes, "a1")).toBe("a");
    expect(parentId(nodes, "r")).toBeNull();
    expect(firstChildId(nodes, "r")).toBe("a");
    expect(firstChildId(nodes, "c")).toBeNull();
  });
  it("moves up and down within a column", () => {
    const positions = { a: { x: 10, y: 0 }, b: { x: 10, y: 90 }, r: { x: 0, y: 45 } };
    expect(verticalNeighbor(positions, "a", 1)).toBe("b");
    expect(verticalNeighbor(positions, "b", -1)).toBe("a");
    expect(verticalNeighbor(positions, "a", -1)).toBeNull();
  });
  it("swaps a node with its sibling and reports only changed positions", () => {
    expect(reorderSiblings(nodes, "b", -1)).toEqual([
      { id: "b", position: 0 },
      { id: "a", position: 1 },
    ]);
    expect(reorderSiblings(nodes, "a", -1)).toEqual([]);
    expect(reorderSiblings(nodes, "c", 1)).toEqual([]);
  });
  it("focuses the previous sibling, else the next, else the parent after a delete", () => {
    expect(focusAfterDelete(nodes, "b")).toBe("a");
    expect(focusAfterDelete(nodes, "a")).toBe("b");
    expect(focusAfterDelete(nodes, "a1")).toBe("a");
  });
});

describe("Shift+T", () => {
  it("is read by the physical key, so a Persian layout works too", () => {
    const ctx = {
      value: "",
      caretStart: 0,
      caretEnd: 0,
      textRtl: true,
      direction: "rtl" as const,
      isRoot: false,
      singleLine: true,
    };
    const input = { key: "،", code: "KeyT", shiftKey: true, metaKey: false, ctrlKey: false, altKey: false };
    expect(nodeKeyAction(input, ctx)).toBe("task");
    expect(nodeKeyAction({ ...input, ctrlKey: true }, ctx)).toBeNull();
    expect(nodeKeyAction({ ...input, shiftKey: false }, ctx)).toBeNull();
  });
});
