/**
 * Last step of `pnpm build`: writes one complete HTML file for each language into dist/,
 * with the sitemap and robots.txt. The output needs no server.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(app, "dist");
const server = path.join(dist, ".server");

const { LANGS, langPath, renderPage, renderRobots, renderSitemap } = await import(
  pathToFileURL(path.join(server, "entry-server.js")).href
);
const template = await readFile(path.join(dist, "index.html"), "utf8");
const manifest = JSON.parse(await readFile(path.join(dist, ".vite/manifest.json"), "utf8"));

/** Files that only this language needs, linked in the head so the browser finds them at once. */
function pageLinks(lang) {
  const text = manifest[`src/i18n/locales/${lang}.json`];
  if (!text) throw new Error(`No text chunk for "${lang}" in the build manifest`);
  const links = [`<link rel="modulepreload" crossorigin href="/${text.file}">`];
  if (lang === "zh") {
    /* The chunk holds only font faces, so the manifest names the style sheet itself. */
    const styles = manifest["src/fonts/noto-sans-sc.ts"]?.file;
    if (!styles?.endsWith(".css")) throw new Error("No style sheet for the Chinese font in the build manifest");
    links.push(`<link rel="stylesheet" crossorigin href="/${styles}">`);
  }
  return links.map((link) => `    ${link}\n`).join("");
}

await Promise.all(
  LANGS.map(async (lang) => {
    const folder = path.join(dist, langPath(lang));
    await mkdir(folder, { recursive: true });
    const page = renderPage(template, lang).replace("  </head>", () => `${pageLinks(lang)}  </head>`);
    await writeFile(path.join(folder, "index.html"), page);
  })
);
await writeFile(path.join(dist, "sitemap.xml"), renderSitemap());
await writeFile(path.join(dist, "robots.txt"), renderRobots());
await rm(path.join(dist, ".vite"), { recursive: true });
await rm(server, { recursive: true });
console.log(`Wrote ${LANGS.length} pages to dist/`);
