# Projia as an installed app, with push notifications

Status: approved by the user on 2026-12-25 ("شروع، روی چت"). Base branch: `feat/workspace-chat`.

## Why

People should hear about their work and messages when they are away from the desk, from an app on
their phone. They are asked to install it when they open Projia on mobile.

## Goals

- One manifest: Projia, standalone, normal and maskable icons, apple-touch icon.
- On mobile, signed in and not installed: a dismissible install card. Android uses the browser's own
  install event; iOS gets Add to Home Screen steps. "Later" silences it for 30 days.
- Web Push, turned on per device by a tap, from profile notification settings and from a card shown
  once the app is installed.
- Everything that lands in the Inbox, and every chat notification (mute is already respected there).
- One notification per work item or conversation at a time (`tag`). A tap opens it.
- Sign-out ends pushes to that device. Subscriptions the push service calls gone are deleted.
- Flag `push_notifications`, on for every plan. Installing has no flag.

## Non-goals

- Offline use. The service worker caches nothing, so nobody sees an old version.
- Per-event push switches, native apps, desktop install card.

## Constraints

- iOS delivers push only to the installed app, 16.4+; the UI says so.
- Service workers and push need HTTPS or localhost.
- The server must reach Google, Apple, Mozilla and Microsoft push hosts. VAPID keys live in env only;
  without them the feature hides itself.

## Approaches

1. **Web Push with VAPID from our own workers (chosen).** A standard, no outside account.
2. Firebase: an extra account and SDK, and it still uses Web Push in browsers.
3. OneSignal or similar: hands notification text to a third party.

## Decisions left to the builder, as made

- `POST` accepts only endpoints on known push hosts, over HTTPS: the server calls that URL, so an
  open field would let a user aim it at internal services.
- The text is in the receiver's language (Persian, otherwise English), at most 160 characters.
- Notifications already read when the worker picks them up are not pushed.
- A browser subscription left by another account on the device is cancelled at the next load.
