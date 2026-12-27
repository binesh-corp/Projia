/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { logger } from "@plane/logger";
import { PRESENCE_TTL_SECONDS, projectRooms } from "@/chat/rooms";
import { redisManager } from "@/redis";

/*
 * Keys, all scoped to workspace and project:
 *   presence:{ws}:{project}:{user}   the mode, expires 60s after the last heartbeat
 *   presence:{ws}:{project}          set of the users announced as online
 *   presence:events:{ws}:{project}   channel of online and offline changes
 */
export const PRESENCE_EVENTS_PATTERN = "presence:events:*";

const indexKey = (workspaceId: string, projectId: string) => `presence:${workspaceId}:${projectId}`;
const userKey = (workspaceId: string, projectId: string, userId: string) =>
  `${indexKey(workspaceId, projectId)}:${userId}`;

// how the browser counts "online"; the settings that pick it are not read here yet
const MODE = /^[a-z_]{1,32}$/;

/** Reaches the project's members on every instance, this one included. */
export async function publishToProject(workspaceId: string, projectId: string, event: Record<string, unknown>) {
  await redisManager.getClient()?.publish(`presence:events:${workspaceId}:${projectId}`, JSON.stringify(event));
}

async function announce(workspaceId: string, projectId: string, userId: string, status: "online" | "offline") {
  await publishToProject(workspaceId, projectId, {
    type: "presence.changed",
    project_id: projectId,
    user_id: userId,
    status,
  });
}

/**
 * Count the user online in the project for the next 60 seconds.
 * @param isMember - asks whether the user is an active member of the workspace and the project;
 * anything but a clear yes rejects the heartbeat
 * @returns whether the heartbeat was accepted
 */
export async function heartbeat(
  userId: string,
  projectId: string,
  workspaceId: string,
  mode: string,
  isMember: () => Promise<boolean>
): Promise<boolean> {
  if (!MODE.test(mode)) return false;
  try {
    if (!(await isMember())) return false;
  } catch (error) {
    logger.warn("PRESENCE: could not check membership", error);
    return false;
  }

  const client = redisManager.getClient();
  if (!client) return false;
  const index = indexKey(workspaceId, projectId);
  await client.set(userKey(workspaceId, projectId, userId), mode, "EX", PRESENCE_TTL_SECONDS);
  const added = await client.sadd(index, userId);
  await client.expire(index, PRESENCE_TTL_SECONDS * 2);
  if (added === 1) await announce(workspaceId, projectId, userId, "online");
  return true;
}

export async function onlineUsers(workspaceId: string, projectId: string): Promise<string[]> {
  const client = redisManager.getClient();
  if (!client) return [];
  const users = await client.smembers(indexKey(workspaceId, projectId));
  const alive = await Promise.all(users.map((userId) => client.exists(userKey(workspaceId, projectId, userId))));
  return users.filter((_, i) => alive[i] === 1);
}

/** Redis says nothing when a key expires, so look for who went quiet and tell the project. */
export async function sweepPresence(workspaceId: string, projectId: string): Promise<void> {
  const client = redisManager.getClient();
  if (!client) return;
  const index = indexKey(workspaceId, projectId);
  for (const userId of await client.smembers(index)) {
    if (await client.exists(userKey(workspaceId, projectId, userId))) continue;
    // only the instance that actually removes the user announces it
    if ((await client.srem(index, userId)) === 1) await announce(workspaceId, projectId, userId, "offline");
  }
}

/** A change published by any instance, for this instance's members of that project. */
export function handlePresenceEvent(channel: string, raw: string): void {
  const [, , workspaceId, projectId] = channel.split(":");
  try {
    projectRooms.broadcast(workspaceId, projectId, JSON.parse(raw));
  } catch (error) {
    logger.warn("PRESENCE: ignored a malformed event", error);
  }
}
