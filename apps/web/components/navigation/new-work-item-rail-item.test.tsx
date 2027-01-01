/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ toggle: vi.fn(), allowed: true, projects: ["p1"] }));

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/store/use-command-palette", () => ({
  useCommandPalette: () => ({ toggleCreateIssueModal: state.toggle }),
}));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => ({ joinedProjectIds: state.projects }) }));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => ({ allowPermissions: () => state.allowed }),
}));

import { NewWorkItemRailItem } from "./new-work-item-rail-item";

const button = () => render(<NewWorkItemRailItem showLabel />).getByRole("button", { name: "sidebar.new_work_item" });

describe("NewWorkItemRailItem", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.allowed = true;
    state.projects = ["p1"];
  });

  it("opens the create work item dialog", () => {
    fireEvent.click(button());
    expect(state.toggle).toHaveBeenCalledWith(true);
  });

  it("is off for those who may not create", () => {
    state.allowed = false;
    expect(button().hasAttribute("disabled")).toBe(true);
  });

  it("is off before the person has joined a project", () => {
    state.projects = [];
    expect(button().hasAttribute("disabled")).toBe(true);
  });

  it("is still named when the rail shows icons only", () => {
    expect(
      render(<NewWorkItemRailItem showLabel={false} />).queryByRole("button", { name: "sidebar.new_work_item" })
    ).not.toBeNull();
  });

  it("stands in the rail right above Settings", () => {
    const rail = readFileSync(path.resolve(__dirname, "app-rail-root.tsx"), "utf8");
    expect(rail).toMatch(
      /<NewWorkItemRailItem showLabel=\{showLabel\} \/>\s*<AppSidebarItem\s*item=\{\{\s*label: t\("sidebar.settings"\)/
    );
  });
});
