/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { EIssueLayoutTypes } from "@plane/types";
// components
import { BaseCalendarRoot } from "@/components/issues/issue-layouts/calendar/base-calendar-root";
import { BaseGanttRoot } from "@/components/issues/issue-layouts/gantt";
import { ProfileIssuesKanBanLayout } from "@/components/issues/issue-layouts/kanban/roots/profile-issues-root";
import { ProfileIssuesListLayout } from "@/components/issues/issue-layouts/list/roots/profile-issues-root";
import { ProjectIssueQuickActions } from "@/components/issues/issue-layouts/quick-action-dropdowns";
import { BaseSpreadsheetRoot } from "@/components/issues/issue-layouts/spreadsheet/base-spreadsheet-root";
// hooks
import { useUserPermissions } from "@/hooks/store/user";

type Props = {
  layout: EIssueLayoutTypes | undefined;
  section: string;
  workspaceSlug: string;
};

/** The work items of "My work" in the chosen layout: the same views a project's board has. */
export const MyWorkLayoutRoot = observer(function MyWorkLayoutRoot({ layout, section, workspaceSlug }: Props) {
  const { allowPermissions } = useUserPermissions();
  const canEditPropertiesBasedOnProject = (projectId: string) =>
    allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspaceSlug,
      projectId
    );

  switch (layout) {
    case EIssueLayoutTypes.LIST:
      return <ProfileIssuesListLayout viewId={section} />;
    case EIssueLayoutTypes.KANBAN:
      return <ProfileIssuesKanBanLayout viewId={section} />;
    case EIssueLayoutTypes.CALENDAR:
      return (
        <BaseCalendarRoot
          QuickActions={ProjectIssueQuickActions}
          canEditPropertiesBasedOnProject={canEditPropertiesBasedOnProject}
          viewId={section}
        />
      );
    case EIssueLayoutTypes.SPREADSHEET:
      return (
        <BaseSpreadsheetRoot
          QuickActions={ProjectIssueQuickActions}
          canEditPropertiesBasedOnProject={canEditPropertiesBasedOnProject}
          viewId={section}
        />
      );
    case EIssueLayoutTypes.GANTT:
      return <BaseGanttRoot viewId={section} />;
    default:
      return null;
  }
});
