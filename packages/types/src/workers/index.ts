/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TChatWorkerState = "pending" | "active" | "disabled";

export type TChatWorker = {
  id: string;
  name: string;
  address: string;
  status: TChatWorkerState;
  online: boolean;
  last_heartbeat_at: string | null;
  partition_count: number;
  created_at: string;
};

export type TChatWorkerPayload = { name: string; address: string };

/** `credential` comes back from creation only; the server keeps its hash. */
export type TChatWorkerAdded = { worker: TChatWorker; credential: string };
