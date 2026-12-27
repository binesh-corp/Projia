/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssistantDock } from "./dock";

vi.mock("swr", () => ({ default: () => ({ data: { enabled: true }, mutate: () => Promise.resolve() }) }));
vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("./panel", () => ({ AssistantPanel: () => <div role="dialog" /> }));
vi.mock("./shared", () => ({ aiAssistantService: {} }));

const saved = () => window.localStorage.getItem("projia.assistant-dock.position");

function setup() {
  render(<AssistantDock workspaceSlug="ws" />);
  const orb = screen.getByRole("button", { name: "assistant.title" });
  orb.setPointerCapture = () => {};
  return orb;
}

const pointer = (orb: HTMLElement, type: "pointerDown" | "pointerMove" | "pointerUp", x: number, y: number) => {
  const event = new MouseEvent(type.toLowerCase(), { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.assign(event, { pointerId: 1, isPrimary: true });
  fireEvent(orb, event);
};

describe("assistant dock", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(cleanup);

  it("opens on a click that barely moves and saves nothing", () => {
    const orb = setup();
    pointer(orb, "pointerDown", 10, 10);
    pointer(orb, "pointerMove", 13, 10);
    pointer(orb, "pointerUp", 13, 10);
    fireEvent.click(orb, { detail: 1 });
    expect(screen.queryByRole("dialog")).not.toBeNull();
    expect(saved()).toBeNull();
  });

  it("moves and saves on a drag without opening, then still opens from the keyboard", () => {
    const orb = setup();
    pointer(orb, "pointerDown", 10, 10);
    pointer(orb, "pointerMove", 110, 60);
    pointer(orb, "pointerUp", 110, 60);
    fireEvent.click(orb, { detail: 1 });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(saved()).toBe('{"x":100,"y":50}');
    expect(orb.style.left).toBe("100px");
    fireEvent.click(orb, { detail: 0 });
    expect(screen.queryByRole("dialog")).not.toBeNull();
  });

  it("moves by arrow keys and stays inside the viewport after a resize", () => {
    window.localStorage.setItem("projia.assistant-dock.position", '{"x":5000,"y":100}');
    const orb = setup();
    expect(orb.style.left).toBe(`${window.innerWidth - 48}px`);
    fireEvent.keyDown(orb, { key: "ArrowDown", shiftKey: true });
    expect(saved()).toBe(`{"x":${window.innerWidth - 48},"y":164}`);
    const width = window.innerWidth;
    window.innerWidth = 375;
    fireEvent(window, new Event("resize"));
    expect(saved()).toBe('{"x":327,"y":164}');
    window.innerWidth = width;
  });
});
