/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { usePresence } from "@/hooks/store/use-presence";
import { useUser } from "@/hooks/store/user";
import { useWorkspaceFeatureFlag } from "@/hooks/use-workspace-feature-flag";
// services
import { PresenceService } from "@/services/presence.service";
import { presenterPath, spotlightErrorKey, spotlightRole } from "@/store/presence.helpers";

const presenceService = new PresenceService();

/** The spotlight of the open project, and what the user is to it. Call it inside an observer. */
function useOpenSpotlight() {
  const params = useParams();
  const workspaceSlug = params.workspaceSlug?.toString() ?? "";
  const projectId = params.projectId?.toString() ?? "";
  const presence = usePresence();
  const { data: currentUser } = useUser();
  const isEnabled = useWorkspaceFeatureFlag(workspaceSlug)("project_spotlight");
  const spotlight = projectId ? presence.spotlightIn(projectId) : null;
  return { workspaceSlug, projectId, spotlight, role: spotlightRole(isEnabled, spotlight, currentUser?.id) };
}

/** The ring around the app while a spotlight is active. It lets every click through. */
export const SpotlightFrame = observer(function SpotlightFrame() {
  const { role } = useOpenSpotlight();
  // above the top bar, below dialogs (z-50)
  return role ? <div aria-hidden className="spotlight-frame pointer-events-none fixed inset-0 z-[40]" /> : null;
});

/** Says in the top bar that a spotlight is active: the presenter stops it there, a viewer goes back to it. */
export const SpotlightIndicator = observer(function SpotlightIndicator() {
  const { t } = useTranslation();
  const presence = usePresence();
  const { getUserDetails } = useMember();
  const { workspaceSlug, projectId, spotlight, role } = useOpenSpotlight();
  const [isSaving, setIsSaving] = useState(false);

  if (!role || !spotlight) return null;

  const isPresenter = role === "presenter";
  const isAway =
    !isPresenter && !presence.isFollowing(projectId) && !!presenterPath(spotlight, workspaceSlug, projectId);
  const message = isPresenter
    ? t("chat.spotlight.presenting")
    : t("chat.spotlight.broadcasting", { name: getUserDetails(spotlight.user_id)?.display_name || "—" });

  const stop = async () => {
    setIsSaving(true);
    try {
      await presenceService.stopSpotlight(workspaceSlug, projectId);
    } catch (error) {
      console.error("Spotlight failed", error);
      setToast({ type: "error", title: t(spotlightErrorKey(error)), message: "" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="status"
      title={message}
      className="flex h-8 min-w-0 items-center gap-2 rounded-sm bg-accent-subtle px-2 text-body-xs-medium text-primary"
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-accent-primary" />
      <span className="sr-only max-w-56 truncate lg:not-sr-only">
        <bdi>{message}</bdi>
      </span>
      {isPresenter && (
        <Button
          variant="secondary"
          size="sm"
          stretch="auto"
          disabled={isSaving}
          label={t("chat.spotlight.stop")}
          onClick={() => void stop()}
        />
      )}
      {isAway && (
        <Button
          variant="secondary"
          size="sm"
          stretch="auto"
          label={t("chat.spotlight.back_to_presenter")}
          onClick={() => presence.follow(projectId)}
        />
      )}
    </div>
  );
});
