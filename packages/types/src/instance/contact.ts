/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TPaginatedResponse } from "../pagination";

/** A message from the contact form of the marketing site. */
export type TContactMessage = {
  id: string;
  name: string;
  phone: string;
  email: string;
  message: string;
  /** Language of the page it was sent from. */
  language: string;
  is_handled: boolean;
  created_at: string;
};

export type TContactMessageListParams = { cursor: string; per_page: number; is_handled?: boolean };

export type TContactMessageListResponse = TPaginatedResponse<TContactMessage[]>;
