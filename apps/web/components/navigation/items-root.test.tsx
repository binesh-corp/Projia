/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const theme = vi.hoisted(() => ({ toggleSidebar: vi.fn(), toggleSidebarPeek: vi.fn() }));

vi.mock("@/hooks/store/use-app-theme", () => ({ useAppTheme: () => theme }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("./app-rail-hoc", () => ({
  withDockItems: (Component: React.ComponentType<Record<string, unknown>>) => () => (
    <Component dockItems={[{ label: "Projects", icon: <i />, href: "/acme/projects/", shouldRender: true }]} />
  ),
}));

import { AppSidebarItemsRoot } from "./items-root";

describe("AppSidebarItemsRoot", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens the side bar when a main menu icon is clicked, even after it was closed", () => {
    render(<AppSidebarItemsRoot />);

    fireEvent.click(screen.getByRole("link"));

    expect(theme.toggleSidebar).toHaveBeenCalledWith(false);
    expect(theme.toggleSidebarPeek).toHaveBeenCalledWith(false);
  });
});
