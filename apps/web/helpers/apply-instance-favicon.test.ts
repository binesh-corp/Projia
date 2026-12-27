/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { applyInstanceFavicon } from "./apply-instance-favicon";

const favicon = { "32": "data:32", "180": "data:180", "512": "data:512" };

const href = (selector: string) => document.head.querySelector(selector)?.getAttribute("href");

describe("applyInstanceFavicon", () => {
  beforeEach(() => {
    applyInstanceFavicon(null);
    document.head.innerHTML = `
      <link rel="icon" sizes="32x32" href="/32.png">
      <link rel="icon" sizes="16x16" href="/16.png">
      <link rel="shortcut icon" href="/favicon.ico">
      <link rel="apple-touch-icon" href="/touch.png">
    `;
  });

  it("points the tab and touch icons at the custom images", () => {
    applyInstanceFavicon(favicon);

    expect(href('link[sizes="32x32"]')).toBe("data:32");
    expect(href('link[rel="shortcut icon"]')).toBe("data:32");
    expect(href('link[sizes="16x16"]')).toBe("data:32");
    expect(href('link[rel="apple-touch-icon"]')).toBe("data:180");
    expect(href('link[sizes="512x512"]')).toBe("data:512");
  });

  it("restores the original icons, also after several changes", () => {
    applyInstanceFavicon(favicon);
    applyInstanceFavicon({ "32": "data:a", "180": "data:b", "512": "data:c" });
    expect(document.head.querySelectorAll('link[sizes="512x512"]')).toHaveLength(1);
    expect(href('link[sizes="512x512"]')).toBe("data:c");

    applyInstanceFavicon(null);

    expect(href('link[sizes="32x32"]')).toBe("/32.png");
    expect(href('link[rel="shortcut icon"]')).toBe("/favicon.ico");
    expect(href('link[rel="apple-touch-icon"]')).toBe("/touch.png");
    expect(href('link[sizes="512x512"]')).toBeUndefined();
  });
});
