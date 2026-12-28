/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TPushStatus } from "@/hooks/use-push-notifications";

const push = { status: "hidden" as TPushStatus, isOn: false as boolean | undefined, isBusy: false, change: vi.fn() };

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "sara" } }) }));
vi.mock("@/hooks/use-push-notifications", () => ({ usePushNotifications: () => push }));
vi.mock("@/lib/pwa/push", () => ({ syncPush: vi.fn(async () => undefined) }));

const { captureInstallEvent } = await import("@/lib/pwa/install");
const { MobileAppCard } = await import("./mobile-app-card");

const AGENTS = {
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/130 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15",
  desktop: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36",
};

const setDevice = (device: keyof typeof AGENTS, { installed = false } = {}) => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(AGENTS[device]);
  Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: device === "desktop" ? 0 : 5 });
  vi.stubGlobal("matchMedia", () => ({ matches: installed }));
};

const offerInstall = (outcome: "accepted" | "dismissed" = "accepted") => {
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: vi.fn(async () => undefined),
    userChoice: Promise.resolve({ outcome }),
  });
  act(() => void window.dispatchEvent(event));
  return event;
};

const tap = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

captureInstallEvent();

beforeEach(() => {
  localStorage.clear();
  Object.assign(push, { status: "hidden", isOn: false, change: vi.fn() });
});

afterEach(() => {
  cleanup();
  act(() => void window.dispatchEvent(new Event("appinstalled")));
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the install card", () => {
  it("installs through the browser on Android, once the browser offers it", async () => {
    setDevice("android");
    render(<MobileAppCard />);
    expect(screen.queryByText("pwa.install_title")).toBeNull();

    const offer = offerInstall();
    await tap("pwa.install");

    expect(offer.defaultPrevented).toBe(true);
    expect(offer.prompt).toHaveBeenCalled();
    expect(screen.queryByText("pwa.install_title")).toBeNull();
  });

  it.each(["iphone", "ipad"] as const)("gives the steps on an %s, which has no install button", (device) => {
    setDevice(device);
    render(<MobileAppCard />);

    expect(screen.getByText("pwa.install_ios_steps")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "pwa.install" })).toBeNull();
  });

  it("stays away for 30 days after Later", async () => {
    setDevice("iphone");
    const view = render(<MobileAppCard />);
    await tap("pwa.later");
    expect(screen.queryByText("pwa.install_title")).toBeNull();
    view.unmount();

    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 29 * day);
    render(<MobileAppCard />).unmount();
    expect(screen.queryByText("pwa.install_title")).toBeNull();

    clock.mockReturnValue(now + 31 * day);
    render(<MobileAppCard />);
    expect(screen.getByText("pwa.install_title")).toBeTruthy();
  });

  it("does not come back when the browser's own dialog was refused", async () => {
    setDevice("android");
    render(<MobileAppCard />);
    offerInstall("dismissed");
    await tap("pwa.install");
    offerInstall();

    expect(screen.queryByText("pwa.install_title")).toBeNull();
  });

  it("is not shown on a desktop, and leaves the browser's own offer alone", () => {
    setDevice("desktop");
    render(<MobileAppCard />);

    expect(offerInstall().defaultPrevented).toBe(false);
    expect(screen.queryByText("pwa.install_title")).toBeNull();
  });

  it("is not shown in the installed app", () => {
    setDevice("iphone", { installed: true });
    const { container } = render(<MobileAppCard />);

    expect(container.innerHTML).toBe("");
  });
});

describe("the notification card", () => {
  it("asks once Projia is installed", async () => {
    setDevice("iphone", { installed: true });
    push.status = "ready";
    render(<MobileAppCard />);

    await tap("pwa.push_turn_on");

    expect(push.change).toHaveBeenCalledWith(true);
  });

  it.each<[string, TPushStatus, boolean | undefined]>([
    ["it is already on", "ready", true],
    ["that is not known yet", "ready", undefined],
    ["the person refused", "blocked", false],
    ["the plan or the server has no push", "hidden", false],
  ])("does not ask when %s", (_, status, isOn) => {
    setDevice("android", { installed: true });
    Object.assign(push, { status, isOn });
    const { container } = render(<MobileAppCard />);

    expect(container.innerHTML).toBe("");
  });

  it("stays away after Later", async () => {
    setDevice("android", { installed: true });
    push.status = "ready";
    render(<MobileAppCard />);
    await tap("pwa.later");
    cleanup();
    render(<MobileAppCard />);

    expect(screen.queryByText("pwa.push_card_title")).toBeNull();
  });
});
