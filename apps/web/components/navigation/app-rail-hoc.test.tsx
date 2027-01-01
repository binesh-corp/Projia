/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  template: "modern" as string,
  role: 20,
  dashboardAllowed: true as boolean | undefined,
  teamDashboard: false,
  chat: true,
  unread: 0,
  mindmaps: true,
  pathname: "/acme/",
}));
const captured = vi.hoisted(() => ({
  labels: [] as string[],
  hrefs: {} as Record<string, string | undefined>,
  active: [] as string[],
  badges: {} as Record<string, number | undefined>,
}));

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ workspaceSlug: "acme" }),
  usePathname: () => state.pathname,
}));
vi.mock("@/hooks/store/use-chat", () => ({ useChat: () => ({ totalUnread: state.unread }) }));
vi.mock("@/hooks/use-workspace-feature-flag", () => ({ useWorkspaceFeatureFlag: () => () => state.chat }));
vi.mock("@/hooks/use-platform-template", () => ({
  usePlatformTemplate: () => state.template,
}));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => ({ allowPermissions: (access: number[]) => access.includes(state.role) }),
}));
vi.mock("@/components/home/home-tabs-access", () => ({
  useWorkspaceFeatureAccess: () => ({ isLoading: false, allowed: state.dashboardAllowed }),
}));
vi.mock("@/components/team-dashboard/access", () => ({ useTeamDashboardAccess: () => state.teamDashboard }));
vi.mock("@/hooks/use-workspace-paths", () => ({
  useWorkspacePaths: () => ({
    isProjectsPath: true,
    isNotificationsPath: false,
    isProjectsHubPath: false,
    isWorkSpacesHubPath: false,
    isTeamsHubPath: false,
  }),
}));

vi.mock("@/components/mindmap/access", () => ({
  useMindmapAccess: () => ({ canUseWorkspaceMaps: state.mindmaps }),
}));

import { withDockItems } from "./app-rail-hoc";

function Wrapped(props: {
  dockItems: { label: string; href?: string; shouldRender: boolean; isActive?: boolean; badge?: number }[];
}) {
  const rendered = props.dockItems.filter((item) => item.shouldRender);
  captured.labels = rendered.map((item) => item.label);
  captured.hrefs = Object.fromEntries(rendered.map((item) => [item.label, item.href]));
  captured.active = rendered.filter((item) => item.isActive).map((item) => item.label);
  captured.badges = Object.fromEntries(rendered.map((item) => [item.label, item.badge]));
  return null;
}

const Rail = withDockItems(Wrapped);

describe("withDockItems", () => {
  beforeEach(() => {
    state.template = "modern";
    state.role = 20;
    state.dashboardAllowed = true;
    state.teamDashboard = false;
    state.chat = true;
    state.unread = 0;
    state.mindmaps = true;
    state.pathname = "/acme/";
    captured.labels = [];
    captured.hrefs = {};
  });

  it("opens Teams on its dashboard for those who may see it, and on Roles for everyone else", () => {
    render(<Rail />);
    expect(captured.hrefs["sidebar.teams"]).toBe("/acme/teams/roles/");

    state.teamDashboard = true;
    render(<Rail />);
    expect(captured.hrefs["sidebar.teams"]).toBe("/acme/teams/dashboard/");
  });

  it("opens the company dashboard from Work Spaces for an admin whose plan includes it", () => {
    render(<Rail />);

    expect(captured.hrefs["sidebar.work_spaces"]).toBe("/acme/dashboard/");
  });

  it("opens the Views list from Work Spaces when the dashboard is not in the plan", () => {
    state.dashboardAllowed = false;
    render(<Rail />);

    expect(captured.hrefs["sidebar.work_spaces"]).toBe("/acme/workspace-views/");
  });

  it("opens the Views list from Work Spaces for a member, even when the plan includes the dashboard", () => {
    state.role = 15;
    render(<Rail />);

    expect(captured.hrefs["sidebar.work_spaces"]).toBe("/acme/workspace-views/");
  });

  it("opens the Views list until the flags load, so the link does not flash", () => {
    state.dashboardAllowed = undefined;
    render(<Rail />);

    expect(captured.hrefs["sidebar.work_spaces"]).toBe("/acme/workspace-views/");
  });

  it("lists Teams above Projects in the modern rail", () => {
    render(<Rail />);

    expect(captured.labels).toEqual([
      "sidebar.home",
      "home.tabs.my_work",
      "sidebar.work_spaces",
      "sidebar.teams",
      "sidebar.projects",
      "mindmap.title",
      "chat.menu",
    ]);
  });

  it("keeps the single Projects item on the other templates", () => {
    state.template = "classic";

    render(<Rail />);

    expect(captured.labels).toEqual(["sidebar.projects", "home.tabs.my_work", "mindmap.title", "chat.menu"]);
  });

  it("opens Chat below Projects, with everything unread on it", () => {
    state.unread = 3;
    render(<Rail />);

    expect(captured.hrefs["chat.menu"]).toBe("/acme/chat/");
    expect(captured.badges["chat.menu"]).toBe(3);
  });

  it("marks Chat, not Home, on the chat screens", () => {
    state.pathname = "/acme/chat/c1/";
    render(<Rail />);

    expect(captured.active).toEqual(["chat.menu"]);
  });

  it("has no Chat when the plan does not include it", () => {
    state.chat = false;
    render(<Rail />);

    expect(captured.labels).not.toContain("chat.menu");
  });

  it.each(["modern", "classic"])("offers My work in the %s rail, and only there marks it active", (template) => {
    state.template = template;
    state.pathname = "/acme/my-work-items/";

    render(<Rail />);

    expect(captured.hrefs["home.tabs.my_work"]).toBe("/acme/my-work-items/");
    expect(captured.active).toEqual(["home.tabs.my_work"]);
  });

  it.each(["modern", "classic"])("offers Mindmap in the %s rail, and only there marks it active", (template) => {
    state.template = template;
    state.pathname = "/acme/mindmaps/m1/";

    render(<Rail />);

    expect(captured.hrefs["mindmap.title"]).toBe("/acme/mindmaps/");
    expect(captured.active).toEqual(["mindmap.title"]);
  });

  it("has no Mindmap for those who may not use workspace maps", () => {
    state.mindmaps = false;

    render(<Rail />);

    expect(captured.labels).not.toContain("mindmap.title");
  });

  it("keeps My work from guests", () => {
    state.role = 5;

    render(<Rail />);

    expect(captured.labels).not.toContain("home.tabs.my_work");
  });
});
