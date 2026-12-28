/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import { useParams, useSearchParams } from "next/navigation";
// plane imports
import { EUserPermissions, EUserPermissionsLevel, PROFILE_ADMINS_TAB, PROFILE_VIEWER_TAB } from "@plane/constants";
// components
import { useActiveProjectScope } from "@/components/navigation/active-project-scope";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUser, useUserPermissions } from "@/hooks/store/user";
import { useAppRouter } from "@/hooks/use-app-router";
// local imports
import { getMyWorkFiltersKey, getMyWorkSection } from "./helpers";

export const MY_WORK_ITEM_SECTIONS = new Set(["assigned", "created", "subscribed"]);

/** What "My work" currently shows: the tab of the address bar, and the project picked in the top bar. */
export const useMyWork = () => {
  const { workspaceSlug: routerWorkspaceSlug } = useParams();
  const workspaceSlug = routerWorkspaceSlug?.toString() ?? "";
  const requestedSection = useSearchParams().get("tab");
  const router = useAppRouter();
  const { data: currentUser } = useUser();
  const { allowPermissions } = useUserPermissions();
  const { joinedProjectIds } = useProject();
  const { activeProjectId } = useActiveProjectScope(workspaceSlug);

  const userId = currentUser?.id;
  // a remembered project the user has left is no scope any more
  const projectId = activeProjectId && joinedProjectIds.includes(activeProjectId) ? activeProjectId : null;
  const isMember = allowPermissions([EUserPermissions.ADMIN, EUserPermissions.MEMBER], EUserPermissionsLevel.WORKSPACE);
  const sections = isMember ? [...PROFILE_VIEWER_TAB, ...PROFILE_ADMINS_TAB] : PROFILE_VIEWER_TAB;
  const section = getMyWorkSection(
    requestedSection,
    sections.map((tab) => tab.key)
  );

  const openSection = useCallback(
    (route: string) => router.replace(`/${workspaceSlug}/my-work-items/${route ? `?tab=${route}` : ""}`),
    [router, workspaceSlug]
  );

  return {
    workspaceSlug,
    userId,
    projectId,
    section,
    sections,
    openSection,
    isWorkItemsSection: MY_WORK_ITEM_SECTIONS.has(section),
    filtersKey: userId ? getMyWorkFiltersKey(userId, projectId) : "",
  };
};
