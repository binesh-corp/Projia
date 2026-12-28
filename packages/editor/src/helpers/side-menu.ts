/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Hides the block handle of one editor. A page can hold several, and they all use the same element id. */
export const hideOwnSideMenu = (container: HTMLElement | null) => {
  container?.querySelector("#editor-side-menu")?.classList.add("side-menu-hidden");
};
