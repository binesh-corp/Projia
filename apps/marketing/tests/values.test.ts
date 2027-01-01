import { describe, expect, it } from "vitest";
import { TEAMS, type TeamKey } from "../src/data/teams";
import { LOCALES } from "../src/entry-server";
import { LANGS } from "../src/i18n";
import { HERO, VIEWS } from "../src/lib/stage";
import { SCENES, type SceneKey } from "../src/Landing";
import { valsOf } from "./helpers";

const steps = (at: (k: SceneKey) => number) =>
  Object.fromEntries(Object.keys(SCENES).map((k) => [k, at(k as SceneKey)])) as Record<SceneKey, number>;

/** Every text and number in a value, with its path. */
function leaves(value: unknown, path = ""): [string, unknown][] {
  if (typeof value === "function") return [];
  if (value === null || typeof value !== "object") return [[path, value]];
  return Object.entries(value).flatMap(([k, v]) => leaves(v, `${path}.${k}`));
}

/* `u` is the raw interface text, where placeholders belong. */
const bad = ({ u: _u, ...vals }: ReturnType<typeof valsOf>) =>
  leaves(vals).filter(([, v]) => v === undefined || Number.isNaN(v) || /undefined|NaN|\{[a-z]\}/.test(String(v)));

const plain = (x: string) => x.replace(/\u00a0/g, " ");

describe("page values", () => {
  const cases = LANGS.flatMap((lang) => TEAMS.map((team) => [lang, team] as const));

  it.each(cases)("%s, %s: no hole in any scene, step or view", (lang, team) => {
    for (let i = 0; i < 25; i++) {
      const s = steps((k) => i % SCENES[k].n);
      const patch = { s, conv: i % 3, rep: i % 2, view: VIEWS[i % 5], narHero: i % 2 === 0, narViews: i % 2 === 1 };
      expect(bad(valsOf(lang, team, patch))).toEqual([]);
    }
  });

  it.each<[TeamKey, string, string]>([
    ["software", "$3,220", "$4,730"],
    ["marketing", "€2,406", "€2,894"],
    ["construction", "AED 7,310", "AED 10,170"],
    ["engineering", "529M rial", "630M rial"],
    ["consulting", "$5,435", "$7,570"],
  ])("%s has spent %s of %s", (team, spent, budget) => {
    const vals = valsOf("en", team, { s: { ...steps(() => 0), hero: HERO.indexOf("dashboard") } });
    expect(plain(vals.ai.cost)).toBe(`${spent} of ${budget}`);
    const tile = vals.hs.labels.find((l) => plain(l.x) === spent);
    expect(plain(tile?.s ?? "")).toContain(budget);
    expect(vals.da.budgets.map((b) => plain(b.v)).some((v) => v.startsWith(`${spent} of ${budget}, `))).toBe(true);
  });

  it("shows where 60 hours of new work fit in a software team", () => {
    const { groups } = valsOf("en", "software", { extra: 60 }).hr;
    expect(groups.map((g) => [g.n, plain(g.s)])).toEqual([
      ["Development", "24 h short, time to hire"],
      ["Testing", "Balanced"],
      ["Design", "28 h free"],
    ]);
  });

  it("marks the three AI roles that are not built yet", () => {
    expect(valsOf("en", "software").aiTabs.map((t) => t.soon)).toEqual([
      "",
      "Coming soon",
      "Coming soon",
      "Coming soon",
    ]);
  });

  it("opens the hero on the AI view, with the team's request and three tasks", () => {
    const v = valsOf("en", "marketing");
    expect(v.heroTabs[0]).toMatchObject({ name: "AI", on: true });
    expect(v.prompt.show).toBe(true);
    expect(v.prompt.ask).toContain(LOCALES.en.teams.marketing[11]);
    expect(v.prompt.tasks.map((t) => t.n)).toEqual(LOCALES.en.teams.marketing[12]);
  });

  it("writes no narrow space, which Node and browsers disagree on", () => {
    for (const [lang, team] of cases) {
      const { u: _u, ...vals } = valsOf(lang, team);
      expect(leaves(vals).filter(([, v]) => /[\u202f\u2009]/.test(String(v)))).toEqual([]);
    }
  });
});

describe("stage layout", () => {
  const views = [...new Set([...HERO, ...VIEWS])];
  const cases = views.flatMap((view) => [false, true].map((nar) => [view, nar ? "narrow" : "wide", nar] as const));

  it.each(cases)("%s, %s: all six cards stay inside the stage", (view, _name, nar) => {
    for (const team of TEAMS) {
      const hero = HERO.findIndex((v) => v === view);
      const vals =
        hero >= 0
          ? valsOf("en", team, { s: { ...steps(() => 0), hero }, narHero: nar }).hs
          : valsOf("en", team, { view: VIEWS.find((v) => v === view), narViews: nar }).vs;
      expect(vals.cards).toHaveLength(6);
      for (const card of vals.cards) {
        const [l, t, w, h] = [card.l, card.t, card.w, card.h].map(parseFloat);
        expect(l).toBeGreaterThanOrEqual(0);
        expect(t).toBeGreaterThanOrEqual(0);
        expect(l + w).toBeLessThanOrEqual(100);
        expect(t + h).toBeLessThanOrEqual(470);
      }
    }
  });
});
