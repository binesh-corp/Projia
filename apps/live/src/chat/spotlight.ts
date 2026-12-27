/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { z } from "zod";
import { logger } from "@plane/logger";
import { projectRooms } from "@/chat/rooms";
import { redisManager } from "@/redis";

/** The chat workers publish on chat:{workspace_id}:{conversation_id}. */
export const CHAT_PATH_PATTERN = "chat:*:*";

// a lost stop event must not leave a project broadcasting for ever
const STATE_TTL_SECONDS = 12 * 60 * 60;

export type TSpotlightEvent = {
  action: "start" | "stop";
  workspaceId: string;
  projectId: string;
  userId: string;
  data?: Record<string, unknown>;
};

export type TSpotlightState = { user_id: string; data: Record<string, unknown> };

const stateKey = (workspaceId: string, projectId: string) => `spotlight:${workspaceId}:${projectId}`;

/**
 * Remember who is broadcasting and tell this instance's members of the project.
 * Every instance receives the worker's event, so nothing is published again.
 */
export async function publishSpotlight({ action, workspaceId, projectId, userId, data = {} }: TSpotlightEvent) {
  const client = redisManager.getClient();
  const key = stateKey(workspaceId, projectId);
  try {
    if (action === "start") {
      await client?.set(key, JSON.stringify({ user_id: userId, data }), "EX", STATE_TTL_SECONDS);
    } else {
      await client?.del(key);
    }
  } catch (error) {
    logger.error("SPOTLIGHT: failed to store the state", error);
  }
  projectRooms.broadcast(workspaceId, projectId, {
    type: action === "start" ? "spotlight.started" : "spotlight.stopped",
    project_id: projectId,
    user_id: userId,
    data,
  });
}

export async function readSpotlight(workspaceId: string, projectId: string): Promise<TSpotlightState | null> {
  const state = await redisManager.getClient()?.get(stateKey(workspaceId, projectId));
  return state ? (JSON.parse(state) as TSpotlightState) : null;
}

const eventData = z.record(z.string(), z.unknown());
// the outbox row has its data under `current`; a flat body is read too
const chatPathEvent = z.object({
  type: z.string(),
  project_id: z.string().optional(),
  data: eventData.optional(),
  current: z.object({ data: eventData.optional() }).optional(),
});

const ACTIONS: Record<string, TSpotlightEvent["action"]> = {
  "spotlight.started": "start",
  "spotlight.stopped": "stop",
};

/** Picks the spotlight events out of what the chat workers publish. */
export async function handleChatPathEvent(channel: string, raw: string): Promise<void> {
  const [, workspaceId] = channel.split(":");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch (error) {
    logger.warn("SPOTLIGHT: ignored a malformed event", error);
    return;
  }
  const event = chatPathEvent.safeParse(body);
  if (!event.success) return;
  const action = ACTIONS[event.data.type.replace(/^chat\./, "")];
  if (!action) return;

  const data = event.data.current?.data ?? event.data.data ?? {};
  const projectId = event.data.project_id ?? data.project_id;
  if (typeof projectId !== "string" || typeof data.user_id !== "string") {
    logger.warn(`SPOTLIGHT: ${event.data.type} without project_id or user_id`);
    return;
  }
  await publishSpotlight({ action, workspaceId, projectId, userId: data.user_id, data });
}
