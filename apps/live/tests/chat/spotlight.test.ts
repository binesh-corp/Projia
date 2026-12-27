/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { FakeRedis, received, socket } from "./fake-redis";

const mocks = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/redis", () => ({ redisManager: { getClient: () => mocks.client } }));

const { publishSpotlight, readSpotlight, handleChatPathEvent } = await import("@/chat/spotlight");
const { projectRooms } = await import("@/chat/rooms");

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
