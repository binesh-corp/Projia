/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import useSWR from "swr";
// plane imports
import { ISSUE_DISPLAY_FILTERS_BY_PAGE } from "@plane/constants";
import { EIssuesStoreType, type TWorkItemFilterExpression } from "@plane/types";
// components
import { useActiveProjectScope, withProjectScope } from "@/components/navigation/active-project-scope";
import { IssuePeekOverview } from "@/components/issues/peek-overview";
import { WorkspaceActiveLayout } from "@/components/views/helper";
import { WorkspaceLevelWorkItemFiltersHOC } from "@/components/work-item-filters/filters-hoc/workspace-level";
import { WorkItemFiltersRow } from "@/components/work-item-filters/filters-row";
// hooks
import { useIssues } from "@/hooks/store/use-issues";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";

/**
 * The workspace "assigned" global view. Its work items are resolved on the server for the
 * current user, so this tab does not depend on a route param (unlike the profile pages).
 */
const MY_ISSUES_VIEW_ID = "assigned";

export const HomeMyIssues = observer(function HomeMyIssues() {
  // router
  const { workspaceSlug: routerWorkspaceSlug } = useParams();
  const workspaceSlug = routerWorkspaceSlug ? routerWorkspaceSlug.toString() : undefined;
  // state
  const [isLoading, setIsLoading] = useState(false);
  // store hooks
  const {
    issuesFilter: { filters, fetchFilters, updateFilterExpression },
    issues: { clear, groupedIssueIds, fetchIssues, fetchNextIssues },
  } = useIssues(EIssuesStoreType.GLOBAL);
  // derived values
  const issueFilters = filters?.[MY_ISSUES_VIEW_ID];
  const activeLayout = issueFilters?.displayFilters?.layout;
  // the project picked in the top bar; without one, the work items are grouped by project
  const { activeProjectId } = useActiveProjectScope(workspaceSlug);
  const appliedProjectScopeRef = useRef<string | null | undefined>(undefined);
  const hasFilters = !!issueFilters;

  useEffect(() => {
    if (!workspaceSlug || !hasFilters) return;
    if (appliedProjectScopeRef.current === activeProjectId) return;
    appliedProjectScopeRef.current = activeProjectId;

    updateFilterExpression(
      workspaceSlug,
      MY_ISSUES_VIEW_ID,
      withProjectScope(issueFilters?.richFilters, activeProjectId) as TWorkItemFilterExpression
    );
    // only a change of the picked project applies the scope; the user's own filters stay in control
  }, [workspaceSlug, activeProjectId, hasFilters]);

  const { isLoading: issuesLoading } = useSWR(
    workspaceSlug ? `HOME_MY_ISSUES_${workspaceSlug}` : null,
    async () => {
      if (!workspaceSlug) return;
      clear();
      setIsLoading(true);
      await fetchFilters(workspaceSlug, MY_ISSUES_VIEW_ID);
      await fetchIssues(workspaceSlug, MY_ISSUES_VIEW_ID, groupedIssueIds ? "mutation" : "init-loader", {
        canGroup: false,
        perPageCount: 100,
      });
      setIsLoading(false);
    },
    { revalidateIfStale: false, revalidateOnFocus: false }
  );

  if (!workspaceSlug) return null;

  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.GLOBAL}>
      <WorkspaceLevelWorkItemFiltersHOC
        entityId={MY_ISSUES_VIEW_ID}
        entityType={EIssuesStoreType.GLOBAL}
        filtersToShowByLayout={ISSUE_DISPLAY_FILTERS_BY_PAGE.my_issues.filters}
        initialWorkItemFilters={issueFilters}
        updateFilters={updateFilterExpression.bind(updateFilterExpression, workspaceSlug, MY_ISSUES_VIEW_ID)}
        workspaceSlug={workspaceSlug}
      >
        {({ filter: homeWorkItemsFilter }) => (
          <div className="flex h-full w-full flex-col">
            {homeWorkItemsFilter && <WorkItemFiltersRow filter={homeWorkItemsFilter} />}
            <div className="relative h-full w-full overflow-hidden">
              <WorkspaceActiveLayout
                activeLayout={activeLayout}
                isDefaultView={false}
                isLoading={isLoading}
                toggleLoading={setIsLoading}
                workspaceSlug={workspaceSlug}
                globalViewId={MY_ISSUES_VIEW_ID}
                routeFilters={{}}
                fetchNextPages={() => fetchNextIssues(workspaceSlug, MY_ISSUES_VIEW_ID)}
                globalViewsLoading={false}
                issuesLoading={issuesLoading}
                groupByProject={!activeProjectId}
              />
            </div>
          </div>
        )}
      </WorkspaceLevelWorkItemFiltersHOC>
      {/* peek overview */}
      <IssuePeekOverview />
    </IssuesStoreContext.Provider>
  );
});
