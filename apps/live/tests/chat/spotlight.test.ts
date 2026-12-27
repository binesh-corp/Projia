/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { FakeRedis, received, socket } from "./fake-redis";

const mocks = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/redis", () => ({ redisManager: { getClient: () => mocks.client } }));
vi.mock("@/env", () => ({ env: { API_BASE_URL: "http://api" } }));

const { publishSpotlight, readSpotlight, handleChatPathEvent } = await import("@/chat/spotlight");
const { projectRooms } = await import("@/chat/rooms");
const { handleClientMessage } = await import("@/chat/session");
const { handlePresenceEvent } = await import("@/chat/presence");

const WS = "11111111-1111-4111-8111-111111111111";
const OTHER_WS = "99999999-9999-4999-8999-999999999999";
const PROJECT = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const CHANNEL = `chat:${WS}:44444444-4444-4444-8444-444444444444`;
const start = { action: "start" as const, workspaceId: WS, projectId: PROJECT, userId: "lead" };

describe("spotlight", () => {
  beforeEach(() => {
    mocks.client = new FakeRedis();
    projectRooms.clear();
  });

  it("reaches only members of the same project", async () => {
    const mine = socket();
    const otherProject = socket();
    const otherWorkspace = socket();
    projectRooms.join(WS, PROJECT, mine);
    projectRooms.join(WS, OTHER, otherProject);
    projectRooms.join(OTHER_WS, PROJECT, otherWorkspace);

    await publishSpotlight(start);

    expect(received(mine)).toEqual([{ type: "spotlight.started", project_id: PROJECT, user_id: "lead", data: {} }]);
    expect(otherProject.send).not.toHaveBeenCalled();
    expect(otherWorkspace.send).not.toHaveBeenCalled();
  });

  it("keeps who is broadcasting for late joiners until it stops", async () => {
    await publishSpotlight(start);
    expect(await readSpotlight(WS, PROJECT)).toEqual({ user_id: "lead", data: {} });
    expect(await readSpotlight(WS, OTHER)).toBeNull();

    await publishSpotlight({ ...start, action: "stop" });

    expect(await readSpotlight(WS, PROJECT)).toBeNull();
  });

  it("takes a start event from the chat worker path, in the workspace of its channel", async () => {
    const mine = socket();
    projectRooms.join(WS, PROJECT, mine);
    const event = {
      type: "chat.spotlight.started",
      current: { recipients: ["lead"], data: { project_id: PROJECT, user_id: "lead" } },
    };

    await handleChatPathEvent(CHANNEL, JSON.stringify(event));

    expect(received(mine)).toMatchObject([{ type: "spotlight.started", project_id: PROJECT, user_id: "lead" }]);
  });

  it("ignores other chat events and malformed payloads", async () => {
    const mine = socket();
    projectRooms.join(WS, PROJECT, mine);

    for (const raw of ["nonsense", "null", "{}", JSON.stringify({ type: "chat.message.created" })]) {
      await handleChatPathEvent(CHANNEL, raw);
    }

    expect(mine.send).not.toHaveBeenCalled();
  });
});

const member = async () => true;

describe("presenter path", () => {
  const INSIDE = `/acme/projects/${PROJECT}/issues/`;
  let redis: FakeRedis;

  const beat = (userId: string, path: unknown, ws = socket(), isMember = member) =>
    handleClientMessage(
      ws,
      { userId, cookie: "s=1" },
      JSON.stringify({
        type: "presence.heartbeat",
        workspace_slug: "acme",
        workspace_id: WS,
        project_id: PROJECT,
        mode: "project_page",
        path,
      }),
      isMember
    );
  const pathEvents = () => redis.published.filter(({ message }) => message.type === "spotlight.path");

  beforeEach(async () => {
    redis = new FakeRedis();
    mocks.client = redis;
    projectRooms.clear();
    await publishSpotlight(start);
  });

  it("keeps the owner's path and sends it to late joiners", async () => {
    await beat("lead", INSIDE);
    const late = socket();
    await beat("viewer", undefined, late);

    expect(await readSpotlight(WS, PROJECT)).toEqual({ user_id: "lead", data: { path: INSIDE } });
    expect(received(late)).toContainEqual({
      type: "spotlight.state",
      project_id: PROJECT,
      broadcasting: { user_id: "lead", data: { path: INSIDE } },
    });
  });

  it("publishes the path to the members of the project on every instance", async () => {
    await beat("lead", INSIDE);

    expect(pathEvents()).toEqual([
      {
        channel: `presence:events:${WS}:${PROJECT}`,
        message: { type: "spotlight.path", project_id: PROJECT, user_id: "lead", path: INSIDE },
      },
    ]);
    const mine = socket();
    const outsider = socket();
    projectRooms.join(WS, PROJECT, mine);
    projectRooms.join(WS, OTHER, outsider);
    handlePresenceEvent(pathEvents()[0].channel, JSON.stringify(pathEvents()[0].message));
    expect(received(mine)).toEqual([pathEvents()[0].message]);
    expect(outsider.send).not.toHaveBeenCalled();
  });

  it("ignores a path from anyone but the owner, without rejecting the heartbeat", async () => {
    const ws = socket();
    await beat("viewer", INSIDE, ws);

    expect(await readSpotlight(WS, PROJECT)).toEqual({ user_id: "lead", data: {} });
    expect(pathEvents()).toEqual([]);
    expect(received(ws).map((event) => event.type)).toEqual(["presence.snapshot", "spotlight.state"]);
  });

  it("ignores a path from an owner who is no longer a member", async () => {
    await beat("lead", INSIDE, socket(), async () => false);

    expect(pathEvents()).toEqual([]);
  });

  it.each([
    `/acme/projects/${OTHER}/issues/`,
    `/evil/projects/${PROJECT}/issues/`,
    `/acme/projects/${PROJECT}/../${OTHER}/`,
    `/acme/projects/${PROJECT}/%2E%2e/${OTHER}/`,
    `/acme/projects/${PROJECT}/.\t./${OTHER}/`,
    `/acme/projects/${PROJECT}/${"a".repeat(600)}`,
    "https://evil.example",
    42,
  ])("ignores %s as a path, without rejecting the heartbeat", async (path) => {
    const ws = socket();
    await beat("lead", path, ws);

    expect(await readSpotlight(WS, PROJECT)).toEqual({ user_id: "lead", data: {} });
    expect(pathEvents()).toEqual([]);
    expect(received(ws).map((event) => event.type)).toEqual(["presence.snapshot", "spotlight.state"]);
  });

  it("forgets the path when the broadcast stops, and never gives it to another presenter", async () => {
    await beat("lead", INSIDE);
    await publishSpotlight({ ...start, userId: "other" });
    expect(await readSpotlight(WS, PROJECT)).toEqual({ user_id: "other", data: {} });

    await publishSpotlight({ ...start, action: "stop" });
    await publishSpotlight(start);
    expect(await readSpotlight(WS, PROJECT)).toEqual({ user_id: "lead", data: {} });
  });
});
