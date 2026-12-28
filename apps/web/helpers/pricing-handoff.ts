/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TPricingCart } from "./pricing-cart";

/**
 * The public price page is a page of the marketing site. A plan chosen there arrives as
 * `/pricing?plan=pro&seats=5&months=12&next=sign-up`, because the two sites do not share browser storage.
 */
export const readHandoff = (search: string): { cart: TPricingCart; next: "/sign-up" | "/" } | null => {
  const query = new URLSearchParams(search);
  const planCode = query.get("plan");
  const seats = Number(query.get("seats"));
  const months = Number(query.get("months"));
  if (!planCode || !query.has("next")) return null;
  if (!Number.isInteger(seats) || seats < 1 || !Number.isInteger(months) || months < 1) return null;
  return { cart: { planCode, seats, months }, next: query.get("next") === "sign-up" ? "/sign-up" : "/" };
};

/** Languages of the marketing site other than English, which is at its root. */
const SITE_FOLDERS: Partial<Record<string, string>> = {
  fa: "fa/",
  ar: "ar/",
  fr: "fr/",
  ru: "ru/",
  "tr-TR": "tr/",
  "zh-CN": "zh/",
  "zh-TW": "zh/",
};

/** The price page of the marketing site, or null when this installation has no such site. */
export const sitePricingUrl = (websiteUrl: string, language: string): string | null =>
  websiteUrl ? `${websiteUrl.replace(/\/+$/, "")}/${SITE_FOLDERS[language] ?? ""}pricing/` : null;
