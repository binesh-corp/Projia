import type { Locale } from "../i18n";

export type TeamKey = "software" | "marketing" | "construction" | "engineering" | "consulting";
export type Currency = "USD" | "EUR" | "AED" | "IRR";

interface BaseTeam {
  /** Prefix of the work item numbers. */
  key: string;
  cur: Currency;
  /** Hourly rate of each person. */
  rates: number[];
  people: string[];
  /** [start day, length in days] of each work item. */
  plan: [number, number][];
  /** Module of each work item. */
  mod: number[];
  /** Estimated hours. */
  est: number[];
  /** Logged hours. */
  log: number[];
  /** State of each work item: 0 to do, 1 in progress, 2 in review, 3 done. */
  st: number[];
}

/* The only source of numbers on the page. Every total is worked out from it. */
// prettier-ignore
export const BASE: Record<TeamKey, BaseTeam> = {
  software: { key: "APP", cur: "USD", rates: [65, 55, 60, 50], people: ["Sara Lind", "Omar Haddad", "Mina Rad", "Leo Costa"], plan: [[0, 4], [1, 5], [4, 4], [5, 5], [7, 5], [10, 4]], mod: [0, 1, 0, 1, 2, 2], est: [12, 16, 10, 20, 14, 8], log: [11, 18, 10, 9, 6, 0], st: [3, 3, 2, 1, 1, 0] },
  marketing: { key: "CAM", cur: "EUR", rates: [48, 42, 55, 40], people: ["Elif Kaya", "Tom Berger", "Nora Vidal", "Sam Okoro"], plan: [[0, 5], [2, 4], [3, 5], [6, 4], [6, 6], [10, 4]], mod: [0, 1, 2, 1, 0, 2], est: [8, 12, 14, 12, 10, 6], log: [8, 14, 12, 10, 7, 0], st: [3, 3, 2, 1, 1, 0] },
  construction: { key: "RIV", cur: "AED", rates: [140, 110, 160, 95], people: ["Karim Nasser", "Ivan Petrov", "Lina Aziz", "Joe Mensah"], plan: [[0, 4], [0, 6], [3, 4], [5, 5], [8, 4], [9, 5]], mod: [1, 1, 0, 2, 0, 2], est: [14, 20, 10, 18, 12, 6], log: [15, 19, 8, 10, 4, 0], st: [3, 3, 2, 1, 1, 0] },
  engineering: { key: "PMP", cur: "IRR", rates: [9000000, 7500000, 8000000, 6000000], people: ["Dana Moradi", "Ali Rezaei", "Eva Novak", "Reza Amini"], plan: [[0, 4], [1, 6], [4, 5], [6, 5], [8, 4], [11, 3]], mod: [1, 0, 1, 0, 2, 2], est: [18, 14, 12, 16, 10, 8], log: [17, 16, 11, 12, 8, 0], st: [3, 3, 2, 1, 1, 0] },
  consulting: { key: "ADV", cur: "USD", rates: [120, 95, 110, 70], people: ["Hana Weiss", "Luis Ortega", "Amina Diallo", "Jonas Berg"], plan: [[0, 4], [1, 5], [3, 5], [5, 5], [8, 4], [10, 4]], mod: [0, 1, 0, 1, 2, 2], est: [10, 16, 12, 18, 10, 6], log: [9, 19, 11, 8, 4, 0], st: [3, 3, 2, 1, 1, 0] },
};

export const TEAMS = Object.keys(BASE) as TeamKey[];
export const isTeam = (value: string | null): value is TeamKey => TEAMS.some((k) => k === value);

/* PEOPLE: [members, hours needed each week, share of the new work] for each skill group. One person has 40 hours. */
// prettier-ignore
export const CREW: Record<TeamKey, [number, number, number][]> = {
  software: [[5, 188, 0.6], [2, 58, 0.2], [2, 40, 0.2]],
  marketing: [[3, 108, 0.6], [2, 60, 0.2], [2, 40, 0.2]],
  construction: [[6, 230, 0.6], [2, 60, 0.2], [2, 38, 0.2]],
  engineering: [[3, 110, 0.6], [2, 62, 0.2], [2, 42, 0.2]],
  consulting: [[4, 150, 0.6], [1, 26, 0.2], [2, 40, 0.2]],
};

/* [delivered, delivered on time], first for people, then for skill groups. */
// prettier-ignore
export const ONTIME: [number, number][][] = [
  [[6, 6], [8, 7], [5, 4], [3, 3]],
  [[31, 26], [14, 13], [12, 12]],
];

/** Load of each person this month. */
export const PERSON = [0.82, 1.04, 0.66, 0.45];
/** Person assigned to each work item. */
export const WHO = [0, 1, 2, 0, 1, 3];
/** Percent of each person's time allocated to the project. */
export const ALLOC = [40, 30, 25, 20];

export type Team = ReturnType<typeof team>;

/** Texts and numbers of one team in one language. */
export function team(k: TeamKey, locale: Locale) {
  const x = locale.teams[k];
  return {
    ...BASE[k],
    phrase: x[1],
    project: x[2],
    tasks: x[3],
    mods: x[4],
    tree: [x[2], x[5], x[6]],
    subs: x[7],
    label: x[8],
    desc: x[9],
    idea: x[10],
    ask: x[11],
    ai: x[12],
    groups: x[13],
  };
}
