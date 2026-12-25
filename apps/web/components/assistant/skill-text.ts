/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TAIChatSkill } from "@plane/types";

type TTranslate = (key: string) => string;

/** A skill's title and summary as shown: the shipped ones are translated, the rest are as written. */
export const skillText = (t: TTranslate, skill: TAIChatSkill) => {
  const own = { title: skill.name, about: skill.description };
  if (skill.scope !== "system") return own;
  const key = `assistant.skills.builtin.${skill.name}`;
  const title = t(`${key}.title`);
  // a shipped skill added later than its translation shows as written
  return title === `${key}.title` ? own : { title, about: t(`${key}.about`) };
};
