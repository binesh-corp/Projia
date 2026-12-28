/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TProfileSettingsTabs } from "@plane/types";

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
// The sidebar has its own store wiring; what matters here is that it is shown and can choose a page.
vi.mock("./sidebar", () => ({
  ProfileSettingsSidebarRoot: ({ updateActiveTab }: { updateActiveTab: (tab: TProfileSettingsTabs) => void }) => (
    <nav aria-label="settings menu">
      <button type="button" onClick={() => updateActiveTab("notifications")}>
        choose notifications
      </button>
      <button type="button" onClick={() => updateActiveTab("general")}>
        choose general
      </button>
    </nav>
  ),
}));

import { ProfileSettingsMobileNav } from "./mobile-nav";

const renderNav = () => {
  const updateActiveTab = vi.fn();
  render(<ProfileSettingsMobileNav activeTab="general" updateActiveTab={updateActiveTab} />);
  return { updateActiveTab, toggle: screen.getByRole("button", { name: "profile_settings" }) };
};
const menu = () => screen.queryByRole("navigation", { name: "settings menu" });

describe("profile settings menu on phones", () => {
  it("names the current page and keeps the menu closed until asked", () => {
    const { toggle } = renderNav();
    expect(screen.getByText("profile.actions.profile")).toBeTruthy();
    expect(menu()).toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens and closes from its button", () => {
    const { toggle } = renderNav();
    fireEvent.click(toggle);
    expect(menu()).toBeTruthy();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.mouseDown(toggle);
    fireEvent.click(toggle);
    expect(menu()).toBeNull();
  });

  it.each(["notifications", "general"])("goes to the chosen page (%s) and closes", (tab) => {
    const { toggle, updateActiveTab } = renderNav();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByText(`choose ${tab}`));
    expect(updateActiveTab).toHaveBeenCalledWith(tab);
    expect(menu()).toBeNull();
  });

  it("closes on a press outside it", () => {
    const { toggle } = renderNav();
    fireEvent.click(toggle);
    fireEvent.mouseDown(document.body);
    expect(menu()).toBeNull();
  });

  it("closes with Escape", () => {
    const { toggle } = renderNav();
    fireEvent.click(toggle);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(menu()).toBeNull();
  });
});
