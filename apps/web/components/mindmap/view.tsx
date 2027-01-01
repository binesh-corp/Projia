/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import useSWR from "swr";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TMindmap } from "@plane/types";
// components
import { PageHead } from "@/components/core/page-title";
// hooks
import { useProject } from "@/hooks/store/use-project";
// services
import { MindmapService } from "@/services/mindmap.service";
// local imports
import { MindmapCanvas } from "./canvas";
import { MindmapGuide } from "./guide-dialog";
import { MindmapScopeSelect } from "./scope-select";
import { mindmapKey } from "./use-mindmap";

const mindmapService = new MindmapService();

type Props = { workspaceSlug: string; projectId: string | null; mindmapId: string };

/** One open map: its name and scope above the canvas. */
export const MindmapView = observer(function MindmapView({ workspaceSlug, projectId, mindmapId }: Props) {
  const { t } = useTranslation();
  const { getProjectById } = useProject();
  // same SWR key as the canvas hook, so the request is shared
  const { data: mindmap, error } = useSWR<TMindmap>(mindmapKey(workspaceSlug, projectId, mindmapId), () =>
    mindmapService.retrieve(workspaceSlug, projectId, mindmapId)
  );
  const project = projectId ? getProjectById(projectId) : undefined;
  const scopeName = projectId ? project?.name : t("mindmap.workspace");
  const isTurnedOff = project?.mindmap_view === false;

  return (
    <>
      <PageHead title={scopeName && mindmap?.name ? `${scopeName} - ${mindmap.name}` : undefined} />
      <div className="flex h-full w-full flex-col">
        {mindmap && !isTurnedOff && (
          <div className="flex items-center justify-between gap-3 border-b border-subtle px-4 py-1.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="truncate text-body-sm-medium text-primary">{mindmap.name}</span>
              <MindmapScopeSelect workspaceSlug={workspaceSlug} mindmap={mindmap} />
            </div>
            <MindmapGuide />
          </div>
        )}
        {isTurnedOff ? (
          <p className="p-6 text-13 text-tertiary">{t("mindmap.disabled")}</p>
        ) : error ? (
          <p className="p-6 text-13 text-tertiary">{t("common.something_went_wrong_please_try_again")}</p>
        ) : (
          <div className="relative min-h-0 w-full flex-1">
            <MindmapCanvas workspaceSlug={workspaceSlug} projectId={projectId} mindmapId={mindmapId} />
          </div>
        )}
      </div>
    </>
  );
});
