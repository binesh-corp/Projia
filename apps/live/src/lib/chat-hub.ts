/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { logger } from "@plane/logger";
import { Deliveries } from "@/chat/deliveries";

export type TChatSocket = {
  readyState: number;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
};

const OPEN = 1;
const GOING_AWAY = 1001;

/** The chat sockets of this instance, by user. Who may hear an event is decided by the API. */
export class ChatHub {
  private sockets = new Map<string, Set<TChatSocket>>();
  private deliveries = new Deliveries();

  add(userId: string, socket: TChatSocket): () => void {
    const own = this.sockets.get(userId) ?? new Set<TChatSocket>();
    own.add(socket);
    this.sockets.set(userId, own);
    return () => {
      own.delete(socket);
      if (own.size === 0) this.sockets.delete(userId);
    };
  }

  /** Sends one event from the relay (chat:{workspace}:{conversation}) to its recipients. */
  dispatch(raw: string): void {
    let recipients: unknown;
    let event: Record<string, unknown>;
    try {
      ({ recipients, ...event } = JSON.parse(raw));
    } catch (error) {
      logger.warn("CHAT_HUB: ignored a malformed event", error);
      return;
    }
    if (!Array.isArray(recipients)) return;
    // the project room hears these, see chat/spotlight
    if (String(event.type).startsWith("spotlight.")) return;
    if (typeof event.id !== "string") {
      logger.warn("CHAT_HUB: ignored an event without an id");
      return;
    }

    const message = JSON.stringify(event);
    for (const userId of new Set(recipients.map(String))) {
      const own = this.sockets.get(userId);
      if (!own || this.deliveries.isRepeat(userId, event.id)) continue;
      for (const socket of own) {
        if (socket.readyState === OPEN) socket.send(message);
      }
    }
  }

  closeAll(): void {
    for (const own of this.sockets.values()) {
      for (const socket of own) socket.close(GOING_AWAY, "Server is shutting down");
    }
    this.sockets.clear();
    this.deliveries = new Deliveries();
  }
}

export const chatHub = new ChatHub();
