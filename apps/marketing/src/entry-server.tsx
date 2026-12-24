import { renderToString } from "react-dom/server";
import { LANGS, htmlLang, isRtl, langPath, type Lang, type Locale } from "./i18n";
import ar from "./i18n/locales/ar.json";
import en from "./i18n/locales/en.json";
import fa from "./i18n/locales/fa.json";
import fr from "./i18n/locales/fr.json";
import ru from "./i18n/locales/ru.json";
import tr from "./i18n/locales/tr.json";
import zh from "./i18n/locales/zh.json";
import { Landing } from "./Landing";
import { SITE_URL } from "./lib/links";

/* JSON modules are typed as plain arrays; the locale test checks the fixed shape of a team entry. */
export const LOCALES = { en, fa, ar, fr, ru, tr, zh } as unknown as Record<Lang, Locale>;

export { LANGS, langPath };

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const pageUrl = (lang: Lang) => SITE_URL + langPath(lang);

/** Every language of the page, for hreflang. English is the default for any other language. */
const alternates = (): [code: string, url: string][] => [
  ...LANGS.map((lang): [string, string] => [htmlLang(lang), pageUrl(lang)]),
  ["x-default", pageUrl("en")],
];

function head(lang: Lang) {
  const { ui } = LOCALES[lang];
  const title = escapeHtml(`Projia: ${ui.h1}`);
  const description = escapeHtml(ui.sub);
  const url = pageUrl(lang);
  const image = `${SITE_URL}/og.jpg`;
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    ...alternates().map(([code, href]) => `<link rel="alternate" hreflang="${code}" href="${href}" />`),
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Projia" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(`Projia: ${LOCALES.en.ui.h1}`)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ].join("\n    ");
}

/** Fills the page template with one language. */
export function renderPage(template: string, lang: Lang) {
  const app = renderToString(<Landing startLanguage={lang} locale={LOCALES[lang]} />);
  return template
    .replace('<html lang="en" dir="ltr">', `<html lang="${htmlLang(lang)}" dir="${isRtl(lang) ? "rtl" : "ltr"}">`)
    .replace('data-lang="en"', `data-lang="${lang}"`)
    .replace("<!--page-head-->", () => head(lang))
    .replace("<!--page-body-->", () => app);
}

export function renderSitemap() {
  const links = alternates()
    .map(([code, href]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${href}" />`)
    .join("\n");
  const urls = LANGS.map((lang) => `  <url>\n    <loc>${pageUrl(lang)}</loc>\n${links}\n  </url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`;
}

export const renderRobots = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
