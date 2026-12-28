/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { WEBSITE_URL } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { PricingView } from "@/components/pricing/pricing-view";
import { saveCart } from "@/helpers/pricing-cart";
import { readHandoff, sitePricingUrl } from "@/helpers/pricing-handoff";

export default function PricingPage() {
  const { search } = useLocation();
  const navigate = useNavigate();
  const { currentLocale } = useTranslation();
  const isHandoff = readHandoff(search) !== null;
  const siteUrl = sitePricingUrl(WEBSITE_URL, currentLocale);

  useEffect(() => {
    const handoff = readHandoff(search);
    if (handoff) {
      saveCart(handoff.cart);
      void navigate(handoff.next, { replace: true });
    } else if (siteUrl) {
      window.location.replace(siteUrl);
    }
  }, [navigate, search, siteUrl]);

  // an installation without the marketing site keeps its own price page
  return isHandoff || siteUrl ? null : <PricingView />;
}
