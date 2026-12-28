/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";

export type TPushConfig = { enabled: boolean; public_key: string };

/** The devices the current user receives push notifications on. */
export class PushService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async config(): Promise<TPushConfig> {
    return (await this.get("/api/users/me/push/")).data;
  }

  async register(subscription: PushSubscriptionJSON): Promise<void> {
    await this.post("/api/users/me/push/", { endpoint: subscription.endpoint, keys: subscription.keys });
  }

  async remove(endpoint: string): Promise<void> {
    await this.delete("/api/users/me/push/", { endpoint });
  }
}
