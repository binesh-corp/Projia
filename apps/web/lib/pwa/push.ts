/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { PushService } from "@/services/push.service";
import { registerServiceWorker } from "./service-worker";

// Who turned push on in this browser. Without it, a second account would inherit the first one's.
const OWNER_KEY = "projia:push-owner";
const SIGN_OUT_WAIT_MS = 2000;

const pushService = new PushService();

const readOwner = () => {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
};

const writeOwner = (userId: string | null) => {
  try {
    if (userId) localStorage.setItem(OWNER_KEY, userId);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    // storage is off: push still works until the next load
  }
};

export const isPushSupported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const currentSubscription = async () => {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
};

/** Whether this browser is set to receive this person's notifications. */
export const isPushOn = async (userId: string) =>
  isPushSupported() &&
  Notification.permission === "granted" &&
  readOwner() === userId &&
  (await currentSubscription()) !== null;

const toBytes = (base64Url: string) => {
  const base64 = base64Url.replaceAll("-", "+").replaceAll("_", "/");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
};

const sameKey = (subscription: PushSubscription, key: Uint8Array) => {
  const current = subscription.options.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, i) => byte === key[i]);
};

const subscribeDevice = async (publicKey: string, userId: string) => {
  await registerServiceWorker();
  const registration = await navigator.serviceWorker.ready;
  const key = toBytes(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  // the server's key changed: the old subscription can no longer be sent to
  if (subscription && !sameKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await pushService.register(subscription.toJSON());
  writeOwner(userId);
};

/** Call it straight from a tap: Safari refuses to ask for permission otherwise. */
export const turnPushOn = async (publicKey: string, userId: string): Promise<NotificationPermission> => {
  const permission = await Notification.requestPermission();
  if (permission === "granted") await subscribeDevice(publicKey, userId);
  return permission;
};

export const turnPushOff = async () => {
  const subscription = await currentSubscription();
  writeOwner(null);
  if (!subscription) return;
  // The browser first: that alone ends the notifications, even if the server cannot be reached.
  await subscription.unsubscribe();
  await pushService.remove(subscription.endpoint);
};

/** Once per load: renews this person's subscription, or cancels the one another account left here. */
export const syncPush = async (userId: string) => {
  if (!isPushSupported()) return;
  if (readOwner() !== userId) {
    writeOwner(null);
    await (await currentSubscription())?.unsubscribe();
    return;
  }
  if (Notification.permission !== "granted") return;
  const config = await pushService.config();
  if (config.enabled) await subscribeDevice(config.public_key, userId);
};

/** On sign-out. The server forgets the device by its session; this never delays or stops signing out. */
export const forgetPushOnSignOut = async () => {
  if (!isPushSupported()) return;
  writeOwner(null);
  const cancel = currentSubscription()
    .then((subscription) => subscription?.unsubscribe())
    .catch(() => undefined);
  await Promise.race([cancel, new Promise((resolve) => setTimeout(resolve, SIGN_OUT_WAIT_MS))]);
};
