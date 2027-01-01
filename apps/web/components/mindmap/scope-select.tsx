/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import type { TMindmap } from "@plane/types";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useAppRouter } from "@/hooks/use-app-router";
// services
import { MindmapService } from "@/services/mindmap.service";
// local imports
import { useMindmapAccess } from "./access";
import { mindmapUrl } from "./urls";

const mindmapService = new MindmapService();

type Props = { workspaceSlug: string; mindmap: TMindmap };

/** Which project a map belongs to, or the workspace; changing it moves the map and follows it. */
export const MindmapScopeSelect = observer(function MindmapScopeSelect({ workspaceSlug, mindmap }: Props) {
  const { t } = useTranslation();
  const router = useAppRouter();
  const { getProjectById } = useProject();
  const { canUseWorkspaceMaps, canWriteProject, targetProjects } = useMindmapAccess(workspaceSlug);
  const [isMoving, setIsMoving] = useState(false);

  const projectId = mindmap.project_id;
  const canWrite = projectId ? canWriteProject(projectId) : canUseWorkspaceMaps;
  const current = projectId ? getProjectById(projectId) : undefined;
  // the current project stays listed even if it could not be chosen now
  const projects =
    current && !targetProjects.some((p) => p.id === current.id) ? [current, ...targetProjects] : targetProjects;

  const move = (target: string | null) => {
    setIsMoving(true);
    mindmapService
      .move(workspaceSlug, projectId, mindmap.id, target)
      .then(() => router.push(mindmapUrl(workspaceSlug, target, mindmap.id)))
      .catch((err: { error?: string } | undefined) =>
        setToast({
          type: "error",
          title: t("common.toast.error"),
          message: err?.error ?? t("common.something_went_wrong_please_try_again"),
        })
      )
      .finally(() => setIsMoving(false));
  };

  return (
    <div className="flex min-w-0 items-center gap-2">
      <select
        aria-label={t("mindmap.scope")}
        className="max-w-56 min-w-0 rounded-md border border-subtle bg-surface-1 px-2 py-1 text-13 text-primary disabled:cursor-not-allowed disabled:opacity-60"
        value={projectId ?? ""}
        disabled={!canWrite || mindmap.is_locked || isMoving}
        title={mindmap.is_locked ? t("mindmap.locked") : undefined}
        onChange={(e) => move(e.target.value || null)}
      >
        {(canUseWorkspaceMaps || !projectId) && <option value="">{t("mindmap.workspace")}</option>}
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
      {mindmap.is_locked && canWrite && <span className="truncate text-11 text-tertiary">{t("mindmap.locked")}</span>}
    </div>
  );
});
