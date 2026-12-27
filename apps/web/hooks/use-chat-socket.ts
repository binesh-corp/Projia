/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { useParams, usePathname } from "next/navigation";
import useSWR from "swr";
import { LIVE_BASE_PATH, LIVE_BASE_URL } from "@plane/constants";
import type { TChatEvent } from "@plane/types";
import { useChat } from "@/hooks/store/use-chat";
import { usePresence } from "@/hooks/store/use-presence";
import { useUser } from "@/hooks/store/user";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useWorkspaceFeatureFlag } from "@/hooks/use-workspace-feature-flag";
import { PresenceService } from "@/services/presence.service";
import { chatSocketUrl } from "@/store/chat.helpers";
import { broadcastPath, isPresenceEvent, startHeartbeat, type TPresenceEvent } from "@/store/presence.helpers";

const FIRST_DELAY_MS = 1000;
const MAX_DELAY_MS = 30_000;
const OPEN = 1;
const DEFAULT_PRESENCE_MODE = "project_page";

const presenceService = new PresenceService();

/**
 * Keeps the chat, presence and spotlight of the open workspace current. Mount it once per
 * workspace. Inside a project it also tells the live server that the user is there, and, while
 * they broadcast, which page of it they are on.
 */
export function useChatSocket(workspaceSlug: string) {
  const chat = useChat();
  const presence = usePresence();
  const { getWorkspaceBySlug } = useWorkspace();
  const projectId = useParams().projectId?.toString();
  const workspaceId = getWorkspaceBySlug(workspaceSlug)?.id;
  const isFlagOn = useWorkspaceFeatureFlag(workspaceSlug);
  const isChatOn = isFlagOn("chat");
  const isPresenceOn = isFlagOn("project_presence");
  const hasProjectEvents = isPresenceOn || isFlagOn("project_spotlight");
  const { data: presenceMode } = useSWR(isPresenceOn ? ["PRESENCE_MODE", workspaceSlug] : null, () =>
    presenceService.presenceMode(workspaceSlug)
  );
  const mode = presenceMode?.mode ?? DEFAULT_PRESENCE_MODE;
  // set once the server has said it is listening
  const [readySocket, setReadySocket] = useState<WebSocket>();
  const isEnabled = isChatOn || hasProjectEvents;
  const pathname = usePathname();
  const { data: currentUser } = useUser();
  const isPresenting = !!projectId && !!currentUser && presence.spotlightIn(projectId)?.user_id === currentUser.id;
  // stays undefined for everyone else, so that their page changes send nothing
  const path = isPresenting ? broadcastPath(pathname, workspaceSlug, projectId) : undefined;

  useEffect(() => {
    if (!isEnabled) return;
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = FIRST_DELAY_MS;
    let closed = false;
    const catchUp = () => {
      if (isChatOn) void chat.catchUp(workspaceSlug).catch((error) => console.error(error));
    };

    const connect = () => {
      const current = new WebSocket(chatSocketUrl(LIVE_BASE_URL ?? "", LIVE_BASE_PATH ?? "", window.location.origin));
      socket = current;
      current.addEventListener("message", (message) => {
        try {
          const event = JSON.parse(message.data) as TChatEvent | TPresenceEvent | { type: "ready" };
          // only now is it listening: an accepted connection may still be refused
          if (event.type === "ready") {
            delay = FIRST_DELAY_MS;
            setReadySocket(current);
            catchUp();
            return;
          }
          if (isPresenceEvent(event)) presence.applyEvent(event);
          else if (isChatOn) chat.applyEvent(workspaceSlug, event as TChatEvent);
        } catch (error) {
          console.error("Ignored a chat event", error);
        }
      });
      current.addEventListener("close", () => {
        setReadySocket(undefined);
        // what was known may be out of date by the time it is back
        presence.reset();
        if (closed) return;
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, MAX_DELAY_MS);
      });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") catchUp();
    };

    // the lists do not wait for the socket
    catchUp();
    connect();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      closed = true;
      clearTimeout(timer);
      socket?.close();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [workspaceSlug, isEnabled, isChatOn, chat, presence]);

  useEffect(() => {
    if (!readySocket || !hasProjectEvents || !workspaceId || !projectId) return;
    return startHeartbeat(() => {
      if (readySocket.readyState !== OPEN) return;
      readySocket.send(
        JSON.stringify({
          type: "presence.heartbeat",
          workspace_slug: workspaceSlug,
          workspace_id: workspaceId,
          project_id: projectId,
          mode,
          // a background tab must not pull the viewers to its page
          path: document.visibilityState === "visible" ? path : undefined,
        })
      );
    });
  }, [readySocket, hasProjectEvents, workspaceSlug, workspaceId, projectId, mode, path]);
}
