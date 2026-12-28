/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// types
import { API_BASE_URL } from "@plane/constants";
import type {
  TCycleMindmap,
  TMindmap,
  TMindmapLink,
  TMindmapListItem,
  TMindmapNode,
  TMindmapTaskPreview,
} from "@plane/types";
// services
import { APIService } from "@/services/api.service";

export class MindmapService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  /** No project: the workspace's own maps, and for `list` every map the user can see. */
  private basePath(workspaceSlug: string, projectId: string | null): string {
    return projectId
      ? `/api/workspaces/${workspaceSlug}/projects/${projectId}/mindmaps/`
      : `/api/workspaces/${workspaceSlug}/mindmaps/`;
  }

  async move(
    workspaceSlug: string,
    projectId: string | null,
    mindmapId: string,
    targetProjectId: string | null
  ): Promise<TMindmap> {
    return this.post(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/move/`, { project_id: targetProjectId })
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async list(workspaceSlug: string, projectId: string | null): Promise<TMindmapListItem[]> {
    return this.get(this.basePath(workspaceSlug, projectId))
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async create(workspaceSlug: string, projectId: string | null, name: string): Promise<TMindmap> {
    return this.post(this.basePath(workspaceSlug, projectId), { name })
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async retrieve(workspaceSlug: string, projectId: string | null, mindmapId: string): Promise<TMindmap> {
    return this.get(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async rename(workspaceSlug: string, projectId: string | null, mindmapId: string, name: string): Promise<TMindmap> {
    return this.patch(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/`, { name })
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async remove(workspaceSlug: string, projectId: string | null, mindmapId: string): Promise<void> {
    return this.delete(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async createNode(
    workspaceSlug: string,
    projectId: string | null,
    mindmapId: string,
    data: { parent_id: string | null; text: string; module_id: string | null; is_task?: boolean }
  ): Promise<TMindmapNode> {
    return this.post(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/nodes/`, data)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async updateNode(
    workspaceSlug: string,
    projectId: string | null,
    mindmapId: string,
    nodeId: string,
    data: Partial<
      Pick<TMindmapNode, "text" | "parent_id" | "position" | "module_id" | "color" | "is_task" | "assignee_ids">
    > & { issue_id?: string | null }
  ): Promise<TMindmapNode> {
    return this.patch(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/nodes/${nodeId}/`, data)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async deleteNode(workspaceSlug: string, projectId: string | null, mindmapId: string, nodeId: string): Promise<void> {
    return this.delete(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/nodes/${nodeId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async createLink(
    workspaceSlug: string,
    projectId: string | null,
    mindmapId: string,
    data: { source_id: string; target_id: string; label: string }
  ): Promise<TMindmapLink> {
    return this.post(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/links/`, data)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async updateLink(
    workspaceSlug: string,
    projectId: string | null,
    mindmapId: string,
    linkId: string,
    label: string
  ): Promise<TMindmapLink> {
    return this.patch(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/links/${linkId}/`, { label })
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async deleteLink(workspaceSlug: string, projectId: string | null, mindmapId: string, linkId: string): Promise<void> {
    return this.delete(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/links/${linkId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async fillFromModules(
    workspaceSlug: string,
    projectId: string,
    mindmapId: string
  ): Promise<{ added: number; mindmap: TMindmap }> {
    return this.post(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/fill-from-modules/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async previewTasks(workspaceSlug: string, projectId: string, mindmapId: string): Promise<TMindmapTaskPreview> {
    return this.get(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/create-tasks/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async createTasks(
    workspaceSlug: string,
    projectId: string,
    mindmapId: string,
    addToActiveCycle: boolean
  ): Promise<{ created: number; skipped: number; mindmap: TMindmap }> {
    return this.post(`${this.basePath(workspaceSlug, projectId)}${mindmapId}/create-tasks/`, {
      add_to_active_cycle: addToActiveCycle,
    })
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async listByCycle(workspaceSlug: string, projectId: string, cycleId: string): Promise<TCycleMindmap[]> {
    return this.get(`/api/workspaces/${workspaceSlug}/projects/${projectId}/cycles/${cycleId}/mindmaps/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }
}
