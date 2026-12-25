/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { useTranslation } from "@plane/i18n";
import type { TAIChatSkill } from "@plane/types";
// local imports
import { ComposerPopover } from "./popover";
import { skillText } from "./skill-text";

export const MAX_CHOSEN = 3;

// what a workspace asks for comes first, the shipped library last
const GROUPS = ["forced", "workspace", "user", "instance", "system"] as const;

type TProps = { skills: TAIChatSkill[]; chosen: string[]; onChange: (chosen: string[]) => void };

type TListProps = TProps;

function SkillList({ skills, chosen, onChange }: TListProps) {
  const { t, currentLocale } = useTranslation();
  const [query, setQuery] = useState("");
  const number = new Intl.NumberFormat(currentLocale).format;

  const wanted = query.trim().toLocaleLowerCase(currentLocale);
  const rows = skills
    .map((skill) => ({ skill, ...skillText(t, skill) }))
    .filter((row) => `${row.title} ${row.about} ${row.skill.name}`.toLocaleLowerCase(currentLocale).includes(wanted))
    .toSorted((a, b) => a.title.localeCompare(b.title, currentLocale));
  const full = chosen.length >= MAX_CHOSEN;

  return (
    <>
      <input
        // the list is opened to look something up
        // oxlint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        dir="auto"
        type="search"
        value={query}
        placeholder={t("assistant.skills.search")}
        aria-label={t("assistant.skills.search")}
        className="w-full shrink-0 rounded-md border border-subtle bg-surface-1 px-2 py-1.5 text-body-xs-regular text-primary outline-none focus:border-accent-strong"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => event.key !== "Escape" && event.stopPropagation()}
      />
      <div className="flex shrink-0 items-center justify-between text-tertiary">
        <span>{t("assistant.skills.counter", { count: number(chosen.length), max: number(MAX_CHOSEN) })}</span>
        {chosen.length > 0 && (
          <button type="button" className="text-accent-primary" onClick={() => onChange([])}>
            {t("assistant.skills.clear")}
          </button>
        )}
      </div>
      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
        {rows.length === 0 && (
          <span className="py-3 text-center text-tertiary">{t("assistant.skills.none_found")}</span>
        )}
        {GROUPS.map((group) => {
          const members = rows.filter((row) => (row.skill.forced ? "forced" : row.skill.scope) === group);
          if (members.length === 0) return null;
          return (
            <div key={group} className="flex flex-col gap-0.5">
              <span className="px-2 text-caption-sm-regular text-tertiary">
                {t(group === "forced" ? "assistant.skills.forced" : `assistant.skills.scope.${group}`)}
              </span>
              {members.map(({ skill, title, about }) => {
                const on = skill.forced || chosen.includes(skill.id);
                return (
                  <button
                    key={skill.id}
                    type="button"
                    aria-pressed={on}
                    disabled={skill.forced || (!on && full)}
                    title={about}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start disabled:cursor-default ${
                      on ? "bg-accent-primary/10" : "hover:bg-surface-2 disabled:opacity-50"
                    }`}
                    onClick={() => onChange(on ? chosen.filter((id) => id !== skill.id) : [...chosen, skill.id])}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span dir="auto" className="truncate text-body-xs-semibold text-primary">
                        {title}
                      </span>
                      <span dir="auto" className="truncate text-caption-sm-regular text-tertiary">
                        {about}
                      </span>
                    </span>
                    <span className="w-4 shrink-0 text-center text-accent-primary" aria-hidden>
                      {on ? "✓" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** The button that opens the skills of this chat: the workspace's forced ones and up to three picked. */
export function AssistantSkillPicker({ skills, chosen, onChange }: TProps) {
  const { t } = useTranslation();
  if (skills.length === 0) return null;

  return (
    <ComposerPopover label={t("assistant.skills.pick")} trigger={<span>+ {t("assistant.skills.title")}</span>}>
      <SkillList skills={skills} chosen={chosen} onChange={onChange} />
    </ComposerPopover>
  );
}

/** The skills this chat carries, above the message box, each removable unless required. */
export function AssistantSkillChips({ skills, chosen, onChange }: TProps) {
  const { t } = useTranslation();
  const active = skills.filter((skill) => skill.forced || chosen.includes(skill.id));
  if (active.length === 0) return null;

  return (
    <ul className="flex flex-wrap gap-1">
      {active.map((skill) => {
        const { title, about } = skillText(t, skill);
        return (
          <li
            key={skill.id}
            title={about}
            className="flex max-w-full items-center gap-1 rounded-full bg-accent-primary/10 py-0.5 ps-2.5 pe-1.5 text-body-xs-medium text-primary"
          >
            <span dir="auto" className="truncate">
              {title}
            </span>
            {skill.forced ? (
              <span className="text-caption-sm-regular text-tertiary">{t("assistant.skills.forced")}</span>
            ) : (
              <button
                type="button"
                className="grid size-4 place-items-center rounded-full text-tertiary hover:bg-surface-2"
                aria-label={t("assistant.skills.remove", { name: title })}
                onClick={() => onChange(chosen.filter((id) => id !== skill.id))}
              >
                ×
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
