/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { spotlightErrorKey, spotlightRole } from "./presence.helpers";

const spotlight = { user_id: "presenter", data: {} };

describe("spotlightRole", () => {
  it("is presenter for the user who broadcasts", () => {
    expect(spotlightRole(true, spotlight, "presenter")).toBe("presenter");
  });

  it("is viewer for another member", () => {
    expect(spotlightRole(true, spotlight, "mate")).toBe("viewer");
  });

  it("is nothing with the flag off", () => {
    expect(spotlightRole(false, spotlight, "presenter")).toBeNull();
    expect(spotlightRole(false, spotlight, "mate")).toBeNull();
  });

  it("is nothing without a spotlight in the project, or before the user is known", () => {
    expect(spotlightRole(true, null, "mate")).toBeNull();
    expect(spotlightRole(true, spotlight, undefined)).toBeNull();
  });
});

describe("spotlightErrorKey", () => {
  it("says why a second spotlight is refused", () => {
    expect(spotlightErrorKey({ code: "spotlight_active" })).toBe("chat.spotlight.already_active");
  });

  it("keeps the general message for any other failure", () => {
    for (const error of [undefined, "boom", { code: "other" }, { error: "no" }]) {
      expect(spotlightErrorKey(error)).toBe("chat.spotlight.error");
    }
  });
});
