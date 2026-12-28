/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

const WHITESPACE = /\s/;

/** The trigger `char` the caret is in: at the text start or after whitespace, no whitespace up to the caret. */
const findCharTrigger = (char: string, text: string, caret: number): { start: number; query: string } | null => {
  const end = Math.min(Math.max(Math.trunc(caret) || 0, 0), text.length);
  for (let i = end - 1; i >= 0; i--) {
    const ch = text[i];
    if (WHITESPACE.test(ch)) return null;
    if (ch === char) {
      if (i === 0 || WHITESPACE.test(text[i - 1])) return { start: i, query: text.slice(i + 1, end) };
      return null;
    }
  }
  return null;
};

/** `!` links a work item or a module. */
export const findModuleTrigger = (text: string, caret: number) => findCharTrigger("!", text, caret);

/** The reference the caret is writing, as in comments: `!` for work items and modules, `@` for people. */
export const findRefTrigger = (
  text: string,
  caret: number
): { char: "!" | "@"; start: number; query: string } | null => {
  const item = findCharTrigger("!", text, caret);
  if (item) return { char: "!", ...item };
  const person = findCharTrigger("@", text, caret);
  return person ? { char: "@", ...person } : null;
};

/** Remove `text[start..caret]` (the `!query`), keep everything after the caret, and collapse one doubled space. */
export const applyModulePick = (text: string, trigger: { start: number }, caret: number): string => {
  const end = Math.min(Math.max(Math.trunc(caret) || 0, trigger.start), text.length);
  const before = text.slice(0, trigger.start);
  const after = text.slice(end);
  if (before.endsWith(" ") && after.startsWith(" ")) return before + after.slice(1);
  return before + after;
};

const normalize = (value: string): string =>
  value
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase();

/** Case-insensitive, Persian-safe substring filter. An empty query returns everything. */
export const filterModules = <T extends { name: string }>(modules: T[], query: string): T[] => {
  const q = normalize(query.trim());
  if (!q) return modules;
  return modules.filter((m) => normalize(m.name).includes(q));
};
