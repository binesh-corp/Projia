// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALES } from "../src/entry-server";
import { Landing, SCENES, type SceneKey } from "../src/Landing";

let onSee: IntersectionObserverCallback;
let onSize: ResizeObserverCallback;
let reduced = false;
let root: Root;
let page: Landing;
let host: HTMLElement;
const observers = { disconnected: 0 };

class FakeObserver {
  observe() {}
  disconnect() {
    observers.disconnected++;
  }
}
class FakeIntersection extends FakeObserver {
  constructor(callback: IntersectionObserverCallback) {
    super();
    onSee = callback;
  }
}
class FakeResize extends FakeObserver {
  constructor(callback: ResizeObserverCallback) {
    super();
    onSize = callback;
  }
}

/** Tells the page how much of a scene is on screen. */
const see = (k: SceneKey, ratio: number) =>
  act(() => {
    const target = host.querySelector(`[data-scene=${k}]`);
    const entry = { target, isIntersecting: ratio > 0, intersectionRatio: ratio, intersectionRect: { height: 0 } };
    onSee([entry as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
  });
/* Small moves, so React applies each step before the next one, as it does in a browser. */
const wait = (ms: number) => {
  for (let left = ms; left > 0; left -= 100) act(() => vi.advanceTimersByTime(Math.min(left, 100)));
};
const click = (el: Element | null | undefined) => act(() => (el as HTMLElement).click());
const motion = () => host.querySelector(".mo");
const at = (k: SceneKey) => page.state.s[k];
const last = (k: SceneKey) => SCENES[k].n - 1;

function mount() {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root.render(<Landing startLanguage="en" locale={LOCALES.en} ref={(el) => void (el && (page = el))} />));
  /* jsdom has no scrolling. */
  (host.querySelector(".strip .wrap") as HTMLElement).scrollTo = () => {};
}

beforeEach(() => {
  /* Only intervals: the page has no other timer, and React keeps its own. */
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("IntersectionObserver", FakeIntersection);
  vi.stubGlobal("ResizeObserver", FakeResize);
  vi.stubGlobal("matchMedia", () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }));
  reduced = false;
  observers.disconnected = 0;
  mount();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("scenes", () => {
  it("resets a scene as it enters, plays it once and leaves it finished", () => {
    see("attr", 0.1);
    expect(at("attr")).toBe(0);
    wait(SCENES.attr.ms * 3);
    expect(at("attr")).toBe(0);
    see("attr", 0.6);
    wait(SCENES.attr.ms * 3);
    expect(at("attr")).toBe(3);
    wait(SCENES.attr.ms * 30);
    expect(at("attr")).toBe(last("attr"));
    see("attr", 0);
    see("attr", 0.6);
    wait(SCENES.attr.ms * 3);
    expect(at("attr")).toBe(last("attr"));
  });

  it("stops a scene that leaves the screen", () => {
    see("attr", 0.6);
    wait(SCENES.attr.ms * 2);
    see("attr", 0);
    wait(SCENES.attr.ms * 5);
    expect(at("attr")).toBe(2);
  });

  it("loops only the hero", () => {
    see("hero", 0.6);
    wait(SCENES.hero.ms * 6);
    expect(at("hero")).toBe(1);
  });

  it("removes the AI panel when another view is picked", () => {
    expect(host.querySelector("[data-stage=hero] .ask")).not.toBeNull();
    click(host.querySelectorAll("[data-scene=hero] .tab")[1]);
    expect(host.querySelector("[data-stage=hero] .ask")).toBeNull();
  });
});

describe("pause and play", () => {
  it("keeps the step on pause and moves on at once on play", () => {
    see("attr", 0.6);
    wait(SCENES.attr.ms * 4);
    expect(motion()?.textContent).toBe("Pause motion");
    click(motion());
    expect(motion()?.textContent).toBe("Play motion");
    wait(SCENES.attr.ms * 5);
    expect(at("attr")).toBe(4);
    click(motion());
    expect(at("attr")).toBe(5);
    wait(SCENES.attr.ms);
    expect(at("attr")).toBe(6);
  });

  it("puts scenes out of view in their finished state on pause", () => {
    see("roll", 0.6);
    wait(SCENES.roll.ms * 2);
    see("roll", 0);
    see("attr", 0.6);
    click(motion());
    expect(at("roll")).toBe(last("roll"));
    expect(at("attr")).toBe(0);
  });

  it("starts finished scenes again from zero", () => {
    see("attr", 0.6);
    wait(SCENES.attr.ms * 30);
    expect(motion()?.textContent).toBe("Play motion");
    click(motion());
    expect(at("attr")).toBe(0);
    wait(SCENES.attr.ms);
    expect(at("attr")).toBe(1);
  });

  it("offers Play after a hero view is picked by hand", () => {
    see("hero", 0.6);
    expect(motion()?.textContent).toBe("Pause motion");
    click(host.querySelectorAll("[data-scene=hero] .tab")[2]);
    expect(motion()?.textContent).toBe("Play motion");
    wait(SCENES.hero.ms * 3);
    expect(at("hero")).toBe(2);
    click(motion());
    expect(at("hero")).toBe(3);
  });
});

describe("the motion button", () => {
  it("still says Pause when a moving scene is started again", () => {
    see("attr", 0.6);
    wait(SCENES.attr.ms * 2);
    click(host.querySelector("[data-scene=attr] .again"));
    expect(motion()?.textContent).toBe("Pause motion");
    wait(SCENES.attr.ms);
    expect(at("attr")).toBe(1);
  });
});

describe("narrow layout", () => {
  const resize = (width: number) => {
    const target = host.querySelector("[data-stage=hero]");
    onSize([{ target, contentRect: { width } } as unknown as ResizeObserverEntry], {} as ResizeObserver);
  };
  const isNarrow = () => host.querySelector("[data-stage=hero]")?.classList.contains("nar");

  it("follows the width of the stage", () => {
    act(() => resize(619));
    expect(isNarrow()).toBe(true);
    act(() => resize(620));
    expect(isNarrow()).toBe(false);
  });

  it("keeps the last width when two arrive before the page draws", () => {
    act(() => {
      resize(300);
      resize(1000);
    });
    expect(isNarrow()).toBe(false);
  });
});

describe("sliders", () => {
  const drag = (el: HTMLInputElement, value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });

  it("ends the automatic run, and a new team clears the value set by hand", () => {
    see("cost", 0.6);
    wait(SCENES.cost.ms * 3);
    drag(host.querySelector("[data-scene=cost] input") as HTMLInputElement, "20");
    wait(SCENES.cost.ms * 5);
    expect(at("cost")).toBe(3);
    expect(page.state.hours).toBe(20);
    click(host.querySelectorAll(".tm")[4]);
    expect(page.state).toMatchObject({ team: "consulting", hours: null, extra: null });
  });
});

describe("reduced motion", () => {
  it("starts nothing and shows every scene finished", () => {
    act(() => root.unmount());
    host.remove();
    reduced = true;
    mount();
    for (const k of Object.keys(SCENES) as SceneKey[]) see(k, 0.6);
    wait(20_000);
    for (const k of Object.keys(SCENES) as SceneKey[]) expect(at(k)).toBe(k === "hero" ? 0 : last(k));
    expect(vi.getTimerCount()).toBe(0);
  });
});

it("clears every timer and observer on unmount", () => {
  see("hero", 0.6);
  see("attr", 0.6);
  act(() => root.unmount());
  expect(vi.getTimerCount()).toBe(0);
  expect(observers.disconnected).toBe(2);
});
