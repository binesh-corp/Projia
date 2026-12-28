/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import Link from "next/link";
import useSWR from "swr";
import { useTranslation } from "@plane/i18n";
import { useProject } from "@/hooks/store/use-project";
import { MindmapService } from "@/services/mindmap.service";

const mindmapService = new MindmapService();

type Props = { workspaceSlug: string; projectId: string; cycleId: string };

/** The mind maps whose tasks are in this sprint, one click away. Nothing is shown when there is none. */
export const CycleMindmaps = observer(function CycleMindmaps({ workspaceSlug, projectId, cycleId }: Props) {
  const { t } = useTranslation();
  const { getProjectById } = useProject();
  const enabled = getProjectById(projectId)?.mindmap_view !== false;
  const { data } = useSWR(
    enabled ? ["cycle-mindmaps", workspaceSlug, projectId, cycleId] : null,
    () => mindmapService.listByCycle(workspaceSlug, projectId, cycleId),
    // a plan without mind maps answers 403; do not keep asking
    { shouldRetryOnError: false }
  );

  if (!data?.length) return null;

  return (
    <div className="flex flex-col gap-1.5 border-t border-subtle pt-3">
      <p className="text-12 font-medium text-tertiary">{t("mindmap.cycle_maps")}</p>
      {data.map((map) => (
        <Link
          key={map.id}
          href={`/${workspaceSlug}/projects/${projectId}/mindmaps/${map.id}`}
          className="flex items-center justify-between gap-2 rounded-md border border-subtle px-2.5 py-1.5 text-13 text-primary hover:border-accent-strong hover:bg-layer-1-hover"
        >
          <span className="truncate">{map.name}</span>
          <span className="shrink-0 text-11 text-tertiary">{t("mindmap.task_count", { count: map.task_count })}</span>
        </Link>
      ))}
    </div>
  );
});
