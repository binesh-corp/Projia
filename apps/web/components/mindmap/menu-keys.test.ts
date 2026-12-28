/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { menuKeyCommand } from "./menu-keys";

const press = (key: string, code: string, mods: { ctrlKey?: boolean; metaKey?: boolean } = {}) => ({
  key,
  code,
  ctrlKey: false,
  metaKey: false,
  ...mods,
});

describe("menuKeyCommand", () => {
  it("writes a slash on a second slash", () => {
    expect(menuKeyCommand(press("/", "Slash"))).toEqual({ type: "slash" });
  });
  it("picks a colour by digit, 0 for none", () => {
    expect(menuKeyCommand(press("1", "Digit1"))).toEqual({ type: "color", color: "red" });
    expect(menuKeyCommand(press("0", "Digit0"))).toEqual({ type: "color", color: "" });
    expect(menuKeyCommand(press("9", "Digit9"))).toBeNull();
  });
  it("reads letters by key position, so a Persian layout works too", () => {
    expect(menuKeyCommand(press("ز", "KeyC"))).toEqual({ type: "action", action: "child" });
    expect(menuKeyCommand(press("س", "KeyS"))).toEqual({ type: "action", action: "sibling" });
    expect(menuKeyCommand(press("u", "KeyU"))).toEqual({ type: "action", action: "moveUp" });
    expect(menuKeyCommand(press("d", "KeyD"))).toEqual({ type: "action", action: "moveDown" });
    expect(menuKeyCommand(press("x", "KeyX"))).toEqual({ type: "action", action: "delete" });
    expect(menuKeyCommand(press("m", "KeyM"))).toEqual({ type: "unbind" });
  });
  it("closes on Escape and moves with arrows and Enter", () => {
    expect(menuKeyCommand(press("Escape", "Escape"))).toEqual({ type: "close" });
    expect(menuKeyCommand(press("ArrowDown", "ArrowDown"))).toEqual({ type: "step", step: 1 });
    expect(menuKeyCommand(press("Enter", "Enter"))).toEqual({ type: "run" });
  });
  it("leaves browser shortcuts alone", () => {
    expect(menuKeyCommand(press("c", "KeyC", { metaKey: true }))).toBeNull();
  });
});
