/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const service = { config: vi.fn(), register: vi.fn(), remove: vi.fn() };
vi.mock("@/services/push.service", () => ({
  PushService: class {
    config = service.config;
    register = service.register;
    remove = service.remove;
  },
}));

const { forgetPushOnSignOut, isPushOn, syncPush, turnPushOff, turnPushOn } = await import("./push");

const KEY = "AQID"; // the bytes 1, 2, 3
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/1";

/** A browser whose push manager keeps at most one subscription, like a real one. */
const makeBrowser = (permission: NotificationPermission = "default") => {
  let current: unknown = null;
  const make = (key: ArrayBuffer) => ({
    endpoint: ENDPOINT,
    options: { applicationServerKey: key },
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn(async () => {
      current = null;
      return true;
    }),
  });
  const pushManager = {
    getSubscription: vi.fn(async () => current),
    subscribe: vi.fn(async ({ applicationServerKey }: { applicationServerKey: Uint8Array }) => {
      current = make(new Uint8Array(applicationServerKey).buffer);
      return current;
    }),
  };
  const registration = { pushManager };
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: vi.fn(async () => registration),
      getRegistration: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
    },
  });
  const notification = {
    permission,
    requestPermission: vi.fn(async () => {
      if (notification.permission === "default") notification.permission = "granted";
      return notification.permission;
    }),
  };
  vi.stubGlobal("Notification", notification);
  vi.stubGlobal("PushManager", vi.fn());
  return pushManager;
};

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  service.config.mockResolvedValue({ enabled: true, public_key: KEY });
});

describe("push on this device", () => {
  it("registers the device once the person allows it", async () => {
    makeBrowser();

    expect(await turnPushOn(KEY, "sara")).toBe("granted");

    expect(service.register).toHaveBeenCalledWith({ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } });
    expect(await isPushOn("sara")).toBe(true);
    expect(await isPushOn("ali")).toBe(false);
  });

  it("does nothing when the person refuses", async () => {
    const browser = makeBrowser("denied");

    expect(await turnPushOn(KEY, "sara")).toBe("denied");

    expect(browser.subscribe).not.toHaveBeenCalled();
    expect(await isPushOn("sara")).toBe(false);
  });

  it("is not on when the server did not take the device", async () => {
    makeBrowser();
    service.register.mockRejectedValue(new Error("offline"));

    await expect(turnPushOn(KEY, "sara")).rejects.toThrow("offline");

    expect(await isPushOn("sara")).toBe(false);
  });

  it("goes off in the browser even when the server cannot be reached", async () => {
    const browser = makeBrowser();
    await turnPushOn(KEY, "sara");
    service.remove.mockRejectedValue(new Error("offline"));

    await expect(turnPushOff()).rejects.toThrow("offline");

    expect(await browser.getSubscription()).toBeNull();
    expect(await isPushOn("sara")).toBe(false);
  });

  it("renews the subscription on load, and makes a new one when the server's key changed", async () => {
    const browser = makeBrowser();
    await turnPushOn(KEY, "sara");
    await syncPush("sara");
    expect(browser.subscribe).toHaveBeenCalledTimes(1);
    expect(service.register).toHaveBeenCalledTimes(2);

    service.config.mockResolvedValue({ enabled: true, public_key: "BAUG" });
    await syncPush("sara");

    expect(browser.subscribe).toHaveBeenCalledTimes(2);
  });

  it("cancels what another account left on the device", async () => {
    const browser = makeBrowser();
    await turnPushOn(KEY, "sara");

    await syncPush("ali");

    expect(await browser.getSubscription()).toBeNull();
    expect(service.register).toHaveBeenCalledTimes(1);
  });

  it("asks nothing of the server for someone who never turned it on", async () => {
    makeBrowser();

    await syncPush("sara");

    expect(service.config).not.toHaveBeenCalled();
  });

  it("is cancelled on sign-out, and a stuck browser does not hold signing out", async () => {
    const browser = makeBrowser();
    await turnPushOn(KEY, "sara");
    await forgetPushOnSignOut();
    expect(await browser.getSubscription()).toBeNull();

    vi.useFakeTimers();
    browser.getSubscription.mockReturnValue(new Promise(() => undefined));
    const signOut = forgetPushOnSignOut();
    await vi.advanceTimersByTimeAsync(2000);
    await signOut;
    vi.useRealTimers();
  });
});
