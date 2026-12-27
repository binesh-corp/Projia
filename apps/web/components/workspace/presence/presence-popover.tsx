/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { Popover, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
// components
import { ChatAvatar } from "@/components/chat/avatar";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { usePresence } from "@/hooks/store/use-presence";
import { useWorkspaceFeatureFlag } from "@/hooks/use-workspace-feature-flag";

/** Who of the open project is online. Sits in the top bar, beside the project switcher. */
export const PresencePopover = observer(function PresencePopover() {
  const { t } = useTranslation();
  const params = useParams();
  const workspaceSlug = params.workspaceSlug?.toString();
  const projectId = params.projectId?.toString();
  const [isOpen, setIsOpen] = useState(false);
  const { getUserDetails, project } = useMember();
  const presence = usePresence();
  const isEnabled = useWorkspaceFeatureFlag(workspaceSlug)("project_presence");

  if (!isEnabled || !projectId) return null;

  const online = new Set(presence.onlineIn(projectId));
  const memberIds = project.getProjectMemberIds(projectId, true) ?? [];
  const nameOf = (userId: string) => getUserDetails(userId)?.display_name ?? "";
  // oxlint-disable-next-line unicorn/no-array-sort -- a copy; toSorted is outside this app's TypeScript lib
  const rows = [...memberIds].sort(
    (a, b) => Number(online.has(b)) - Number(online.has(a)) || nameOf(a).localeCompare(nameOf(b))
  );
  const onlineCount = memberIds.filter((id) => online.has(id)).length;
  const label = t("chat.presence.label", { count: onlineCount });

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={label}
            title={label}
            className={cn(
              "flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-1.5 text-body-xs-medium text-secondary outline-none hover:bg-layer-1 focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-inset",
              { "bg-layer-1": isOpen }
            )}
          />
        }
      >
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-success-primary" />
        <span className="tabular-nums">{onlineCount}</span>
        <span className="hidden lg:inline">{t("chat.presence.online")}</span>
      </PopoverTrigger>
      <PopoverContent variant="rich" side="bottom" align="start" sideOffset={4}>
        <div className="flex max-h-80 w-64 max-w-[calc(100vw-2rem)] flex-col">
          <p className="border-b border-subtle px-3 py-2 text-body-xs-semibold text-primary">
            {t("chat.presence.title")}
          </p>
          <ul className="min-h-0 overflow-y-auto py-1">
            {rows.map((userId) => {
              const isOnline = online.has(userId);
              return (
                <li key={userId} className="flex items-center gap-2 px-3 py-1.5">
                  <ChatAvatar userId={userId} />
                  <span dir="auto" className="min-w-0 flex-1 truncate text-start text-body-xs-regular text-primary">
                    {nameOf(userId)}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-caption-sm-regular text-tertiary">
                    <span
                      aria-hidden
                      className={cn("size-2 rounded-full", isOnline ? "bg-success-primary" : "bg-layer-3")}
                    />
                    {t(isOnline ? "chat.presence.online" : "chat.presence.offline")}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  );
});
