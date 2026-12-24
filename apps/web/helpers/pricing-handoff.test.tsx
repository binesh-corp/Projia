/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const site = vi.hoisted(() => ({ url: "" }));

vi.mock("@plane/constants", () => ({
  get WEBSITE_URL() {
    return site.url;
  },
}));
vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ currentLocale: "fa" }) }));
vi.mock("@/components/pricing/pricing-view", () => ({ PricingView: () => <p>own price page</p> }));

import PricingPage from "@/app/(all)/pricing/page";
import { readCart } from "./pricing-cart";
import { readHandoff, sitePricingUrl } from "./pricing-handoff";

const open = (address: string) =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/sign-up" element={<p>sign up</p>} />
        <Route path="/" element={<p>log in</p>} />
      </Routes>
    </MemoryRouter>
  );

describe("price page of the app", () => {
  const replace = vi.fn();
  beforeEach(() => {
    site.url = "";
    window.localStorage.clear();
    replace.mockClear();
    vi.stubGlobal("location", { replace });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("puts a plan chosen on the marketing site in the cart and goes on to sign-up", async () => {
    site.url = "https://projia.io";
    open("/pricing?plan=pro&seats=5&months=12&next=sign-up");
    await screen.findByText("sign up");
    expect(readCart()).toEqual({ planCode: "pro", seats: 5, months: 12 });
    expect(replace).not.toHaveBeenCalled();
  });

  it("goes to log-in for someone with an account", async () => {
    open("/pricing?plan=pro&seats=5&months=12&next=login");
    await screen.findByText("log in");
    expect(readCart()?.planCode).toBe("pro");
  });

  it("sends a visitor to the marketing site in their language", async () => {
    site.url = "https://projia.io/";
    open("/pricing");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("https://projia.io/fa/pricing/"));
    expect(screen.queryByText("own price page")).toBeNull();
  });

  it("shows its own page when there is no marketing site", () => {
    open("/pricing");
    expect(screen.getByText("own price page")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("never leaves the app for an address in the link, and refuses broken numbers", () => {
    expect(readHandoff("?plan=pro&seats=5&months=1&next=https://evil.test")?.next).toBe("/");
    for (const bad of ["", "?plan=pro&seats=x&months=1&next=login", "?plan=pro&seats=0&months=1&next=login"])
      expect(readHandoff(bad)).toBeNull();
    expect(sitePricingUrl("https://projia.io", "ja")).toBe("https://projia.io/pricing/");
  });
});
