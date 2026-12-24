import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCALES, renderPage, renderSitemap } from "../src/entry-server";
import { LANGS } from "../src/i18n";

/* The build runs this same function on the same template; scripts/prerender.mjs only adds asset links. */
const template = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const escape = (x: string) => x.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const url = { en: "/", fa: "/fa/", ar: "/ar/", fr: "/fr/", ru: "/ru/", tr: "/tr/", zh: "/zh/" };

describe("built pages", () => {
  it.each(LANGS)("%s has its own language, direction, title and addresses", (lang) => {
    const html = renderPage(template, lang);
    const code = lang === "zh" ? "zh-CN" : lang;
    const dir = lang === "fa" || lang === "ar" ? "rtl" : "ltr";
    const { h1, sub } = LOCALES[lang].ui;
    expect(html).toContain(`<html lang="${code}" dir="${dir}">`);
    expect(html).toContain(`<div class="pj software " id="top" lang="${lang}" dir="${dir}">`);
    expect(html).toContain(`<title>Projia: ${escape(h1)}</title>`);
    expect(html).toContain(`<meta name="description" content="${escape(sub)}" />`);
    expect(html).toContain(`<link rel="canonical" href="https://projia.io${url[lang]}" />`);
    for (const other of LANGS)
      expect(html).toContain(`hreflang="${other === "zh" ? "zh-CN" : other}" href="https://projia.io${url[other]}"`);
    expect(html).toContain('hreflang="x-default" href="https://projia.io/"');
    expect(html).not.toMatch(/<!--page-|undefined|NaN/);
  });

  it("links sign-up, pricing and log-in to the product, and Pricing in the menu to the trial", () => {
    const html = renderPage(template, "en");
    for (const path of ["/sign-up", "/pricing", "/"]) expect(html).toContain(`href="http://localhost:3000${path}"`);
    expect(html.match(/<a href="#trial">Pricing<\/a>/g)).toHaveLength(2);
  });

  it("lists every page in the sitemap", () => {
    const sitemap = renderSitemap();
    for (const lang of LANGS) expect(sitemap).toContain(`<loc>https://projia.io${url[lang]}</loc>`);
    expect(sitemap.match(/hreflang=/g)).toHaveLength(LANGS.length * 8);
  });
});
