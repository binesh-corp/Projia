/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.resolve(__dirname, "..", file), "utf8");

const VIEWS = [
  { file: "components/issues/issue-detail/main-content.tsx", title: "text-h4-semibold" },
  { file: "components/issues/peek-overview/issue-detail.tsx", title: "text-h5-semibold" },
];

describe("work item text size", () => {
  it("makes the text of the three text boxes smaller", () => {
    expect(read("styles/globals.css")).toMatch(
      /\.editor-container\.work-item-text \{\s*--font-size-regular: 0\.875rem;/
    );
  });

  it.each(VIEWS)("uses the smaller title and text boxes in $file", ({ file, title }) => {
    const source = read(file);
    expect(source).toContain(`[&_textarea]:${title}"`);
    expect(source).toContain(`readOnlyClassName="${title}"`);
    // the description and the extra sections
    expect(source.match(/containerClassName="work-item-text /g)).toHaveLength(2);
  });
});

describe("work item description height", () => {
  it("gives an empty description a taller box", () => {
    expect(read("styles/globals.css")).toMatch(
      /\.editor-container\.work-item-description \.ProseMirror \{\s*min-height: 6rem;/
    );
  });

  it.each(VIEWS)("marks only the description in $file", ({ file }) => {
    expect(read(file).match(/work-item-description/g)).toHaveLength(1);
  });
});
