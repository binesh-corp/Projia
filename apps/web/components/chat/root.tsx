/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { CSSProperties } from "react";
import { observer } from "mobx-react";
import { useSearchParams } from "next/navigation";
import { SIDEBAR_WIDTH } from "@plane/constants";
import { useLocalStorage } from "@plane/hooks";
import { useTranslation } from "@plane/i18n";
import { PreferencesOutline } from "@makeplane/propel/icons";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { cn } from "@plane/utils";
// components
import { AppHeader } from "@/components/core/app-header";
import { CustomizeNavigationDialog } from "@/components/navigation/customize-navigation-dialog";
import { AppSidebarToggleButton } from "@/components/sidebar/sidebar-toggle-button";
import { SidebarQuickActions } from "@/components/workspace/sidebar/quick-actions";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useChat } from "@/hooks/store/use-chat";
// local
import { ChatConversationList } from "./conversation-list";
import { ChatConversationView } from "./conversation-view";
import { ChatHeader } from "./header";
import { NewChatModal } from "./new-chat-modal";
import { ChatNotificationList } from "./notification-list";
import { ChatUnreadBadge } from "./unread-badge";

type Props = { workspaceSlug: string; conversationId?: string };

/** The chat screen: the list and the open conversation; one at a time on a narrow screen. */
export const ChatRoot = observer(function ChatRoot({ workspaceSlug, conversationId }: Props) {
  const { t } = useTranslation();
  const chat = useChat();
  const searchParams = useSearchParams();
  const { sidebarCollapsed } = useAppTheme();
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  // the width the user gave the side bar on other pages
  const { storedValue: sideBarWidth } = useLocalStorage("sidebarWidth", SIDEBAR_WIDTH);
  const [tab, setTab] = useState<"conversations" | "notifications">("conversations");
  const [isNewOpen, setIsNewOpen] = useState(false);
  const conversation = conversationId ? chat.getConversation(conversationId) : undefined;

  const tabs = [
    { key: "conversations" as const, label: t("chat.conversations"), count: 0 },
    { key: "notifications" as const, label: t("chat.notifications"), count: chat.unreadNotifications },
  ];

  return (
    <div className="flex h-full min-h-0 w-full">
      <aside
        style={{ "--side-bar-width": `${sideBarWidth ?? SIDEBAR_WIDTH}px` } as CSSProperties}
        // border-r as on the other side bars, so right-to-left draws no extra line beside the conversation
        className={cn("flex min-h-0 w-full shrink-0 flex-col border-subtle md:w-[var(--side-bar-width)] md:border-r", {
          "hidden md:flex": conversationId,
          // the list is this page's side bar; a narrow screen keeps it, being all there is to see
          "md:hidden": sidebarCollapsed,
        })}
      >
        <div className="flex flex-col gap-3 px-3 pt-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-body-md-medium text-primary">{t("chat.menu")}</span>
            <div className="flex items-center gap-2">
              <IconButton
                size="md"
                variant="ghost"
                icon={<Icon icon={PreferencesOutline} />}
                aria-label={t("customize_navigation")}
                onClick={() => setIsCustomizeOpen(true)}
              />
              <AppSidebarToggleButton />
            </div>
          </div>
          <SidebarQuickActions />
          <button
            type="button"
            onClick={() => setIsNewOpen(true)}
            className="w-full rounded-md border border-accent-strong px-2 py-1.5 text-body-xs-medium text-accent-primary hover:bg-accent-subtle"
          >
            {t("chat.new_chat")}
          </button>
        </div>
        <div className="flex items-center gap-1 border-b border-subtle p-2">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={tab === item.key}
              onClick={() => setTab(item.key)}
              className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-body-xs-medium text-secondary", {
                "bg-layer-1 text-primary": tab === item.key,
              })}
            >
              {item.label}
              <ChatUnreadBadge count={item.count} />
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === "conversations" ? (
            <ChatConversationList workspaceSlug={workspaceSlug} activeId={conversationId} />
          ) : (
            <ChatNotificationList workspaceSlug={workspaceSlug} />
          )}
        </div>
      </aside>

      <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", { "hidden md:flex": !conversationId })}>
        <AppHeader header={<ChatHeader />} />
        <div className="min-h-0 flex-1">
          {conversation ? (
            <ChatConversationView
              workspaceSlug={workspaceSlug}
              conversation={conversation}
              targetId={searchParams.get("message") ?? undefined}
              backHref={`/${workspaceSlug}/chat`}
            />
          ) : (
            <p className="p-8 text-center text-body-xs-regular text-tertiary">
              {conversationId && !chat.isLoaded ? t("chat.loading") : t("chat.select_chat")}
            </p>
          )}
        </div>
      </div>
      <CustomizeNavigationDialog isOpen={isCustomizeOpen} onClose={() => setIsCustomizeOpen(false)} />
      <NewChatModal workspaceSlug={workspaceSlug} isOpen={isNewOpen} onClose={() => setIsNewOpen(false)} />
    </div>
  );
});
