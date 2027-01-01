/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Where a map opens: inside its project, or in the workspace's mindmaps. */
export const mindmapUrl = (workspaceSlug: string, projectId: string | null, mindmapId: string) =>
  projectId
    ? `/${workspaceSlug}/projects/${projectId}/mindmaps/${mindmapId}`
    : `/${workspaceSlug}/mindmaps/${mindmapId}`;
