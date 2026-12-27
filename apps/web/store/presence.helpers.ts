/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Matches the live server: a heartbeat counts for 60 seconds. */
export const HEARTBEAT_MS = 30_000;

export type TSpotlight = { user_id: string; data: Record<string, unknown> };

/** What the live server says about presence and spotlight on the chat socket. */
export type TPresenceEvent =
  | { type: "presence.snapshot"; project_id: string; online: string[] }
  | { type: "presence.changed"; project_id: string; user_id: string; status: "online" | "offline" }
  | { type: "presence.rejected"; project_id: string }
  | { type: "spotlight.state"; project_id: string; broadcasting: TSpotlight | null }
  | { type: "spotlight.started"; project_id: string; user_id: string; data?: Record<string, unknown> }
  | { type: "spotlight.stopped"; project_id: string; user_id: string };

export const isPresenceEvent = (event: { type: string }): event is TPresenceEvent =>
  event.type.startsWith("presence.") || event.type.startsWith("spotlight.");

/** Beats now and then on the interval; returns how to stop. */
export function startHeartbeat(beat: () => void, intervalMs = HEARTBEAT_MS): () => void {
  beat();
  const timer = setInterval(beat, intervalMs);
  return () => clearInterval(timer);
}

/** Where the presenter is, if the broadcast says so and it is inside this project. */
export function presenterPath(spotlight: TSpotlight | null, workspaceSlug: string, projectId: string) {
  const path = spotlight?.data.path;
  if (typeof path !== "string" || path.includes("..")) return undefined;
  return path.startsWith(`/${workspaceSlug}/projects/${projectId}/`) ? path : undefined;
}
