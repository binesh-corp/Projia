/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { API_BASE_URL } from "@plane/constants";
// services
import { APIService } from "@/services/api.service";

export type TGitLink = {
  id: string;
  kind: "branch" | "commit" | "pull_request" | "review" | "pipeline";
  external_id: string;
  title: string;
  url: string;
  state: string;
  branch_name: string;
  target_branch: string;
  source: "auto" | "manual";
  repository_id: string;
  repository_full_name: string;
  provider: string;
  created_at: string;
  updated_at: string;
};

export type TGitRepositoryInPanel = {
  mapping_id: string;
  repository_id: string;
  provider: string;
  full_name: string;
  url: string;
  default_branch: string;
  webhook_installed: boolean;
  capabilities: Record<string, boolean | string>;
};

export type TGitDevelopmentPanel = {
  work_item_id: string;
  identifier: string;
  links: Record<TGitLink["kind"], TGitLink[]>;
  repositories: TGitRepositoryInPanel[];
};

export class GitService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async fetchDevelopmentPanel(
    workspaceSlug: string,
    projectId: string,
    workItemId: string
  ): Promise<TGitDevelopmentPanel> {
    return this.get(`/api/workspaces/${workspaceSlug}/projects/${projectId}/work-items/${workItemId}/git/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }
}
