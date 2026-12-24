// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Masthead } from "../src/sections/Masthead";
import { valsOf } from "./helpers";

let host: HTMLElement;
let root: Root;
const button = () => host.querySelector<HTMLButtonElement>(".burger")!;
const link = (href: string) => host.querySelector<HTMLAnchorElement>(`nav a[href="${href}"]`)!;
const isOpen = () => {
  const open = host.querySelector("nav")!.classList.contains("open");
  expect(button().getAttribute("aria-expanded")).toBe(String(open));
  return open;
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root.render(<Masthead v={valsOf("fa", "software")} />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("menu button", () => {
  it("has a name, controls the menu and toggles it", () => {
    expect(button().getAttribute("aria-label")).toBe("منو");
    expect(button().getAttribute("aria-controls")).toBe(host.querySelector("nav")!.id);
    expect(isOpen()).toBe(false);
    act(() => button().click());
    expect(isOpen()).toBe(true);
    act(() => button().click());
    expect(isOpen()).toBe(false);
  });

  it("offers log-in and sign-up in the menu", () => {
    expect(link("http://localhost:3000/").textContent).toBe("ورود");
    expect(link("http://localhost:3000/sign-up")).toBeTruthy();
  });

  it("closes after a link is chosen", () => {
    act(() => button().click());
    act(() => link("#cost").click());
    expect(isOpen()).toBe(false);
  });

  it("closes on Escape and gives focus back to the button", () => {
    act(() => button().click());
    act(() => link("#cost").focus());
    act(() => void link("#cost").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(button());
  });

  it("closes on a press outside, not on one inside", () => {
    act(() => button().click());
    act(() => void host.querySelector("nav")!.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(isOpen()).toBe(true);
    act(() => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(isOpen()).toBe(false);
  });

  it("closes when focus moves on to the page", () => {
    const next = document.body.appendChild(document.createElement("button"));
    act(() => button().click());
    act(() => link("#cost").focus());
    expect(isOpen()).toBe(true);
    act(() => next.focus());
    expect(isOpen()).toBe(false);
    next.remove();
  });
});
