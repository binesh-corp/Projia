/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { API_BASE_URL } from "@plane/constants";
// services
import { APIService } from "@/services/api.service";
// types
import type {
  TGitAutomationRule,
  TGitAutomationRulePayload,
  TGitBranch,
  TGitConnection,
  TGitConnectionPayload,
  TGitConnectionUpdatePayload,
  TGitCreateBranchPayload,
  TGitCreatePullRequestPayload,
  TGitCreatedBranch,
  TGitDevelopmentPanel,
  TGitLink,
  TGitLinkRepositoryPayload,
  TGitManualLinkPayload,
  TGitMapping,
  TGitPullRequest,
  TGitRemoteRepository,
} from "@/components/git/types";

export class GitService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async listConnections(slug: string): Promise<TGitConnection[]> {
    return this.get(`/api/workspaces/${slug}/git/connections/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async createConnection(slug: string, data: TGitConnectionPayload): Promise<TGitConnection> {
    return this.post(`/api/workspaces/${slug}/git/connections/`, data)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async updateConnection(slug: string, id: string, data: TGitConnectionUpdatePayload): Promise<TGitConnection> {
    return this.patch(`/api/workspaces/${slug}/git/connections/${id}/`, data)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async deleteConnection(slug: string, id: string): Promise<void> {
    return this.delete(`/api/workspaces/${slug}/git/connections/${id}/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async verifyConnection(slug: string, id: string): Promise<{ status: string; account: Record<string, unknown> }> {
    return this.post(`/api/workspaces/${slug}/git/connections/${id}/verify/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async listRemoteRepositories(slug: string, id: string, page: number): Promise<TGitRemoteRepository[]> {
    return this.get(`/api/workspaces/${slug}/git/connections/${id}/repositories/`, { params: { page } })
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async listRepositories(slug: string, projectId: string): Promise<TGitMapping[]> {
    return this.get(`/api/workspaces/${slug}/projects/${projectId}/git/repositories/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async linkRepository(slug: string, projectId: string, data: TGitLinkRepositoryPayload): Promise<TGitMapping> {
    return this.post(`/api/workspaces/${slug}/projects/${projectId}/git/repositories/`, data)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async unlinkRepository(slug: string, projectId: string, mappingId: string): Promise<void> {
    return this.delete(`/api/workspaces/${slug}/projects/${projectId}/git/repositories/${mappingId}/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async syncRepository(slug: string, projectId: string, mappingId: string): Promise<{ status: string }> {
    return this.post(`/api/workspaces/${slug}/projects/${projectId}/git/repositories/${mappingId}/sync/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async listBranches(slug: string, projectId: string, mappingId: string): Promise<TGitBranch[]> {
    return this.get(`/api/workspaces/${slug}/projects/${projectId}/git/repositories/${mappingId}/branches/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async listRules(slug: string, projectId: string): Promise<TGitAutomationRule[]> {
    return this.get(`/api/workspaces/${slug}/projects/${projectId}/git/automation-rules/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async createRule(slug: string, projectId: string, data: TGitAutomationRulePayload): Promise<TGitAutomationRule> {
    return this.post(`/api/workspaces/${slug}/projects/${projectId}/git/automation-rules/`, data)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async updateRule(
    slug: string,
    projectId: string,
    ruleId: string,
    data: TGitAutomationRulePayload
  ): Promise<TGitAutomationRule> {
    return this.patch(`/api/workspaces/${slug}/projects/${projectId}/git/automation-rules/${ruleId}/`, data)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async deleteRule(slug: string, projectId: string, ruleId: string): Promise<void> {
    return this.delete(`/api/workspaces/${slug}/projects/${projectId}/git/automation-rules/${ruleId}/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async fetchDevelopmentPanel(slug: string, projectId: string, workItemId: string): Promise<TGitDevelopmentPanel> {
    return this.get(`/api/workspaces/${slug}/projects/${projectId}/work-items/${workItemId}/git/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async addLink(slug: string, projectId: string, workItemId: string, data: TGitManualLinkPayload): Promise<TGitLink> {
    return this.post(`/api/workspaces/${slug}/projects/${projectId}/work-items/${workItemId}/git/`, data)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async deleteLink(slug: string, projectId: string, linkId: string): Promise<void> {
    return this.delete(`/api/workspaces/${slug}/projects/${projectId}/git/links/${linkId}/`)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async createBranch(slug: string, projectId: string, data: TGitCreateBranchPayload): Promise<TGitCreatedBranch> {
    return this.post(`/api/workspaces/${slug}/projects/${projectId}/git/branches/`, data)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async createPullRequest(
    slug: string,
    projectId: string,
    data: TGitCreatePullRequestPayload
  ): Promise<TGitPullRequest & { linked_work_items: string[] }> {
    return this.post(`/api/workspaces/${slug}/projects/${projectId}/git/pull-requests/`, data)
      .then((res) => res?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }
}
