/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { useWorkspaceFeatureFlag } from "@/hooks/use-workspace-feature-flag";

export const WORKSPACE_MINDMAP_FLAG_CODE = "workspace_mindmap";

/** What the user may do with mind maps across the workspace. The API enforces the same rules. */
export const useMindmapAccess = (workspaceSlug: string) => {
  const { allowPermissions } = useUserPermissions();
  const { joinedProjectIds, getProjectById } = useProject();
  const isFeatureOn = useWorkspaceFeatureFlag(workspaceSlug)(WORKSPACE_MINDMAP_FLAG_CODE);
  const roles = [EUserPermissions.ADMIN, EUserPermissions.MEMBER];
  const canUseWorkspaceMaps = isFeatureOn && allowPermissions(roles, EUserPermissionsLevel.WORKSPACE, workspaceSlug);
  const canWriteProject = (projectId: string) =>
    allowPermissions(roles, EUserPermissionsLevel.PROJECT, workspaceSlug, projectId);
  /** Projects a map can be moved to. */
  const targetProjects = joinedProjectIds.flatMap((id) => {
    const project = getProjectById(id);
    return project && project.mindmap_view !== false && canWriteProject(id) ? [project] : [];
  });

  return { canUseWorkspaceMaps, canWriteProject, targetProjects };
};
