/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/store/user", () => ({
  useUserSettings: () => ({ sidebarCollapsed: false, toggleSidebar: vi.fn() }),
}));

import { SettingsMobileNav } from "./nav";

describe("workspace and project settings menu on phones", () => {
  it("opens from the start edge of its button, so it stays on screen in RTL too", () => {
    render(<SettingsMobileNav hamburgerContent={() => <nav aria-label="settings menu" />} activePath="general" />);

    const anchor = screen.getByRole("navigation", { name: "settings menu" }).parentElement;
    // jsdom does no layout: the logical class is what mirrors the menu with the text direction.
    expect(anchor?.classList.contains("start-0")).toBe(true);
    expect(anchor?.classList.contains("left-0")).toBe(false);
  });
});
