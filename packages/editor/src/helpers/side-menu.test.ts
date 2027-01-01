/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { hideOwnSideMenu } from "./side-menu";

const editor = () => {
  const container = document.body.appendChild(document.createElement("div"));
  const menu = container.appendChild(document.createElement("div"));
  menu.id = "editor-side-menu";
  return { container, menu };
};

describe("hideOwnSideMenu", () => {
  it("hides the handle of the editor that was left, not the first one on the page", () => {
    const first = editor();
    const second = editor();

    hideOwnSideMenu(second.container);

    expect(second.menu.classList.contains("side-menu-hidden")).toBe(true);
    expect(first.menu.classList.contains("side-menu-hidden")).toBe(false);
  });

  it("does nothing without a container or a handle", () => {
    expect(() => hideOwnSideMenu(null)).not.toThrow();
    expect(() => hideOwnSideMenu(document.createElement("div"))).not.toThrow();
  });
});
