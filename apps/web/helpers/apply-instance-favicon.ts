/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TInstanceFavicon } from "@plane/types";

/** links whose href this module replaced, with the value to put back */
const originalHrefs = new Map<HTMLLinkElement, string | null>();
/** marks the links this module created, so they can be removed again */
const CREATED_ATTRIBUTE = "data-instance-favicon";

const override = (link: HTMLLinkElement, href: string) => {
  if (!originalHrefs.has(link)) originalHrefs.set(link, link.getAttribute("href"));
  link.setAttribute("href", href);
};

const restore = (target: Document) => {
  originalHrefs.forEach((href, link) => {
    if (href === null) link.removeAttribute("href");
    else link.setAttribute("href", href);
  });
  originalHrefs.clear();
  target.head.querySelectorAll(`link[${CREATED_ATTRIBUTE}]`).forEach((link) => link.remove());
};

/** Shows the instance's custom icon in the browser tab; null brings the built-in icons back. */
export const applyInstanceFavicon = (favicon: TInstanceFavicon | null, target: Document = document): void => {
  if (!favicon) return restore(target);

  const links = (selector: string) => target.head.querySelectorAll<HTMLLinkElement>(selector);

  links('link[rel="icon"][sizes="16x16"], link[rel="icon"][sizes="32x32"], link[rel="shortcut icon"]').forEach((link) =>
    override(link, favicon["32"])
  );
  links('link[rel="apple-touch-icon"]').forEach((link) =>
    override(link, link.getAttribute("sizes") === "512x512" ? favicon["512"] : favicon["180"])
  );

  let large = target.head.querySelector<HTMLLinkElement>('link[rel="icon"][sizes="512x512"]');
  if (!large) {
    large = target.createElement("link");
    large.rel = "icon";
    large.type = "image/png";
    large.setAttribute("sizes", "512x512");
    large.setAttribute(CREATED_ATTRIBUTE, "");
    target.head.appendChild(large);
    large.setAttribute("href", favicon["512"]);
  } else if (large.hasAttribute(CREATED_ATTRIBUTE)) {
    large.setAttribute("href", favicon["512"]);
  } else {
    override(large, favicon["512"]);
  }
};
