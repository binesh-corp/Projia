/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { z } from "zod";
import { logger } from "@plane/logger";
import { heartbeat, onlineUsers } from "@/chat/presence";
import { projectRooms } from "@/chat/rooms";
import { moveSpotlight, readSpotlight } from "@/chat/spotlight";
import type { TChatSocket } from "@/lib/chat-hub";
import { MembershipService, type TProjectClaim } from "@/services/membership.service";

const MAX_MESSAGE_LENGTH = 1024; // room for the longest accepted path

// the slug goes into an API path and the ids into Redis keys
const heartbeatMessage = z.object({
  type: z.literal("presence.heartbeat"),
  workspace_slug: z.string().regex(/^[\w-]{1,80}$/),
  workspace_id: z.string().uuid(),
  project_id: z.string().uuid(),
  mode: z.string(),
  // checked where it is used: a bad path must not cost the heartbeat
  path: z.unknown().optional(),
});

export type TChatUser = { userId: string; cookie: string };

const askApi = (cookie: string, claim: TProjectClaim) => () => new MembershipService().isProjectMember(cookie, claim);

/**
 * What the browser says on the chat socket: heartbeats, which are also how it subscribes
 * to a project. Each one is checked against the memberships before anything is sent.
 */
export async function handleClientMessage(
  socket: TChatSocket,
  { userId, cookie }: TChatUser,
  raw: string,
  isMember?: () => Promise<boolean>
): Promise<void> {
  if (raw.length > MAX_MESSAGE_LENGTH) return;
  let message: z.infer<typeof heartbeatMessage>;
  try {
    message = heartbeatMessage.parse(JSON.parse(raw));
  } catch {
    return;
  }
  const { workspace_slug: workspaceSlug, workspace_id: workspaceId, project_id: projectId, mode, path } = message;
  const claim = { workspaceSlug, workspaceId, projectId, userId };

  try {
    const accepted = await heartbeat(userId, projectId, workspaceId, mode, isMember ?? askApi(cookie, claim));
    // the browser may have left while the API answered
    if (socket.readyState !== 1) return;
    if (!accepted) {
      projectRooms.leave(workspaceId, projectId, socket);
      socket.send(JSON.stringify({ type: "presence.rejected", project_id: projectId }));
      return;
    }
    // joined before reading, so nothing that happens in between is missed
    projectRooms.join(workspaceId, projectId, socket);
    await moveSpotlight({ workspaceId, projectId, userId }, workspaceSlug, path);
    const [online, broadcasting] = await Promise.all([
      onlineUsers(workspaceId, projectId),
      readSpotlight(workspaceId, projectId),
    ]);
    // sent on every heartbeat, which also repairs a lost event
    socket.send(JSON.stringify({ type: "presence.snapshot", project_id: projectId, online }));
    socket.send(JSON.stringify({ type: "spotlight.state", project_id: projectId, broadcasting }));
  } catch (error) {
    logger.error("CHAT_SESSION: failed to handle a heartbeat", error);
  }
}
