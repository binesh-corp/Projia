/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { lazy, Suspense, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { Loader } from "@plane/blocks/skeleton";
// hooks
import { useActiveProjectScope } from "@/components/navigation/active-project-scope";
import { useProject } from "@/hooks/store/use-project";
// local imports
import type { TReportProject } from "./home-project-report-card";
import { useWorkspaceFeatureAccess } from "./home-tabs-access";

/** Catalogue code of the project report flag (registered by billing migration 0027). */
export const PROJECT_REPORT_FLAG_CODE = "project_report";

const HomeProjectReportCard = lazy(() =>
  import("./home-project-report-card").then((module) => ({ default: module.HomeProjectReportCard }))
);

/**
 * Statistics of one project on the At a Glance tab: project status, module and work item charts for a
 * chosen attribute. One frame serves every project; the project is chosen in its header.
 */
export const HomeProjectReports = observer(function HomeProjectReports() {
  // router
  const { workspaceSlug } = useParams();
  // hooks
  const { joinedProjectIds, getProjectById } = useProject();
  // state
  const [chosenProjectId, setChosenProjectId] = useState<string | undefined>(undefined);
  const { activeProjectId, setActiveProjectId } = useActiveProjectScope(workspaceSlug?.toString());
  const { allowed } = useWorkspaceFeatureAccess(workspaceSlug?.toString(), PROJECT_REPORT_FLAG_CODE);

  // hidden while the flags load and when the workspace is refused the report
  if (!workspaceSlug || allowed !== true) return null;

  // the top bar's project wins; without one, the first project until one is chosen here
  const isScoped = !!activeProjectId && joinedProjectIds.includes(activeProjectId);
  const wantedId = isScoped ? activeProjectId : chosenProjectId;
  const projectId = wantedId && joinedProjectIds.includes(wantedId) ? wantedId : joinedProjectIds[0];
  if (!projectId) return null;
  const projects: TReportProject[] = joinedProjectIds.flatMap((id) => {
    const project = getProjectById(id);
    return project ? [{ id, name: project.name }] : [];
  });

  return (
    <Suspense
      fallback={
        <Loader className="space-y-3 rounded-lg border border-subtle bg-layer-1 p-4">
          <Loader.Item width="35%" height="20px" />
          <Loader.Item width="100%" height="96px" />
        </Loader>
      }
    >
      <HomeProjectReportCard
        workspaceSlug={workspaceSlug.toString()}
        projectId={projectId}
        projects={projects}
        // choosing here while a project is scoped moves the scope, so the two never disagree
        onProjectChange={isScoped ? setActiveProjectId : setChosenProjectId}
      />
    </Suspense>
  );
});
