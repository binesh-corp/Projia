import type en from "./locales/en.json";
import type { TeamKey } from "../data/teams";

export const LANGS = ["en", "fa", "ar", "fr", "ru", "tr", "zh"] as const;
export type Lang = (typeof LANGS)[number];

/** Interface text. The English file sets the shape; a test keeps the other six in step with it. */
export type Ui = (typeof en)["ui"];

/**
 * Text of one team, in file order: name, phrase, project, tasks, modules, story, feature, subtasks,
 * label, description, idea, AI request, AI tasks, skill groups.
 */
export type TeamText = [
  name: string,
  phrase: string,
  project: string,
  tasks: string[],
  modules: string[],
  story: string,
  feature: string,
  subtasks: string[],
  label: string,
  description: string,
  idea: string,
  request: string,
  requestTasks: string[],
  groups: string[],
];

export interface Locale {
  ui: Ui;
  /** Names on the feature wall, in the same order as WALL. */
  wall: string[];
  teams: Record<TeamKey, TeamText>;
}

type ListKey = { [K in keyof Ui]: Ui[K] extends string[] ? K : never }[keyof Ui];

/** Interface text with each list spread into numbered keys, so markup can name one entry: `lv0`, `lv1`. */
export type FlatUi = Omit<Ui, ListKey> & Record<`${ListKey}${number}`, string>;

export function flatten(ui: Ui): FlatUi {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(ui)) {
    if (Array.isArray(value)) value.forEach((entry, i) => (flat[key + i] = entry));
    else flat[key] = value;
  }
  return flat as FlatUi;
}

export const isRtl = (lang: Lang) => lang === "fa" || lang === "ar";
export const isLang = (value: string): value is Lang => (LANGS as readonly string[]).includes(value);

/** Language tag for `<html lang>` and `hreflang`. */
export const htmlLang = (lang: Lang) => (lang === "zh" ? "zh-CN" : lang);

/** English is served at the root, each other language in its own folder. */
export const langPath = (lang: Lang) => (lang === "en" ? "/" : `/${lang}/`);
