/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { API_BASE_URL } from "@plane/constants";
import type { TChatWorker, TChatWorkerAdded, TChatWorkerPayload } from "@plane/types";
// api service
import { APIService } from "../api.service";

const WORKERS_URL = "/api/instances/chat-workers/";

/**
 * The instance admin's chat workers.
 * @extends {APIService}
 */
export class ChatWorkerService extends APIService {
  constructor(BASE_URL?: string) {
    super(BASE_URL || API_BASE_URL);
  }

  private unwrap<T>(request: Promise<{ data: T }>): Promise<T> {
    return request
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async list(): Promise<TChatWorker[]> {
    return this.unwrap<{ workers: TChatWorker[] }>(this.get(WORKERS_URL)).then((data) => data.workers);
  }

  async add(data: TChatWorkerPayload): Promise<TChatWorkerAdded> {
    return this.unwrap(this.post(WORKERS_URL, data));
  }

  async setStatus(workerId: string, status: "active" | "disabled"): Promise<TChatWorker> {
    return this.unwrap(this.patch(`${WORKERS_URL}${workerId}/`, { status }));
  }

  async remove(workerId: string): Promise<void> {
    return this.unwrap(this.delete(`${WORKERS_URL}${workerId}/`));
  }
}
