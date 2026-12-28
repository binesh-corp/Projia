/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { ChevronDownOutline, CloseOutline, WorkItemsOutline } from "@makeplane/propel/icons";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useAppRouter } from "@/hooks/use-app-router";
// local
import { useActiveProjectScope } from "./active-project-scope";

/**
 * The project picker beside the workspace menu. It shows the project the user is working in, lets
 * them switch between their projects, and clears back to "all projects". A project page always
 * belongs to its project, so clearing is only offered outside of one.
 */
export const TopProjectSwitcher = observer(function TopProjectSwitcher() {
  // translation
  const { t } = useTranslation();
  // router
  const router = useAppRouter();
  const { workspaceSlug, projectId: routerProjectId } = useParams();
  const slug = workspaceSlug?.toString();
  const routeProjectId = routerProjectId?.toString();
  // states
  const [isOpen, setIsOpen] = useState(false);
  // store hooks
  const { getProjectById, joinedProjectIds } = useProject();
  const { activeProjectId, setActiveProjectId } = useActiveProjectScope(slug);

  // Inside a project, the scope follows that project.
  useEffect(() => {
    if (!routeProjectId || routeProjectId === activeProjectId) return;
    if (!joinedProjectIds.includes(routeProjectId)) return;
    setActiveProjectId(routeProjectId);
  }, [routeProjectId, activeProjectId, joinedProjectIds, setActiveProjectId]);

  // a remembered project the user has left is no scope any more
  useEffect(() => {
    if (!activeProjectId || joinedProjectIds.length === 0 || joinedProjectIds.includes(activeProjectId)) return;
    setActiveProjectId(null);
  }, [activeProjectId, joinedProjectIds, setActiveProjectId]);

  if (!slug) return null;

  const activeProject = activeProjectId ? getProjectById(activeProjectId) : undefined;
  const label = activeProject?.name ?? t("home.project_scope.all_projects");

  const handleSelect = (projectId: string | null) => {
    setIsOpen(false);
    setActiveProjectId(projectId);
    // When the user is inside another project, go to the work items of the chosen one.
    if (projectId && routeProjectId && projectId !== routeProjectId) {
      router.push(`/${slug}/projects/${projectId}/issues/`);
    }
  };

  return (
    <div className="flex h-full min-w-0 items-center gap-0.5">
      <Menu open={isOpen} onOpenChange={setIsOpen}>
        <MenuTrigger
          render={
            <button
              type="button"
              className={cn(
                "group/project-switcher flex h-8 max-w-44 min-w-0 items-center gap-1.5 rounded-sm px-1.5 text-body-xs-medium text-secondary outline-none hover:bg-layer-1 focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-inset",
                { "bg-layer-1": isOpen }
              )}
              aria-label={t("home.project_scope.label")}
              title={label}
            >
              {activeProject?.logo_props?.in_use ? (
                <span className="flex size-3.5 shrink-0 items-center justify-center">
                  <Logo logo={activeProject.logo_props} size={14} />
                </span>
              ) : (
                <WorkItemsOutline className="size-3.5 shrink-0 text-tertiary" />
              )}
              <span className="hidden truncate md:inline">{label}</span>
              {/* the name does not fit on a phone, so the short identifier stands in for it */}
              {activeProject && <span className="truncate md:hidden">{activeProject.identifier}</span>}
              <ChevronDownOutline
                className={cn("size-3.5 shrink-0 text-placeholder duration-300", { "rotate-180": isOpen })}
              />
            </button>
          }
        />
        <MenuContent side="bottom" align="start">
          <div className="max-h-80 w-64 overflow-y-auto">
            {!routeProjectId && (
              <MenuItem
                label={t("home.project_scope.all_projects")}
                selected={!activeProjectId}
                onClick={() => handleSelect(null)}
              />
            )}
            {joinedProjectIds.map((id) => {
              const project = getProjectById(id);
              if (!project) return null;
              return (
                <MenuItem
                  key={id}
                  label={project.name}
                  trailing={<span className="text-caption-sm-regular text-tertiary">{project.identifier}</span>}
                  selected={id === activeProjectId}
                  onClick={() => handleSelect(id)}
                />
              );
            })}
          </div>
        </MenuContent>
      </Menu>
      {activeProjectId && !routeProjectId && (
        <button
          type="button"
          className="flex size-6 shrink-0 items-center justify-center rounded-sm text-tertiary outline-none hover:bg-layer-1 hover:text-primary focus-visible:ring-2 focus-visible:ring-accent-strong"
          aria-label={t("home.project_scope.clear")}
          title={t("home.project_scope.clear")}
          onClick={() => handleSelect(null)}
        >
          <CloseOutline className="size-3.5" />
        </button>
      )}
    </div>
  );
});
