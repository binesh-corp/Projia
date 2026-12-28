/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
// plane imports
import { Tab, Tabs, TabsList } from "@makeplane/propel/components/tabs";
import { EIssueFilterType, USER_PROFILE_PROJECT_SEGREGATION } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { EIssuesStoreType, type TWorkItemFilterExpression } from "@plane/types";
// components
import { IssuePeekOverview } from "@/components/issues/peek-overview";
import { ProfileActivityView } from "@/components/profile/activity/view";
import { ProfileOverviewView } from "@/components/profile/overview/view";
import { ProfileUserProvider } from "@/components/profile/profile-user-context";
import { ProfileSidebar } from "@/components/profile/sidebar";
import { WorkItemFiltersHOC } from "@/components/work-item-filters/filters-hoc/base";
import { WorkItemFiltersRow } from "@/components/work-item-filters/filters-row";
// hooks
import { useCycle } from "@/hooks/store/use-cycle";
import { useIssues } from "@/hooks/store/use-issues";
import { useLabel } from "@/hooks/store/use-label";
import { useMember } from "@/hooks/store/use-member";
import { useModule } from "@/hooks/store/use-module";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useRouterParams } from "@/hooks/store/use-router-params";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
import useLocalStorage from "@/hooks/use-local-storage";
import { useWorkspaceIssueProperties } from "@/hooks/use-workspace-issue-properties";
// layouts
import { ProjectAuthWrapper } from "@/layouts/auth-layout/project-wrapper";
// services
import { UserService } from "@/services/user.service";
// local imports
import { dropProjectBoundConditions, getScopedDisplayFilters, MY_WORK_FILTERS } from "./helpers";
import { MyWorkLayoutRoot } from "./layout-root";
import { useMyWork } from "./use-my-work";

const userService = new UserService();

/** The project scope the saved filters were last used in, per workspace. */
const LAST_SCOPE_KEY = "my_work_last_scope";

/**
 * "My work": everything assigned to, created by or followed by the current user, laid out like a
 * project's work item board. One set of filters narrows the board and the summary counts alike.
 */
