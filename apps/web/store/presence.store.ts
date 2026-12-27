/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable } from "mobx";
import type { TPresenceEvent, TSpotlight } from "./presence.helpers";

export interface IPresenceStore {
  onlineIn: (projectId: string) => string[];
  spotlightIn: (projectId: string) => TSpotlight | null;
  isFollowing: (projectId: string) => boolean;
  follow: (projectId: string) => void;
  unfollow: (projectId: string) => void;
  applyEvent: (event: TPresenceEvent) => void;
  reset: () => void;
}

/** Who is online and who broadcasts, per project, as the live server reports it. */
export class PresenceStore implements IPresenceStore {
  online: Record<string, string[]> = {};
  spotlights: Record<string, TSpotlight | null> = {};

  // follow is on unless the viewer went their own way; kept over a reconnect, so that it cannot pull them back
  unfollowed: Record<string, boolean> = {};

  constructor() {
    makeObservable(this, {
      online: observable,
      spotlights: observable,
      unfollowed: observable,
      follow: action,
      unfollow: action,
      applyEvent: action,
      reset: action,
    });
  }

  onlineIn = (projectId: string): string[] => this.online[projectId] ?? [];

  spotlightIn = (projectId: string): TSpotlight | null => this.spotlights[projectId] ?? null;

  isFollowing = (projectId: string): boolean => !this.unfollowed[projectId];

  follow(projectId: string) {
    delete this.unfollowed[projectId];
  }

  unfollow(projectId: string) {
    this.unfollowed[projectId] = true;
  }

  applyEvent(event: TPresenceEvent) {
    const projectId = event.project_id;
    switch (event.type) {
      case "presence.snapshot":
        this.online[projectId] = event.online;
        break;
      case "presence.changed": {
        const others = this.onlineIn(projectId).filter((id) => id !== event.user_id);
        this.online[projectId] = event.status === "online" ? [...others, event.user_id] : others;
        break;
      }
      case "presence.rejected":
        delete this.online[projectId];
        delete this.spotlights[projectId];
        break;
      case "spotlight.state":
        this.spotlights[projectId] = event.broadcasting;
        if (!event.broadcasting) delete this.unfollowed[projectId];
        break;
      case "spotlight.started":
        this.spotlights[projectId] = { user_id: event.user_id, data: event.data ?? {} };
        delete this.unfollowed[projectId];
        break;
      case "spotlight.stopped":
        this.spotlights[projectId] = null;
        delete this.unfollowed[projectId];
        break;
      case "spotlight.path": {
        const spotlight = this.spotlightIn(projectId);
        if (spotlight?.user_id !== event.user_id) break;
        this.spotlights[projectId] = { ...spotlight, data: { ...spotlight.data, path: event.path } };
        break;
      }
    }
  }

  reset() {
    this.online = {};
    this.spotlights = {};
  }
}
