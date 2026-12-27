/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { broadcastPath, HEARTBEAT_MS, presenterPath, startHeartbeat } from "./presence.helpers";
import { PresenceStore } from "./presence.store";

describe("PresenceStore", () => {
  it("replaces who is online with each snapshot", () => {
    const store = new PresenceStore();
    store.applyEvent({ type: "presence.snapshot", project_id: "p1", online: ["a", "b"] });
    store.applyEvent({ type: "presence.snapshot", project_id: "p1", online: ["b"] });

    expect(store.onlineIn("p1")).toEqual(["b"]);
    expect(store.onlineIn("p2")).toEqual([]);
  });

  it("adds and removes one person on a change, without repeats", () => {
    const store = new PresenceStore();
    store.applyEvent({ type: "presence.changed", project_id: "p1", user_id: "a", status: "online" });
    store.applyEvent({ type: "presence.changed", project_id: "p1", user_id: "a", status: "online" });
    store.applyEvent({ type: "presence.changed", project_id: "p1", user_id: "b", status: "online" });
    store.applyEvent({ type: "presence.changed", project_id: "p1", user_id: "a", status: "offline" });

    expect(store.onlineIn("p1")).toEqual(["b"]);
  });

  it("remembers who broadcasts until it stops", () => {
    const store = new PresenceStore();
    store.applyEvent({ type: "spotlight.started", project_id: "p1", user_id: "a", data: {} });
    expect(store.spotlightIn("p1")).toEqual({ user_id: "a", data: {} });

    store.applyEvent({ type: "spotlight.stopped", project_id: "p1", user_id: "a" });
    expect(store.spotlightIn("p1")).toBeNull();
  });

  it("keeps the presenter's latest path, and nobody else's", () => {
    const store = new PresenceStore();
    store.applyEvent({ type: "spotlight.path", project_id: "p1", user_id: "a", path: "/x" });
    expect(store.spotlightIn("p1")).toBeNull();

    store.applyEvent({ type: "spotlight.started", project_id: "p1", user_id: "a", data: {} });
    store.applyEvent({ type: "spotlight.path", project_id: "p1", user_id: "a", path: "/one" });
    store.applyEvent({ type: "spotlight.path", project_id: "p1", user_id: "a", path: "/two" });
    store.applyEvent({ type: "spotlight.path", project_id: "p1", user_id: "b", path: "/three" });

    expect(store.spotlightIn("p1")).toEqual({ user_id: "a", data: { path: "/two" } });
  });

  it("takes the spotlight state sent with each heartbeat", () => {
    const store = new PresenceStore();
    store.applyEvent({ type: "spotlight.state", project_id: "p1", broadcasting: { user_id: "a", data: {} } });
    expect(store.spotlightIn("p1")?.user_id).toBe("a");

    store.applyEvent({ type: "spotlight.state", project_id: "p1", broadcasting: null });
    expect(store.spotlightIn("p1")).toBeNull();
  });

  it("forgets a project that rejects the heartbeat, and everything on reset", () => {
    const store = new PresenceStore();
    store.applyEvent({ type: "presence.snapshot", project_id: "p1", online: ["a"] });
    store.applyEvent({ type: "presence.snapshot", project_id: "p2", online: ["a"] });
    store.applyEvent({ type: "presence.rejected", project_id: "p1" });
    expect(store.onlineIn("p1")).toEqual([]);
    expect(store.onlineIn("p2")).toEqual(["a"]);

    store.reset();
    expect(store.onlineIn("p2")).toEqual([]);
  });
});

describe("startHeartbeat", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("beats at once, then every 30 seconds, until stopped", () => {
    const beat = vi.fn();
    const stop = startHeartbeat(beat);
    expect(HEARTBEAT_MS).toBe(30_000);
    expect(beat).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(HEARTBEAT_MS - 1);
    expect(beat).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(beat).toHaveBeenCalledTimes(2);

    stop();
    vi.advanceTimersByTime(HEARTBEAT_MS * 3);
    expect(beat).toHaveBeenCalledTimes(2);
  });
});

const spotlightWith = (path: unknown) => ({ user_id: "a", data: { path } });

describe("presenterPath", () => {
  it("follows only a path inside the same project", () => {
    expect(presenterPath(spotlightWith("/acme/projects/p1/issues/"), "acme", "p1")).toBe("/acme/projects/p1/issues/");
    expect(presenterPath(spotlightWith("/acme/projects/p2/issues/"), "acme", "p1")).toBeUndefined();
    expect(presenterPath(spotlightWith("/acme/projects/p1/../p2/"), "acme", "p1")).toBeUndefined();
    expect(presenterPath(spotlightWith("https://evil.example"), "acme", "p1")).toBeUndefined();
    expect(presenterPath(spotlightWith(undefined), "acme", "p1")).toBeUndefined();
    expect(presenterPath(null, "acme", "p1")).toBeUndefined();
  });
});

describe("broadcastPath", () => {
  it("shares only a page inside the same project", () => {
    expect(broadcastPath("/acme/projects/p1/issues/", "acme", "p1")).toBe("/acme/projects/p1/issues/");
    expect(broadcastPath("/acme/projects/p2/issues/", "acme", "p1")).toBeUndefined();
    expect(broadcastPath("/acme/projects/p1/%2e%2E/p2/", "acme", "p1")).toBeUndefined();
    expect(broadcastPath(`/acme/projects/p1/${"a".repeat(600)}`, "acme", "p1")).toBeUndefined();
    expect(broadcastPath("/acme/settings/", "acme", "p1")).toBeUndefined();
  });
});

describe("follow", () => {
  it("is on until the viewer leaves it, survives a reconnect, and ends with the broadcast", () => {
    const store = new PresenceStore();
    expect(store.isFollowing("p1")).toBe(true);

    store.unfollow("p1");
    store.reset();
    expect(store.isFollowing("p1")).toBe(false);

    store.applyEvent({ type: "spotlight.stopped", project_id: "p1", user_id: "a" });
    expect(store.isFollowing("p1")).toBe(true);

    store.unfollow("p1");
    store.applyEvent({ type: "spotlight.state", project_id: "p1", broadcasting: null });
    expect(store.isFollowing("p1")).toBe(true);
  });
});
