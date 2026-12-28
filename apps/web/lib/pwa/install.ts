/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { getMobilePlatform } from "./platform";

/** Chrome's offer to install the app; not in TypeScript's DOM types. */
type TInstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let installEvent: TInstallEvent | null = null;
const listeners = new Set<() => void>();

const setInstallEvent = (event: TInstallEvent | null) => {
  installEvent = event;
  listeners.forEach((listener) => listener());
};

/** Keeps the browser's install offer. It can come before the app has rendered, so call this first. */
export const captureInstallEvent = () => {
  window.addEventListener("beforeinstallprompt", (event) => {
    // On a desktop the browser's own install button is left as it is.
    if (!getMobilePlatform()) return;
    event.preventDefault();
    setInstallEvent(event as TInstallEvent);
  });
  window.addEventListener("appinstalled", () => setInstallEvent(null));
};

export const subscribeToInstall = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const canInstall = () => installEvent !== null;

/** Opens the browser's install dialog. An offer works once, so it is dropped either way. */
export const install = async (): Promise<boolean> => {
  const event = installEvent;
  if (!event) return false;
  setInstallEvent(null);
  await event.prompt();
  return (await event.userChoice).outcome === "accepted";
};
