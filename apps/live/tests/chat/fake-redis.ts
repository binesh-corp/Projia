/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { vi, type Mock } from "vitest";

/** The few Redis commands presence and spotlight use, with expiry driven by Date.now(). */
export class FakeRedis {
  private values = new Map<string, { value: string; expiresAt: number }>();
  private sets = new Map<string, Set<string>>();
  published: { channel: string; message: Record<string, unknown> }[] = [];

  async set(key: string, value: string, _mode?: "EX", ttl?: number) {
    this.values.set(key, { value, expiresAt: ttl ? Date.now() + ttl * 1000 : Infinity });
    return "OK";
  }
  async get(key: string) {
    const found = this.values.get(key);
    return found && found.expiresAt > Date.now() ? found.value : null;
  }
  async exists(key: string) {
    return (await this.get(key)) === null ? 0 : 1;
  }
  async del(key: string) {
    return this.values.delete(key) ? 1 : 0;
  }
  async sadd(key: string, member: string) {
    const set = this.sets.get(key) ?? new Set<string>();
    this.sets.set(key, set);
    if (set.has(member)) return 0;
    set.add(member);
    return 1;
  }
  async srem(key: string, member: string) {
    return this.sets.get(key)?.delete(member) ? 1 : 0;
  }
  async smembers(key: string) {
    return [...(this.sets.get(key) ?? [])];
  }
  async expire() {
    return 1;
  }
  async publish(channel: string, message: string) {
    this.published.push({ channel, message: JSON.parse(message) });
    return 1;
  }
}

type TFakeSocket = { readyState: number; send: Mock<(data: string) => void>; close: Mock<() => void> };

export const socket = (): TFakeSocket => ({ readyState: 1, send: vi.fn(), close: vi.fn() });
export const received = (ws: ReturnType<typeof socket>) =>
  ws.send.mock.calls.map(([raw]) => JSON.parse(raw) as Record<string, unknown>);
