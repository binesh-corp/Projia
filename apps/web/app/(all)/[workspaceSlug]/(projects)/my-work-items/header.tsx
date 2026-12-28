/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Header } from "@plane/blocks/layout";
import { Button } from "@makeplane/propel/components/button";
import { YourWorkOutline } from "@makeplane/propel/icons";
import { EIssueFilterType } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import {
  EIssuesStoreType,
  type EIssueLayoutTypes,
  type IIssueDisplayFilterOptions,
  type IIssueDisplayProperties,
} from "@plane/types";
// components
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { DisplayFiltersSelection, FiltersDropdown, LayoutSelection } from "@/components/issues/issue-layouts/filters";
import { getMyWorkLayoutOptions, MY_WORK_LAYOUTS } from "@/components/my-work/helpers";
import { useMyWork } from "@/components/my-work/use-my-work";
import { WorkItemFiltersToggle } from "@/components/work-item-filters/filters-toggle";
// hooks
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useIssues } from "@/hooks/store/use-issues";
import { useProject } from "@/hooks/store/use-project";

export const MyWorkItemsHeader = observer(function MyWorkItemsHeader() {
  const { t } = useTranslation();
  const { workspaceSlug, userId, projectId, section, isWorkItemsSection, filtersKey } = useMyWork();
  const {
    issuesFilter: { issueFilters, updateFilters },
  } = useIssues(EIssuesStoreType.PROFILE);
  const { toggleCreateIssueModal } = useCommandPalette();
  const { getProjectById } = useProject();

  const project = projectId ? getProjectById(projectId) : undefined;
  const activeLayout = issueFilters?.displayFilters?.layout;

  const update = (
    type: EIssueFilterType.DISPLAY_FILTERS | EIssueFilterType.DISPLAY_PROPERTIES,
    value: Partial<IIssueDisplayFilterOptions> | Partial<IIssueDisplayProperties>
  ) => {
    if (userId) void updateFilters(workspaceSlug, undefined, type, value, userId);
  };

  return (
    <Header>
      <Header.LeftItem>
        <Breadcrumbs>
          <Breadcrumbs.Item
            component={
              <BreadcrumbLink
                label={t("home.tabs.my_work")}
                icon={<YourWorkOutline className="h-4 w-4 text-tertiary" />}
              />
            }
          />
        </Breadcrumbs>
      </Header.LeftItem>
      <Header.RightItem>
        {isWorkItemsSection && (
          <LayoutSelection
            layouts={MY_WORK_LAYOUTS}
            onChange={(layout: EIssueLayoutTypes) => update(EIssueFilterType.DISPLAY_FILTERS, { layout })}
            selectedLayout={activeLayout}
          />
        )}
        {(isWorkItemsSection || section === "summary") && filtersKey && (
          <WorkItemFiltersToggle entityType={EIssuesStoreType.PROFILE} entityId={filtersKey} />
        )}
        {isWorkItemsSection && activeLayout && (
          <FiltersDropdown title={t("common.display")} placement="bottom-end">
            <DisplayFiltersSelection
              layoutDisplayFiltersOptions={getMyWorkLayoutOptions(activeLayout, !!projectId)}
              displayFilters={issueFilters?.displayFilters ?? {}}
              handleDisplayFiltersUpdate={(value) => update(EIssueFilterType.DISPLAY_FILTERS, value)}
              displayProperties={issueFilters?.displayProperties ?? {}}
              handleDisplayPropertiesUpdate={(value) => update(EIssueFilterType.DISPLAY_PROPERTIES, value)}
              cycleViewDisabled={!project?.cycle_view}
              moduleViewDisabled={!project?.module_view}
            />
          </FiltersDropdown>
        )}
        {isWorkItemsSection && section !== "subscribed" && (
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            label={t("issue.add.label")}
            onClick={() => toggleCreateIssueModal(true, EIssuesStoreType.PROFILE)}
          />
        )}
      </Header.RightItem>
    </Header>
  );
});
