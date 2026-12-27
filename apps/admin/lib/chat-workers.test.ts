/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import type { TChatWorker } from "@plane/types";
import { toChatWorkerRows } from "./chat-workers";

const worker = (over: Partial<TChatWorker> = {}): TChatWorker => ({
  id: "w1",
  name: "worker-1",
  address: "10.0.0.5:3020",
  status: "active",
  online: true,
  last_heartbeat_at: "2026-12-27T10:00:00Z",
  partition_count: 8,
  created_at: "2026-12-27T09:00:00Z",
  ...over,
});

describe("toChatWorkerRows", () => {
  it("maps the API fields and offers to disable an active worker", () => {
    expect(toChatWorkerRows([worker()])).toEqual([
      {
        id: "w1",
        name: "worker-1",
        address: "10.0.0.5:3020",
        status: "active",
        statusVariant: "success",
        online: true,
        partitionCount: 8,
        lastHeartbeatAt: "2026-12-27T10:00:00Z",
        nextStatus: "disabled",
      },
    ]);
  });

  it("offers to enable a disabled worker", () => {
    const [row] = toChatWorkerRows([worker({ status: "disabled", online: false })]);
    expect(row.nextStatus).toBe("active");
    expect(row.statusVariant).toBe("neutral");
  });

  it("offers only to disable a worker never heard from", () => {
    const [row] = toChatWorkerRows([worker({ status: "pending", online: false, last_heartbeat_at: null })]);
    expect(row.nextStatus).toBe("disabled");
    expect(row.statusVariant).toBe("info");
    expect(row.lastHeartbeatAt).toBeNull();
  });
});
