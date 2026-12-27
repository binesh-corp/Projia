/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import { AiStar1Outline } from "@makeplane/propel/icons";
import { useTranslation } from "@plane/i18n";
import useLocalStorage from "@/hooks/use-local-storage";
// local imports
import { placePanel } from "./dock-position";
import { AssistantPanel } from "./panel";
import { aiAssistantService } from "./shared";
import { useDockPosition } from "./use-dock-position";

/** The floating button of the assistant, on every page of a workspace whose plan has it. */
export function AssistantDock({ workspaceSlug }: { workspaceSlug: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // the open chat is remembered per workspace, so closing the panel or reloading the page does not lose it
  const { storedValue: current, setValue: setCurrent } = useLocalStorage<string>(`ai_chat_${workspaceSlug}`, "");
  const { data: status, mutate } = useSWR(["AI_ASSISTANT", workspaceSlug], () =>
    aiAssistantService.status(workspaceSlug)
  );

  const { position, viewport, handlers } = useDockPosition(() => {
    setOpen((value) => !value);
    if (!open) void mutate();
  });

  if (!status?.enabled) return null;

  const panel = open && (
    <AssistantPanel
      key={workspaceSlug}
      workspaceSlug={workspaceSlug}
      status={status}
      conversationId={current || null}
      setConversationId={(id) => setCurrent(id ?? "")}
      onStatusChange={() => mutate()}
      onClose={() => setOpen(false)}
    />
  );

  const button = (
    <button
      type="button"
      // touch-none: a finger on the button moves it instead of scrolling the page
      className={`shadow-lg grid size-12 touch-none place-items-center rounded-full bg-accent-primary text-on-color select-none ${
        position ? "fixed z-30" : ""
      }`}
      style={position ? { left: position.x, top: position.y } : undefined}
      aria-label={t("assistant.title")}
      aria-expanded={open}
      title={t("assistant.title")}
      {...handlers}
    >
      <AiStar1Outline className="size-6" />
    </button>
  );

  // one tree for both cases, so moving the button never remounts it (that would drop the drag) or the open panel
  return (
    <div className={position ? "contents" : "fixed end-4 bottom-4 z-30 flex flex-col items-end gap-2"}>
      <div
        className={position ? "fixed z-40" : "contents"}
        style={position ? placePanel(position, viewport()) : undefined}
      >
        {panel}
      </div>
      {button}
    </div>
  );
}
