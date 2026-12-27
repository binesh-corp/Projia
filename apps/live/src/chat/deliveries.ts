/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// longer than the relay ever takes to publish the same event again
const REMEMBER_MS = 60_000;

/**
 * What each user was sent lately, by event id, so an event is delivered once even when the
 * relay publishes it again (at-least-once delivery). The id is the outbox row id.
 */
export class Deliveries {
  private sent = new Map<string, number>();

  /** True when this user already got this event; otherwise remembers that it is sent now. */
  isRepeat(userId: string, eventId: string): boolean {
    const now = Date.now();
    // entries are added with a fixed lifetime, so the oldest are at the front
    for (const [key, expiresAt] of this.sent) {
      if (expiresAt > now) break;
      this.sent.delete(key);
    }
    const key = `${userId} ${eventId}`;
    if (this.sent.has(key)) return true;
    this.sent.set(key, now + REMEMBER_MS);
    return false;
  }
}
