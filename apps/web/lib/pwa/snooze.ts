/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

const SNOOZE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type TSnoozable = "install" | "push";

const keyOf = (card: TSnoozable) => `projia:${card}-card-snoozed-until`;

/** "Later" on a card: it stays away for 30 days on this device. */
export const snooze = (card: TSnoozable) => {
  try {
    localStorage.setItem(keyOf(card), String(Date.now() + SNOOZE_DAYS * DAY_MS));
  } catch {
    // storage is off: the card only stays away until the next load
  }
};

export const isSnoozed = (card: TSnoozable): boolean => {
  try {
    return Number(localStorage.getItem(keyOf(card)) ?? 0) > Date.now();
  } catch {
    return false;
  }
};
