/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Shows push notifications and opens their page. It keeps no copy of the app, so nobody is served
// an old version of it.

const HOME = "/";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  // An earlier worker at this address kept pages in caches.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

/** The page to open, never one of another site. */
const pageOf = (path) => {
  try {
    const url = new URL(path || HOME, self.location.origin);
    if (url.origin === self.location.origin) return url.href;
  } catch {
    // fall through to the home page
  }
  return new URL(HOME, self.location.origin).href;
};

const readPayload = (data) => {
  try {
    return data.json() || {};
  } catch {
    return {};
  }
};

self.addEventListener("push", (event) => {
  // Always show something: browsers withdraw the permission of an app that stays silent.
  const payload = event.data ? readPayload(event.data) : {};
  event.waitUntil(
    self.registration.showNotification(payload.title || "Projia", {
      body: payload.body || "",
      tag: payload.tag || "projia",
      // a newer message in the same work item or chat replaces the old one, and still alerts
      renotify: true,
      icon: "/icons/icon-192x192.png",
      badge: "/icons/badge-96x96.png",
      lang: payload.lang || "en",
      dir: payload.dir || "auto",
      data: { url: payload.url || HOME },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = pageOf(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.split(/[?#]/)[0] === url);
      // Other tabs are left alone: one of them may hold a half-written comment.
      return open ? open.focus() : self.clients.openWindow(url);
    })
  );
});
