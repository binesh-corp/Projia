/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
// hooks
import { useChat } from "@/hooks/store/use-chat";
// local
import { NOTIFICATION_TITLES } from "./notification-list";
import { useChatNames } from "./use-chat-names";

/** Pops up each chat notification as it arrives, unless its conversation is on screen. */
export function useChatNotificationToast(workspaceSlug: string) {
  const { t } = useTranslation();
  const router = useRouter();
  const chat = useChat();
  const { personName } = useChatNames();
  const arrived = chat.arrivedNotification;

  useEffect(() => {
    if (!arrived) return;
    if (arrived.conversation_id === chat.activeId && document.visibilityState === "visible") return;
    const open = () => {
      void chat
        .markNotificationsRead(workspaceSlug, [arrived.id])
        .catch((error) => console.error("Failed to mark chat notifications", error));
      const message = arrived.message_id ? `?message=${arrived.message_id}` : "";
      router.push(`/${workspaceSlug}/chat/${arrived.conversation_id}${message}`);
    };
    setToast({
      type: "info",
      title: t(NOTIFICATION_TITLES[arrived.kind], { name: personName(arrived.actor_id) }),
      message: arrived.preview,
      actionItems: [{ label: t("ui.content.navigation.show"), onClick: open }],
    });
    // only a new arrival speaks: moving between pages must not repeat the last one
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [arrived]);
}
