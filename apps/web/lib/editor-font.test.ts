/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");

// Inter has no Persian letters, so an editor left on it draws them in a system font.
describe("editor font", () => {
  it("lets the app replace the sans-serif font of the editor", () => {
    const variables = read("../../../packages/editor/src/styles/variables.css");
    expect(variables.match(/--font-style: var\(--font-editor-sans, "Inter Variable", sans-serif\);/g)).toHaveLength(2);
  });

  it("writes the editor of the web app in the UI font", () => {
    expect(read("../styles/globals.css")).toContain("--font-editor-sans: var(--font-body);");
  });
});
