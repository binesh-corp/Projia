/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = readFileSync(path.resolve(process.cwd(), "public/sw.js"), "utf8");
const ORIGIN = "https://projia.example";

/** Runs the real worker file against a stand-in for the worker's global scope. */
const start = (windows: { url: string; focus: () => void }[] = []) => {
  const handlers: Record<string, (event: unknown) => void> = {};
  const scope = {
    location: { origin: ORIGIN },
    skipWaiting: vi.fn(),
    registration: { showNotification: vi.fn(async () => undefined) },
    clients: { claim: vi.fn(), matchAll: vi.fn(async () => windows), openWindow: vi.fn(async () => undefined) },
    addEventListener: (name: string, handler: (event: unknown) => void) => (handlers[name] = handler),
  };
  const caches = { keys: vi.fn(async () => ["old-pages"]), delete: vi.fn(async () => true) };
  // oxlint-disable-next-line no-new-func, no-implied-eval
  new Function("self", "caches", source)(scope, caches);
  const fire = async (name: string, event: Record<string, unknown>) => {
    let work: unknown;
    handlers[name]({ ...event, waitUntil: (promise: unknown) => (work = promise) });
    await work;
  };
  return { scope, caches, fire };
};

const click = (url?: string) => ({ notification: { close: vi.fn(), data: { url } } });

describe("the service worker", () => {
  let worker: ReturnType<typeof start>;
  beforeEach(() => {
    worker = start();
  });

  it("shows what the server sent", async () => {
    const payload = { title: "WEB-7: Login", body: "سلام", url: "/acme/browse/WEB-7/", tag: "work-item:1", dir: "rtl" };
    await worker.fire("push", { data: { json: () => payload } });

    expect(worker.scope.registration.showNotification).toHaveBeenCalledWith(
      "WEB-7: Login",
      expect.objectContaining({ body: "سلام", tag: "work-item:1", dir: "rtl", data: { url: "/acme/browse/WEB-7/" } })
    );
  });

  it.each([
    ["no data", undefined],
    ["data that is not JSON", { json: () => JSON.parse("{") }],
  ])("still shows something for %s", async (_, data) => {
    await worker.fire("push", { data });

    expect(worker.scope.registration.showNotification).toHaveBeenCalledWith("Projia", expect.anything());
  });

  it("opens the page of the notification", async () => {
    await worker.fire("notificationclick", click("/acme/chat/1/"));

    expect(worker.scope.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/acme/chat/1/`);
  });

  it("goes back to the page when it is already open, and leaves other tabs alone", async () => {
    const other = { url: `${ORIGIN}/acme/`, focus: vi.fn() };
    const same = { url: `${ORIGIN}/acme/chat/1/?x=1`, focus: vi.fn() };
    worker = start([other, same]);

    await worker.fire("notificationclick", click("/acme/chat/1/"));

    expect(same.focus).toHaveBeenCalled();
    expect(other.focus).not.toHaveBeenCalled();
    expect(worker.scope.clients.openWindow).not.toHaveBeenCalled();
  });

  it.each(["https://evil.example/", "//evil.example/x", "http://["])("never opens another site: %s", async (url) => {
    await worker.fire("notificationclick", click(url));

    expect(worker.scope.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`);
  });

  it("drops the pages an earlier worker kept", async () => {
    await worker.fire("activate", {});

    expect(worker.caches.delete).toHaveBeenCalledWith("old-pages");
  });
});
