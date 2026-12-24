/**
 * Last step of `pnpm build`: writes one complete HTML file for each page and language into
 * dist/, with the sitemap and robots.txt. The output needs no server.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(app, "dist");
const server = path.join(dist, ".server");

const { LANGS, PAGES, pagePath, renderPage, renderRobots, renderSitemap } = await import(
  pathToFileURL(path.join(server, "entry-server.js")).href
);
const template = await readFile(path.join(dist, "index.html"), "utf8");
const manifest = JSON.parse(await readFile(path.join(dist, ".vite/manifest.json"), "utf8"));

/** Files that only this page needs, linked in the head so the browser finds them at once. */
function pageLinks(lang, page) {
  const texts = [`src/i18n/locales/${lang}.json`, ...(page === "pricing" ? [`src/i18n/pricing/${lang}.json`] : [])];
  const links = texts.map((name) => {
    if (!manifest[name]) throw new Error(`No chunk for ${name} in the build manifest`);
    return `<link rel="modulepreload" crossorigin href="/${manifest[name].file}">`;
  });
  if (lang === "zh") {
    /* The chunk holds only font faces, so the manifest names the style sheet itself. */
    const styles = manifest["src/fonts/noto-sans-sc.ts"]?.file;
    if (!styles?.endsWith(".css")) throw new Error("No style sheet for the Chinese font in the build manifest");
    links.push(`<link rel="stylesheet" crossorigin href="/${styles}">`);
  }
  return links.map((link) => `    ${link}\n`).join("");
}

await Promise.all(
  PAGES.flatMap((page) => LANGS.map((lang) => [page, lang])).map(async ([page, lang]) => {
    const folder = path.join(dist, pagePath(lang, page));
    await mkdir(folder, { recursive: true });
    const html = renderPage(template, lang, page).replace("  </head>", () => `${pageLinks(lang, page)}  </head>`);
    await writeFile(path.join(folder, "index.html"), html);
  })
);
await writeFile(path.join(dist, "sitemap.xml"), renderSitemap());
await writeFile(path.join(dist, "robots.txt"), renderRobots());
await rm(path.join(dist, ".vite"), { recursive: true });
await rm(server, { recursive: true });
console.log(`Wrote ${LANGS.length * PAGES.length} pages to dist/`);
