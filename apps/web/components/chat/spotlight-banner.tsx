/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { usePathname } from "next/navigation";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { usePresence } from "@/hooks/store/use-presence";
import { useUser, useUserPermissions } from "@/hooks/store/user";
import { useAppRouter } from "@/hooks/use-app-router";
import { useWorkspaceFeatureFlag } from "@/hooks/use-workspace-feature-flag";
// services
import { PresenceService } from "@/services/presence.service";
import { presenterPath } from "@/store/presence.helpers";

const presenceService = new PresenceService();

/** Says who is broadcasting their view to the project; an admin starts and stops it here. */
export const SpotlightBanner = observer(function SpotlightBanner(props: { workspaceSlug: string; projectId: string }) {
  const { workspaceSlug, projectId } = props;
  const { t } = useTranslation();
  const router = useAppRouter();
  const pathname = usePathname();
  const presence = usePresence();
  const { getUserDetails } = useMember();
  const { data: currentUser } = useUser();
  const { allowPermissions } = useUserPermissions();
  const isEnabled = useWorkspaceFeatureFlag(workspaceSlug)("project_spotlight");
  const [isSaving, setIsSaving] = useState(false);

  const spotlight = presence.spotlightIn(projectId);
  const isAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT, workspaceSlug, projectId);

  if (!isEnabled || (!spotlight && !isAdmin)) return null;

  const isOwn = !!spotlight && spotlight.user_id === currentUser?.id;
  const path = isOwn ? undefined : presenterPath(spotlight, workspaceSlug, projectId);
  const name = (spotlight && getUserDetails(spotlight.user_id)?.display_name) || "—";

  let message = t("chat.spotlight.idle");
  if (spotlight) message = isOwn ? t("chat.spotlight.own") : t("chat.spotlight.broadcasting", { name });

  const save = async (request: Promise<void>) => {
    setIsSaving(true);
    try {
      await request;
    } catch (error) {
      console.error("Spotlight failed", error);
      setToast({ type: "error", title: t("chat.spotlight.error"), message: "" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 border-b border-subtle bg-accent-subtle px-4 py-2 text-body-xs-medium text-primary"
    >
      <span
        aria-hidden
        className={spotlight ? "size-2 rounded-full bg-accent-primary" : "size-2 rounded-full bg-layer-3"}
      />
      <span className="min-w-0 flex-1 text-start">{message}</span>
      {path && path !== pathname && (
        <Button
          variant="secondary"
          size="sm"
          stretch="auto"
          label={t("chat.spotlight.back_to_presenter")}
          onClick={() => router.push(path)}
        />
      )}
      {isAdmin && (
        <Button
          variant={spotlight ? "secondary" : "primary"}
          size="sm"
          stretch="auto"
          disabled={isSaving}
          label={t(spotlight ? "chat.spotlight.stop" : "chat.spotlight.start")}
          onClick={() =>
            void save(
              spotlight
                ? presenceService.stopSpotlight(workspaceSlug, projectId)
                : presenceService.startSpotlight(workspaceSlug, projectId)
            )
          }
        />
      )}
    </div>
  );
});
