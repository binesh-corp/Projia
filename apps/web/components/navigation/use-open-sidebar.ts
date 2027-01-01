/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";

/** A click on a main menu icon always shows its side bar, also after the user had closed it. */
export function useOpenSidebar() {
  const { toggleSidebar, toggleSidebarPeek } = useAppTheme();

  return () => {
    toggleSidebarPeek(false);
    toggleSidebar(false);
  };
}
