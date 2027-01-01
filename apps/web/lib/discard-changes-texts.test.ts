/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const I18N = path.resolve(__dirname, "../../../packages/i18n");

// The built package reads ./locales, not ./src/locales: a text added to one only shows up as its key.
describe("texts of the discard warning", () => {
  it.each(["locales", "src/locales"])("are there for every language in %s", (folder) => {
    for (const locale of readdirSync(path.join(I18N, folder))) {
      const texts = JSON.parse(readFileSync(path.join(I18N, folder, locale, "common.json"), "utf8")).discard_changes;
      expect(Object.keys(texts ?? {}), locale).toEqual(["title", "description", "keep", "confirm"]);
    }
  });
});
