/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@plane/hooks", () => ({ useOutsideClickDetector: () => {} }));
vi.mock("@/hooks/store/use-app-theme", () => ({ useAppTheme: () => ({ sidebarCollapsed: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1280, 800] }));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => ({ allowPermissions: () => true }) }));
vi.mock("@/hooks/store/use-favorite", () => ({ useFavorite: () => ({ groupedFavorites: {} }) }));
vi.mock("@/hooks/use-platform-template", () => ({ usePlatformTemplate: () => "modern" }));
vi.mock("@/hooks/use-workspace-paths", () => ({
  useWorkspacePaths: () => ({ isProjectsHubPath: false, isWorkSpacesHubPath: false, isTeamsHubPath: true }),
}));
vi.mock("@/components/navigation/customize-navigation-dialog", () => ({ CustomizeNavigationDialog: () => null }));
vi.mock("@/components/workspace/edition-badge", () => ({ WorkspaceEditionBadge: () => null }));
vi.mock("@/components/workspace/sidebar/favorites/favorites-menu", () => ({ SidebarFavoritesMenu: () => null }));
vi.mock("@/components/workspace/sidebar/projects-list", () => ({ SidebarProjectsList: () => null }));
vi.mock("@/components/workspace/sidebar/quick-actions", () => ({ SidebarQuickActions: () => null }));
vi.mock("@/components/workspace/sidebar/sidebar-menu-items", () => ({ SidebarMenuItems: () => null }));
vi.mock("@/components/teams/teams-sidebar-menu", () => ({ TeamsSidebarMenu: () => null }));
vi.mock("./sidebar-toggle-button", () => ({ AppSidebarToggleButton: () => null }));

const { AppSidebar } = await import("@/app/(all)/[workspaceSlug]/(projects)/sidebar");

describe("the side bar header", () => {
  it("offers the navigation settings on the Teams hub too", () => {
    const view = render(<AppSidebar />);

    expect(view.getByRole("button", { name: "customize_navigation" })).toBeTruthy();
  });
});
