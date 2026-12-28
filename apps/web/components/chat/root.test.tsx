/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/store/use-chat", () => ({
  useChat: () => ({ getConversation: () => undefined, unreadNotifications: 0, isLoaded: true }),
}));
vi.mock("@/components/workspace/sidebar/quick-actions", () => ({
  SidebarQuickActions: () => <button type="button">new work item</button>,
}));
const theme = vi.hoisted(() => ({ sidebarCollapsed: false, toggleSidebar: vi.fn() }));
vi.mock("@/hooks/store/use-app-theme", () => ({ useAppTheme: () => theme }));
vi.mock("@/components/sidebar/sidebar-toggle-button", () => ({
  AppSidebarToggleButton: () => <button type="button">toggle side bar</button>,
}));
vi.mock("@/components/navigation/customize-navigation-dialog", () => ({
  CustomizeNavigationDialog: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <p>customize dialog</p> : null),
}));
vi.mock("@/components/core/app-header", () => ({ AppHeader: () => <header>page header</header> }));
vi.mock("./header", () => ({ ChatHeader: () => null }));
vi.mock("@plane/hooks", () => ({ useLocalStorage: () => ({ storedValue: 236 }) }));
vi.mock("./conversation-list", () => ({ ChatConversationList: () => null }));
vi.mock("./conversation-view", () => ({ ChatConversationView: () => null }));
vi.mock("./new-chat-modal", () => ({ NewChatModal: () => null }));
vi.mock("./notification-list", () => ({ ChatNotificationList: () => null }));

const { ChatRoot } = await import("./root");

describe("the chat list column", () => {
  it("starts with New work item, then New chat outlined in the accent colour, then the tabs", () => {
    const view = render(<ChatRoot workspaceSlug="acme" />);

    const names = view.getAllByRole("button").map((button) => button.textContent);
    expect(names).toEqual([
      "", // customize navigation, an icon
      "toggle side bar",
      "new work item",
      "chat.new_chat",
      "chat.conversations",
      "chat.notifications",
    ]);
    expect(view.getByRole("button", { name: "chat.new_chat" }).classList).toContain("border-accent-strong");
  });

  it("runs the list to the top like any side bar, the page header only over the conversation", () => {
    const view = render(<ChatRoot workspaceSlug="acme" />);

    const header = view.getByText("page header");
    expect(view.container.querySelector("aside")?.contains(header)).toBe(false);
    expect(view.container.firstElementChild?.firstElementChild?.tagName).toBe("ASIDE");
  });

  it("is as wide as the other side bars and draws the same edge", () => {
    const view = render(<ChatRoot workspaceSlug="acme" />);

    const aside = view.container.querySelector("aside");
    expect(aside?.style.getPropertyValue("--side-bar-width")).toBe("236px");
    expect(aside?.classList).toContain("md:w-[var(--side-bar-width)]");
    expect(aside?.classList).toContain("md:border-r");
    expect(aside?.classList).not.toContain("md:border-e");
  });

  it("opens the navigation settings from the icon above the list", () => {
    const view = render(<ChatRoot workspaceSlug="acme" />);

    fireEvent.click(view.getByRole("button", { name: "customize_navigation" }));

    expect(view.getByText("customize dialog")).toBeTruthy();
  });

  it("hides the list on a wide screen once the side bar is closed", () => {
    theme.sidebarCollapsed = true;
    const view = render(<ChatRoot workspaceSlug="acme" />);

    expect(view.container.querySelector("aside")?.classList).toContain("md:hidden");
    theme.sidebarCollapsed = false;
  });
});
