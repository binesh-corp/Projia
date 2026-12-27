/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TChatSocket } from "@/lib/chat-hub";

/** How long a heartbeat counts, both for being online and for hearing a project. */
export const PRESENCE_TTL_SECONDS = 60;

const OPEN = 1;

/**
 * The sockets of this instance, by project. A socket is only put here after its membership was
 * checked, and falls out unless a later heartbeat checks it again, so a removed member stops
 * hearing the project within the TTL.
 */
export class ProjectRooms {
  private rooms = new Map<string, Map<TChatSocket, number>>();

  join(workspaceId: string, projectId: string, socket: TChatSocket): void {
    const key = `${workspaceId}:${projectId}`;
    const room = this.rooms.get(key) ?? new Map<TChatSocket, number>();
    room.set(socket, Date.now() + PRESENCE_TTL_SECONDS * 1000);
    this.rooms.set(key, room);
  }

  has(workspaceId: string, projectId: string, socket: TChatSocket): boolean {
    return (this.rooms.get(`${workspaceId}:${projectId}`)?.get(socket) ?? 0) > Date.now();
  }

  leave(workspaceId: string, projectId: string, socket: TChatSocket): void {
    this.rooms.get(`${workspaceId}:${projectId}`)?.delete(socket);
  }

  remove(socket: TChatSocket): void {
    for (const room of this.rooms.values()) room.delete(socket);
  }

  broadcast(workspaceId: string, projectId: string, event: Record<string, unknown>): void {
    const message = JSON.stringify(event);
    for (const [socket, expiresAt] of this.rooms.get(`${workspaceId}:${projectId}`) ?? []) {
      if (expiresAt > Date.now() && socket.readyState === OPEN) socket.send(message);
    }
  }

  /** The projects somebody here is still listening to; empty ones are forgotten. */
  active(): { workspaceId: string; projectId: string }[] {
    const found: { workspaceId: string; projectId: string }[] = [];
    for (const [key, room] of this.rooms) {
      for (const [socket, expiresAt] of room) {
        if (expiresAt <= Date.now()) room.delete(socket);
      }
      if (room.size === 0) {
        this.rooms.delete(key);
        continue;
      }
      const [workspaceId, projectId] = key.split(":");
      found.push({ workspaceId, projectId });
    }
    return found;
  }

  clear(): void {
    this.rooms.clear();
  }
}

export const projectRooms = new ProjectRooms();
