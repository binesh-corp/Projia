import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCALES, PAGES, PRICING, renderPage, renderSitemap } from "../src/entry-server";
import { LANGS } from "../src/i18n";

/* The build runs this same function on the same template; tools/prerender.mjs only adds asset links. */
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

  it("shows the AI section first, in the page and in the menu", () => {
    const html = renderPage(template, "en");
    expect(html.indexOf('id="ai"')).toBeLessThan(html.indexOf('id="views"'));
    expect(html.indexOf('href="#ai"')).toBeLessThan(html.indexOf('href="#views"'));
  });

  it("keeps the styles of the AI section off the AI view of the hero", () => {
    const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
    /* The hero stage has the class "stage ai", so a bare .ai rule would reach it. */
    expect(css).not.toMatch(/^\.ai\b/m);
  });

  it("links sign-up and log-in to the product, and every price link to the price page", () => {
    const html = renderPage(template, "en");
    for (const path of ["/sign-up", "/"]) expect(html).toContain(`href="http://localhost:3000${path}"`);
    expect(html.match(/<a href="\/pricing\/">Pricing<\/a>/g)).toHaveLength(2);
    expect(html.match(/href="\/pricing\/"/g)).toHaveLength(4);
    expect(html).not.toContain("localhost:3000/pricing");
  });

  it.each(LANGS)("%s has a price page inside the same site", (lang) => {
    const html = renderPage(template, lang, "pricing");
    const { title } = PRICING[lang].ui;
    expect(html).toContain(`<title>Projia: ${title}</title>`);
    expect(html).toContain(`<link rel="canonical" href="https://projia.io${url[lang]}pricing/" />`);
    expect(html).toContain('hreflang="x-default" href="https://projia.io/pricing/"');
    expect(html).toContain('data-page="pricing"');
    /* The menu leads back to the sections of the front page. */
    expect(html).toContain(`href="${url[lang]}#views"`);
    expect(html).not.toMatch(/<!--page-|undefined|NaN/);
  });

  it.each(LANGS)("%s does not name the platform the product is built on", (lang) => {
    for (const page of PAGES) expect(renderPage(template, lang, page)).not.toMatch(/\bPlane\b|AGPL/);
  });

  it.each(LANGS)("%s leads to the contact form and shows the phone and address on every page", (lang) => {
    expect(renderPage(template, lang)).toContain('id="contact"');
    for (const page of PAGES) {
      const html = renderPage(template, lang, page);
      expect(html).toContain(`href="${page === "home" ? "" : url[lang]}#contact"`);
      expect(html).toContain('href="tel:+982122227375"');
      expect(html).toContain(LOCALES[lang].ui.coPlace);
      expect(html).toContain(LOCALES[lang].ui.copyright);
    }
  });

  it("lists every page in the sitemap", () => {
    const sitemap = renderSitemap();
    for (const lang of LANGS) {
      expect(sitemap).toContain(`<loc>https://projia.io${url[lang]}</loc>`);
      expect(sitemap).toContain(`<loc>https://projia.io${url[lang]}pricing/</loc>`);
    }
    expect(sitemap.match(/hreflang=/g)).toHaveLength(LANGS.length * 8 * 2);
  });
});
