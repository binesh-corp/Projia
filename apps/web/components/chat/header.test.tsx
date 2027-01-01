/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ sidebarCollapsed: true, isChatArea: true }));

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/common/breadcrumb-link", () => ({ BreadcrumbLink: () => null }));
vi.mock("@/hooks/store/use-app-theme", () => ({ useAppTheme: () => state }));
vi.mock("./use-is-chat-area", () => ({ useIsChatArea: () => state.isChatArea }));
vi.mock("@/components/sidebar/sidebar-toggle-button", () => ({
  AppSidebarToggleButton: () => <button type="button">toggle side bar</button>,
}));

import { ChatHeader } from "./header";

describe("ChatHeader", () => {
  beforeEach(() => {
    state.sidebarCollapsed = true;
    state.isChatArea = true;
  });

  it("brings a closed chat list back", () => {
    expect(render(<ChatHeader />).queryByRole("button")).not.toBeNull();
  });

  it("leaves it to the app header on chat pages that sit beside the side bar", () => {
    state.isChatArea = false;
    expect(render(<ChatHeader />).queryByRole("button")).toBeNull();
  });
});