export const MyWorkRoot = observer(function MyWorkRoot() {
  const { t } = useTranslation();
  const { workspaceSlug, userId, projectId, section, sections, openSection, isWorkItemsSection, filtersKey } =
    useMyWork();
  // store hooks
  const { embeddedProjectId, setEmbeddedUserId, setEmbeddedProjectId } = useRouterParams();
  const {
    issuesFilter: { issueFilters, fetchFilters, updateFilterExpression, updateFilters },
  } = useIssues(EIssuesStoreType.PROFILE);
  const { joinedProjectIds } = useProject();
  const { getProjectCycleIds } = useCycle();
  const { getProjectModuleIds } = useModule();
  const { getProjectStateIds } = useProjectState();
  const { getProjectLabelIds, getWorkspaceLabelIds } = useLabel();
  const {
    project: { getProjectMemberIds },
    workspace: { getWorkspaceMemberIds },
  } = useMember();
  const { storedValue: lastScopes, setValue: setLastScopes } = useLocalStorage<Record<string, string>>(
    LAST_SCOPE_KEY,
    {}
  );
  const scope = projectId ?? "all";
  const isScopeApplied = lastScopes?.[workspaceSlug] === scope;

  // The work item stores read whose work, and in which project, from the route, which names neither
  // here. Set before the layouts run their effects, and undone when the page goes away.
  useLayoutEffect(() => {
    setEmbeddedUserId(userId);
    setEmbeddedProjectId(projectId ?? undefined);
    return () => {
      setEmbeddedUserId(undefined);
      setEmbeddedProjectId(undefined);
    };
  }, [userId, projectId, setEmbeddedUserId, setEmbeddedProjectId]);

  useWorkspaceIssueProperties(workspaceSlug);

  useSWR(
    workspaceSlug && userId ? `MY_WORK_FILTERS_${workspaceSlug}_${userId}` : null,
    () => fetchFilters(workspaceSlug, userId as string),
    { revalidateIfStale: false, revalidateOnFocus: false }
  );

  // Another project was picked: states, sprints and modules of the previous one cannot stay.
  const hasFilters = !!issueFilters;
  useEffect(() => {
    if (!userId || !hasFilters || isScopeApplied) return;
    const previous = lastScopes?.[workspaceSlug];
    if (previous && previous !== "all") {
      void updateFilterExpression(
        workspaceSlug,
        userId,
        dropProjectBoundConditions(issueFilters?.richFilters) as TWorkItemFilterExpression
      );
    }
    const patch = getScopedDisplayFilters(issueFilters?.displayFilters, !!projectId);
    if (patch) void updateFilters(workspaceSlug, undefined, EIssueFilterType.DISPLAY_FILTERS, patch, userId);
    setLastScopes({ ...lastScopes, [workspaceSlug]: scope });
    // runs once per scope: what it reads is the saved state at the moment the scope changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, hasFilters, isScopeApplied, scope]);

  const { data: userProjectsData } = useSWR(
    userId && section === "summary" ? USER_PROFILE_PROJECT_SEGREGATION(workspaceSlug, userId) : null,
    () => userService.getUserProfileProjectsSegregation(workspaceSlug, userId as string)
  );

  const isReady = isScopeApplied && embeddedProjectId === (projectId ?? undefined);
  if (!userId || !issueFilters || !isReady) return null;

  const projectIds = projectId ? [projectId] : joinedProjectIds;
  const hasFiltersRow = isWorkItemsSection || section === "summary";
  const richFilters = issueFilters.richFilters;
  const statsParams: Record<string, string> = {
    ...(richFilters && Object.keys(richFilters).length > 0 && { filters: JSON.stringify(richFilters) }),
    ...(projectId && { project: projectId }),
  };

  const content = (
    <WorkItemFiltersHOC
      entityType={EIssuesStoreType.PROFILE}
      entityId={filtersKey}
      filtersToShowByLayout={MY_WORK_FILTERS}
      initialWorkItemFilters={issueFilters}
      updateFilters={(expression: TWorkItemFilterExpression) =>
        updateFilterExpression(workspaceSlug, userId, expression)
      }
      workspaceSlug={workspaceSlug}
      projectId={projectId ?? undefined}
      projectIds={projectIds}
      memberIds={(projectId ? getProjectMemberIds(projectId, false) : getWorkspaceMemberIds(workspaceSlug)) ?? []}
      labelIds={(projectId ? getProjectLabelIds(projectId) : getWorkspaceLabelIds(workspaceSlug)) ?? []}
      cycleIds={projectIds.flatMap((id) => getProjectCycleIds(id) ?? [])}
      moduleIds={projectIds.flatMap((id) => getProjectModuleIds(id) ?? [])}
      stateIds={projectId ? (getProjectStateIds(projectId) ?? []) : undefined}
    >
      {({ filter }) => (
        <div className="relative flex h-full w-full flex-col overflow-hidden">
          <div className="flex h-12 shrink-0 items-end border-b border-subtle px-page-x">
            <Tabs variant="underline" value={section} onValueChange={(value) => openSection(String(value))}>
              <TabsList aria-label={t("profile.page_label")}>
                {sections.map((tab) => (
                  <Tab key={tab.key} value={tab.key} label={t(tab.i18n_label)} />
                ))}
              </TabsList>
            </Tabs>
          </div>
          {hasFiltersRow && filter && <WorkItemFiltersRow filter={filter} />}
          <div className="relative flex min-h-0 w-full flex-1 overflow-hidden">
            <div key={scope} className="relative h-full min-w-0 flex-1 overflow-auto bg-surface-1">
              {section === "summary" && <ProfileOverviewView params={statsParams} />}
              {section === "activity" && <ProfileActivityView />}
              {isWorkItemsSection && (
                <MyWorkLayoutRoot
                  layout={issueFilters.displayFilters?.layout}
                  section={section}
                  workspaceSlug={workspaceSlug}
                />
              )}
            </div>
            {section === "summary" && <ProfileSidebar userProjectsData={userProjectsData} />}
          </div>
          <IssuePeekOverview />
        </div>
      )}
    </WorkItemFiltersHOC>
  );

  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROFILE}>
      <ProfileUserProvider userId={userId} openSection={openSection}>
        {projectId ? (
          <ProjectAuthWrapper workspaceSlug={workspaceSlug} projectId={projectId}>
            {content}
          </ProjectAuthWrapper>
        ) : (
          content
        )}
      </ProfileUserProvider>
    </IssuesStoreContext.Provider>
  );
});
