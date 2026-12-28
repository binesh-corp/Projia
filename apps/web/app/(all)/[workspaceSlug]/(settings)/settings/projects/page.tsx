/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
import { observer } from "mobx-react";
import { useTheme } from "next-themes";
// plane imports
import { Button } from "@makeplane/propel/components/button";
// assets
import ProjectDarkEmptyState from "@/app/assets/empty-state/project-settings/no-projects-dark.png?url";
import ProjectLightEmptyState from "@/app/assets/empty-state/project-settings/no-projects-light.png?url";
// hooks
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { useParams } from "next/navigation";

function ProjectSettingsPage() {
  const { t } = useTranslation();
  // store hooks
  const { resolvedTheme } = useTheme();
  const { toggleCreateProjectModal } = useCommandPalette();
  const { workspaceSlug } = useParams();
  const { hasCapability } = useEffectiveCapabilities(workspaceSlug?.toString());
  // the button is there for everyone until the matrix says otherwise
  const canCreateProject = hasCapability("project.create", true);
  // derived values
  const resolvedPath = resolvedTheme === "dark" ? ProjectDarkEmptyState : ProjectLightEmptyState;
  return (
    <div className="mx-auto flex h-full max-w-[480px] flex-col items-center justify-center gap-4">
      <img src={resolvedPath} alt={t("ui.shell.no_projects.title")} />
      <div className="text-body-md-semibold text-tertiary">{t("ui.shell.no_projects.title")}</div>
      <div className="text-center text-body-xs-regular text-tertiary">{t("ui.shell.no_projects.description")}</div>
      <div className="flex gap-2">
        {canCreateProject && (
          <Button
            variant="primary"
            size="sm"
            stretch="auto"
            label={t("workspace_projects.empty_state.general.primary_button.text")}
            onClick={() => toggleCreateProjectModal(true)}
          />
        )}
      </div>
    </div>
  );
}

export default observer(ProjectSettingsPage);
