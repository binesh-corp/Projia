/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { z } from "zod";
import { logger } from "@plane/logger";
import { publishToProject } from "@/chat/presence";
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
// apart from the state, so that a late heartbeat can never bring a stopped broadcast back
const pathKey = (workspaceId: string, projectId: string) => `${stateKey(workspaceId, projectId)}:path`;

const MAX_PATH_LENGTH = 512;
// the URL parser reads %2e as a dot, and drops tabs and newlines
// oxlint-disable-next-line no-control-regex
const UNSAFE_PATH = /\.\.|%2e|[\u0000-\u001f\\]/i;

const isProjectPath = (path: unknown, workspaceSlug: string, projectId: string): path is string =>
  typeof path === "string" &&
  path.length <= MAX_PATH_LENGTH &&
  !UNSAFE_PATH.test(path) &&
  path.startsWith(`/${workspaceSlug}/projects/${projectId}/`);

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
      await client?.del(pathKey(workspaceId, projectId));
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
  const client = redisManager.getClient();
  const state = await client?.get(stateKey(workspaceId, projectId));
  if (!state) return null;
  const spotlight = JSON.parse(state) as TSpotlightState;
  const stored = await client?.get(pathKey(workspaceId, projectId));
  const at = stored ? (JSON.parse(stored) as { user_id: string; path: string }) : null;
  // a path left by an earlier presenter is not this one's
  if (at?.user_id !== spotlight.user_id) return spotlight;
  return { ...spotlight, data: { ...spotlight.data, path: at.path } };
}

/**
 * Where the presenter is now. Kept only from the owner of the running broadcast, and only for a
 * page of that project; anything else is dropped without a word.
 * The caller has checked that the user is a member and that the slug is the workspace's.
 */
export async function moveSpotlight(
  { workspaceId, projectId, userId }: Pick<TSpotlightEvent, "workspaceId" | "projectId" | "userId">,
  workspaceSlug: string,
  path: unknown
): Promise<void> {
  if (!isProjectPath(path, workspaceSlug, projectId)) return;
  const client = redisManager.getClient();
  const state = await client?.get(stateKey(workspaceId, projectId));
  if (!state || (JSON.parse(state) as TSpotlightState).user_id !== userId) return;
  await client?.set(
    pathKey(workspaceId, projectId),
    JSON.stringify({ user_id: userId, path }),
    "EX",
    STATE_TTL_SECONDS
  );
  // sent on every heartbeat, which also repairs a lost event
  await publishToProject(workspaceId, projectId, {
    type: "spotlight.path",
    project_id: projectId,
    user_id: userId,
    path,
  });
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
