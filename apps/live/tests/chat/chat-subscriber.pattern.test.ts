/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FakeRedis, received, socket } from "./fake-redis";

/** A subscribed connection that routes like Redis does, `*` included. */
const redis = vi.hoisted(() => {
  const handlers = new Map<string, (...args: string[]) => void>();
  const channels: string[] = [];
  const patterns: string[] = [];
  const subscriber = {
    on: (event: string, handler: (...args: string[]) => void) => handlers.set(event, handler),
    subscribe: async (...names: string[]) => void channels.push(...names),
    psubscribe: async (...names: string[]) => void patterns.push(...names),
    quit: async () => {},
  };
  const publish = (channel: string, payload: string) => {
    if (channels.includes(channel)) handlers.get("message")?.(channel, payload);
    for (const pattern of patterns) {
      if (new RegExp(`^${pattern.replaceAll("*", ".*")}$`).test(channel)) {
        handlers.get("pmessage")?.(pattern, channel, payload);
      }
    }
  };
  const reset = () => {
    handlers.clear();
    channels.length = 0;
    patterns.length = 0;
  };
  return { subscriber, publish, reset, client: null as unknown };
});
vi.mock("@/redis", () => ({ redisManager: { getClient: () => redis.client } }));

const { startChatSubscriber, stopChatSubscriber } = await import("@/lib/chat-subscriber");
const { chatHub } = await import("@/lib/chat-hub");
const { projectRooms } = await import("@/chat/rooms");

const WS = "11111111-1111-4111-8111-111111111111";
const PROJECT = "22222222-2222-4222-8222-222222222222";
const CONVERSATION = "44444444-4444-4444-8444-444444444444";
const CHANNEL = `chat:${WS}:${CONVERSATION}`;

// what the event hub relay publishes
const relayed = (id: string, data: Record<string, unknown>, recipients = ["a"], type = "message.created") =>
  JSON.stringify({
    id,
    type,
    workspace_id: WS,
    workspace_slug: "acme",
    project_id: PROJECT,
    conversation_id: CONVERSATION,
    recipients,
    data,
  });
const connected = (userId: string) => {
  const ws = socket();
  chatHub.add(userId, ws);
  return ws;
};

describe("chat subscriber", () => {
  beforeEach(async () => {
    redis.reset();
    redis.client = Object.assign(new FakeRedis(), { duplicate: () => redis.subscriber });
    await startChatSubscriber();
  });

  afterEach(async () => {
    await stopChatSubscriber();
    vi.useRealTimers();
  });

  it("delivers a relayed message once, to the recipients only", () => {
    const mine = connected("a");
    const theirs = connected("b");

    redis.publish(CHANNEL, relayed("e1", { id: "m1" }));

    expect(received(mine)).toMatchObject([{ type: "message.created", data: { id: "m1" } }]);
    expect(received(mine)[0]).not.toHaveProperty("recipients");
    expect(theirs.send).not.toHaveBeenCalled();
  });

  it("delivers once what the relay publishes again", () => {
    const mine = connected("a");

    redis.publish(CHANNEL, relayed("e1", { id: "m1" }));
    redis.publish(CHANNEL, relayed("e1", { id: "m1" }));

    expect(mine.send).toHaveBeenCalledOnce();
  });

  it("does not listen to the old chat:events channel", () => {
    const mine = connected("a");

    redis.publish("chat:events", relayed("e1", {}));

    expect(mine.send).not.toHaveBeenCalled();
  });

  it("drops a relayed event that carries no id", () => {
    const mine = connected("a");
    const { id: _id, ...noId } = JSON.parse(relayed("x", {}));

    redis.publish(CHANNEL, JSON.stringify(noId));

    expect(mine.send).not.toHaveBeenCalled();
  });

  it("keeps two events that look alike when their ids differ", () => {
    const mine = connected("a");

    redis.publish(CHANNEL, relayed("e1", {}));
    redis.publish(CHANNEL, relayed("e2", {}));

    expect(mine.send).toHaveBeenCalledTimes(2);
  });

  it("forgets a delivery after a while", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const mine = connected("a");

    redis.publish(CHANNEL, relayed("e1", {}));
    vi.setSystemTime(Date.now() + 10 * 60_000);
    redis.publish(CHANNEL, relayed("e1", {}));

    expect(mine.send).toHaveBeenCalledTimes(2);
  });

  it("leaves a relayed spotlight event to the project room", async () => {
    const mine = connected("a");
    projectRooms.join(WS, PROJECT, mine);

    redis.publish(CHANNEL, relayed("e1", { project_id: PROJECT, user_id: "lead" }, ["a"], "spotlight.started"));

    await vi.waitFor(() => expect(mine.send).toHaveBeenCalled());
    expect(received(mine)).toMatchObject([{ type: "spotlight.started", user_id: "lead" }]);
  });
});
