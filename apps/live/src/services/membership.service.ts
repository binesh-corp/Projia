/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { APIService } from "@/services/api.service";

export type TProjectClaim = { workspaceSlug: string; workspaceId: string; projectId: string; userId: string };

/** Asks the API, as the user, whether they are an active member of the workspace and the project. */
export class MembershipService extends APIService {
  async isProjectMember(cookie: string, claim: TProjectClaim): Promise<boolean> {
    const config = { headers: { Cookie: cookie } };
    const workspace = `/api/workspaces/${claim.workspaceSlug}`;
    try {
      const [inWorkspace, inProject] = await Promise.all([
        this.get(`${workspace}/workspace-members/me/`, config),
        this.get(`${workspace}/projects/${claim.projectId}/project-members/me/`, config),
      ]);
      // the API answers 200 with an empty membership for outsiders, and the ids the browser
      // claims name the Redis keys, so both memberships must be active and match them
      return (
        inWorkspace.data?.is_active === true &&
        inWorkspace.data.workspace === claim.workspaceId &&
        inProject.data?.is_active === true &&
        inProject.data.workspace?.id === claim.workspaceId &&
        inProject.data.project?.id === claim.projectId &&
        inProject.data.member?.id === claim.userId
      );
    } catch {
      return false;
    }
  }
}
