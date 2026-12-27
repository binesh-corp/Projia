/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type Redis from "ioredis";
import { logger } from "@plane/logger";
import { handlePresenceEvent, PRESENCE_EVENTS_PATTERN, sweepPresence } from "@/chat/presence";
import { projectRooms } from "@/chat/rooms";
import { CHAT_PATH_PATTERN, handleChatPathEvent } from "@/chat/spotlight";
import { chatHub } from "@/lib/chat-hub";
import { redisManager } from "@/redis";

// how late "offline" may be announced after the TTL ran out
const SWEEP_INTERVAL_MS = 10_000;
let subscriber: Redis | null = null;
let sweeper: NodeJS.Timeout | undefined;

/** A subscribed connection can do nothing else, so chat takes its own. */
export async function startChatSubscriber(): Promise<void> {
  const client = redisManager.getClient();
  if (!client) {
    logger.warn("CHAT: no Redis, so messages will not arrive live");
    return;
  }
  subscriber = client.duplicate();
  subscriber.on("pmessage", (pattern: string, channel: string, payload: string) => {
    if (pattern === PRESENCE_EVENTS_PATTERN) {
      handlePresenceEvent(channel, payload);
      return;
    }
    chatHub.dispatch(payload);
    handleChatPathEvent(channel, payload).catch((error) => logger.error("CHAT: failed to handle an event", error));
  });
  await subscriber.psubscribe(PRESENCE_EVENTS_PATTERN, CHAT_PATH_PATTERN);
  sweeper = setInterval(() => {
    for (const { workspaceId, projectId } of projectRooms.active()) {
      sweepPresence(workspaceId, projectId).catch((error) => logger.error("CHAT: presence sweep failed", error));
    }
  }, SWEEP_INTERVAL_MS);
}

export async function stopChatSubscriber(): Promise<void> {
  clearInterval(sweeper);
  projectRooms.clear();
  chatHub.closeAll();
  const current = subscriber;
  subscriber = null;
  if (!current) return;
  try {
    await current.quit();
  } catch (error) {
    logger.error("CHAT: failed to close the subscriber", error);
    current.disconnect();
  }
}
