/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FakeRedis, received, socket } from "./fake-redis";

const mocks = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/redis", () => ({ redisManager: { getClient: () => mocks.client } }));
vi.mock("@/env", () => ({ env: { API_BASE_URL: "http://api" } }));

const { heartbeat, onlineUsers, sweepPresence } = await import("@/chat/presence");
const { handleClientMessage } = await import("@/chat/session");
const { projectRooms } = await import("@/chat/rooms");

const WS = "11111111-1111-4111-8111-111111111111";
const PROJECT = "22222222-2222-4222-8222-222222222222";
const member = async () => true;
const stranger = async () => false;
const broken = async (): Promise<boolean> => Promise.reject(new Error("api down"));

describe("presence", () => {
  let redis: FakeRedis;

  beforeEach(() => {
    vi.useFakeTimers();
    redis = new FakeRedis();
    mocks.client = redis;
    projectRooms.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("rejects a heartbeat from a non-member and stores nothing", async () => {
    await expect(heartbeat("u1", PROJECT, WS, "project_page", stranger)).resolves.toBe(false);

    expect(await onlineUsers(WS, PROJECT)).toEqual([]);
    expect(redis.published).toEqual([]);
  });

  it("rejects a heartbeat when the membership check fails", async () => {
    await expect(heartbeat("u1", PROJECT, WS, "project_page", broken)).resolves.toBe(false);
  });

  it("rejects a malformed mode", async () => {
    await expect(heartbeat("u1", PROJECT, WS, "x".repeat(100), member)).resolves.toBe(false);
  });

  it("publishes coming online once, on the project's own channel", async () => {
    await heartbeat("u1", PROJECT, WS, "project_page", member);
    await heartbeat("u1", PROJECT, WS, "project_page", member);

    expect(redis.published).toEqual([
      {
        channel: `presence:events:${WS}:${PROJECT}`,
        message: { type: "presence.changed", project_id: PROJECT, user_id: "u1", status: "online" },
      },
    ]);
  });

  it("is offline after 60 seconds without a heartbeat, and says so once", async () => {
    await heartbeat("u1", PROJECT, WS, "project_page", member);
    vi.advanceTimersByTime(59_000);
    expect(await onlineUsers(WS, PROJECT)).toEqual(["u1"]);

    vi.advanceTimersByTime(2_000);
    expect(await onlineUsers(WS, PROJECT)).toEqual([]);
    await sweepPresence(WS, PROJECT);
    await sweepPresence(WS, PROJECT);

    expect(redis.published.filter(({ message }) => message.status === "offline")).toHaveLength(1);
  });

  describe("over the socket", () => {
    const beat = JSON.stringify({
      type: "presence.heartbeat",
      workspace_slug: "acme",
      workspace_id: WS,
      project_id: PROJECT,
      mode: "project_page",
    });

    it("subscribes a member and sends who is online and whether someone is broadcasting", async () => {
      const ws = socket();

      await handleClientMessage(ws, { userId: "u1", cookie: "s=1" }, beat, member);

      expect(projectRooms.has(WS, PROJECT, ws)).toBe(true);
      expect(received(ws)).toEqual([
        { type: "presence.snapshot", project_id: PROJECT, online: ["u1"] },
        { type: "spotlight.state", project_id: PROJECT, broadcasting: null },
      ]);
    });

    it("does not subscribe a non-member", async () => {
      const ws = socket();

      await handleClientMessage(ws, { userId: "u1", cookie: "s=1" }, beat, stranger);

      expect(projectRooms.has(WS, PROJECT, ws)).toBe(false);
      expect(received(ws)).toEqual([{ type: "presence.rejected", project_id: PROJECT }]);
    });

    it("drops the subscription once membership is gone", async () => {
      const ws = socket();
      await handleClientMessage(ws, { userId: "u1", cookie: "s=1" }, beat, member);

      await handleClientMessage(ws, { userId: "u1", cookie: "s=1" }, beat, stranger);

      expect(projectRooms.has(WS, PROJECT, ws)).toBe(false);
    });

    it("expires a subscription that is no longer renewed", async () => {
      const ws = socket();
      await handleClientMessage(ws, { userId: "u1", cookie: "s=1" }, beat, member);

      vi.advanceTimersByTime(61_000);

      expect(projectRooms.has(WS, PROJECT, ws)).toBe(false);
    });

    it("ignores malformed messages and ids that are not uuids", async () => {
      const ws = socket();
      const access = vi.fn(member);
      const forged = beat.replace('"acme"', '"../users"');

      for (const raw of ["nonsense", "{}", "null", forged, beat.replace(PROJECT, "p1")]) {
        await handleClientMessage(ws, { userId: "u1", cookie: "s=1" }, raw, access);
      }

      expect(access).not.toHaveBeenCalled();
      expect(ws.send).not.toHaveBeenCalled();
    });
  });
});
