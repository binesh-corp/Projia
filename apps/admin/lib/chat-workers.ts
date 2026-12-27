/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TChatWorker, TChatWorkerState } from "@plane/types";

export type TChatWorkerRow = {
  id: string;
  name: string;
  address: string;
  status: TChatWorkerState;
  statusVariant: "success" | "info" | "neutral";
  online: boolean;
  partitionCount: number;
  lastHeartbeatAt: string | null;
  /** What the enable/disable button asks for. */
  nextStatus: "active" | "disabled";
};

const STATUS_VARIANT: Record<TChatWorkerState, TChatWorkerRow["statusVariant"]> = {
  active: "success",
  pending: "info",
  disabled: "neutral",
};

export const toChatWorkerRows = (workers: TChatWorker[]): TChatWorkerRow[] =>
  workers.map((worker) => ({
    id: worker.id,
    name: worker.name,
    address: worker.address,
    status: worker.status,
    statusVariant: STATUS_VARIANT[worker.status],
    online: worker.online,
    partitionCount: worker.partition_count,
    lastHeartbeatAt: worker.last_heartbeat_at,
    nextStatus: worker.status === "disabled" ? "active" : "disabled",
  }));
