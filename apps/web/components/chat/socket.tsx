/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useChatSocket } from "@/hooks/use-chat-socket";
import { useSpotlightFollow } from "./spotlight-follow";

export const ChatSocket = observer(function ChatSocket({ workspaceSlug }: { workspaceSlug: string }) {
  useChatSocket(workspaceSlug);
  useSpotlightFollow(workspaceSlug);
  return null;
});
