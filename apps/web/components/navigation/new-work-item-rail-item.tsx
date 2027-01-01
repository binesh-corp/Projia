/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { AddWorkItemOutline } from "@makeplane/propel/icons";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
// components
import { AppSidebarItem } from "@/components/sidebar/sidebar-item";
// hooks
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";

/** The rail's way into the create work item dialog, from any page of the workspace. */
export const NewWorkItemRailItem = observer(function NewWorkItemRailItem({ showLabel }: { showLabel: boolean }) {
  const { t } = useTranslation();
  const { toggleCreateIssueModal } = useCommandPalette();
  const { joinedProjectIds } = useProject();
  const { allowPermissions } = useUserPermissions();
  // the same people as the side bar's "New work item"
  const canCreate =
    joinedProjectIds.length > 0 &&
    allowPermissions([EUserPermissions.ADMIN, EUserPermissions.MEMBER], EUserPermissionsLevel.WORKSPACE);
  const label = t("sidebar.new_work_item");

  return (
    <div className="flex justify-center" title={label}>
      <AppSidebarItem
        variant="button"
        item={{
          label,
          icon: (
            <>
              <AddWorkItemOutline className="size-5" aria-hidden />
              {!showLabel && <span className="sr-only">{label}</span>}
            </>
          ),
          showLabel,
          disabled: !canCreate,
          onClick: () => toggleCreateIssueModal(true),
        }}
      />
    </div>
  );
});
