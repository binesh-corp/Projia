import { describe, expect, it } from "vitest";
import { TEAMS } from "../src/data/teams";
import { WALL } from "../src/data/wall";
import { LOCALES, PRICING } from "../src/entry-server";
import { LANGS } from "../src/i18n";

/** Shape of a value: its keys, list lengths and placeholders, without the words. */
function shape(value: unknown): unknown {
  if (typeof value === "string") return [...new Set(value.match(/\{[a-z]\}/g))].toSorted().join("");
  if (Array.isArray(value)) return value.map(shape);
  return Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, shape(v)]));
}

describe("locale files", () => {
  it.each(LANGS)("%s has the keys, list lengths and placeholders of English", (lang) => {
    expect(shape(LOCALES[lang])).toEqual(shape(LOCALES.en));
  });

  it.each(LANGS)("%s names every feature on the wall and every team", (lang) => {
    expect(LOCALES[lang].wall).toHaveLength(WALL.length);
    for (const k of TEAMS) {
      const text = LOCALES[lang].teams[k];
      expect(text.map((x) => (Array.isArray(x) ? x.length : "text"))).toEqual([
        "text",
        "text",
        "text",
        6,
        3,
        "text",
        "text",
        3,
        "text",
        "text",
        "text",
        "text",
        3,
        3,
      ]);
    }
  });

  it.each(LANGS)("%s has the text of the price page", (lang) => {
    expect(shape(PRICING[lang].ui)).toEqual(shape(PRICING.en.ui));
    /* The product itself names its features in Persian. */
    expect(Object.keys(PRICING[lang].features)).toEqual(lang === "fa" ? [] : Object.keys(PRICING.en.features));
  });

  it.each(LANGS)("%s keeps Projia and Intake as they are", (lang) => {
    expect(LOCALES[lang].wall).toContain("Intake");
    expect(LOCALES[lang].ui.sub).toContain("Projia");
  });

  it("leads with AI and asks for approval", () => {
    expect(LOCALES.en.ui.h1).toBe("Say what needs doing. AI sets up your board.");
    expect(LOCALES.fa.ui.h1).toBe("بگویید چه کاری لازم است، AI تسک بورد را می‌چیند.");
    expect(LOCALES.en.ui.sub).toContain("approve");
  });
});
