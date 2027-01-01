/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cycleDatesMessage } from "./cycle-dates-message";

const OLD = "2030-01-01 → 2030-01-15";
const NEW = "2030-01-16 → 2030-01-30";

describe("cycleDatesMessage", () => {
  it("names the first dates a work item takes", () => {
    expect(cycleDatesMessage("", NEW)).toEqual({ key: "set", old: null, next: ["2030-01-16", "2030-01-30"] });
  });

  it("keeps both spans when they change", () => {
    expect(cycleDatesMessage(OLD, NEW)).toEqual({
      key: "changed",
      old: ["2030-01-01", "2030-01-15"],
      next: ["2030-01-16", "2030-01-30"],
    });
  });

  it("keeps the old span when the dates are taken away", () => {
    expect(cycleDatesMessage(OLD, "")).toEqual({ key: "removed", old: ["2030-01-01", "2030-01-15"], next: null });
  });
});

describe("cycle date sentences", () => {
  // the component looks these up under ui.issues.activity; a key in another block shows raw on screen
  it.each(["en", "fa"])("are translated where the component reads them (%s)", (language) => {
    const file = resolve(process.cwd(), `../../packages/i18n/locales/${language}/ui.json`);
    const block = JSON.parse(readFileSync(file, "utf8")).ui.issues.activity;

    for (const key of ["set", "changed", "removed", "range"]) {
      expect(block[`cycle_dates_${key}`]).toBeTruthy();
    }
  });
});
