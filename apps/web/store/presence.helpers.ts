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
  | { type: "spotlight.stopped"; project_id: string; user_id: string }
  | { type: "spotlight.path"; project_id: string; user_id: string; path: string };

export const isPresenceEvent = (event: { type: string }): event is TPresenceEvent =>
  event.type.startsWith("presence.") || event.type.startsWith("spotlight.");

/** Beats now and then on the interval; returns how to stop. */
export function startHeartbeat(beat: () => void, intervalMs = HEARTBEAT_MS): () => void {
  beat();
  const timer = setInterval(beat, intervalMs);
  return () => clearInterval(timer);
}

const MAX_PATH_LENGTH = 512;
// the URL parser reads %2e as a dot, and drops tabs and newlines
// oxlint-disable-next-line no-control-regex
const UNSAFE_PATH = /\.\.|%2e|[\u0000-\u001f\\]/i;

/** The path, if it is a page of this project. The live server applies the same rule. */
export function broadcastPath(path: unknown, workspaceSlug: string, projectId: string): string | undefined {
  if (typeof path !== "string" || path.length > MAX_PATH_LENGTH || UNSAFE_PATH.test(path)) return undefined;
  return path.startsWith(`/${workspaceSlug}/projects/${projectId}/`) ? path : undefined;
}

/** Where the presenter is, if the broadcast says so and it is inside this project. */
export function presenterPath(spotlight: TSpotlight | null, workspaceSlug: string, projectId: string) {
  return broadcastPath(spotlight?.data.path, workspaceSlug, projectId);
}

/** What the user is to the spotlight of the open project; null hides the top bar indicator and the border. */
export function spotlightRole(isEnabled: boolean, spotlight: TSpotlight | null, userId: string | undefined) {
  if (!isEnabled || !spotlight || !userId) return null;
  return spotlight.user_id === userId ? "presenter" : "viewer";
}

/** The message for a spotlight that could not be started or stopped, from the API's error body. */
export function spotlightErrorKey(error: unknown) {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return code === "spotlight_active" ? "chat.spotlight.already_active" : "chat.spotlight.error";
}
