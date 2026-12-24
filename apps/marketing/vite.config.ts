import { readFile } from "node:fs/promises";
import { defineConfig, type Plugin } from "vite";

/**
 * Family name and weights of each self-hosted font. The weights are the ones the design was approved
 * with: a heavier style, such as 800 in Russian headings, stays at the last weight in the list.
 */
const FONTS: Record<string, { family: string; weights: string[] }> = {
  inter: { family: "Inter", weights: ["400 600"] },
  "plus-jakarta-sans": { family: "Plus Jakarta Sans", weights: ["600 800"] },
  "noto-sans-sc": { family: "Noto Sans SC", weights: ["400", "600 700"] },
};

/** Rewrites the Fontsource style sheets to the names and weights above. */
function fontFaces(): Plugin {
  return {
    name: "projia-font-faces",
    enforce: "pre",
    transform(code, id) {
      const name = /@fontsource-variable[\\/]([\w-]+)[\\/][\w-]+\.css/.exec(id)?.[1];
      const font = name && FONTS[name];
      if (!font) return null;
      return code.replace(/@font-face\s*\{[^}]*\}/g, (face) =>
        font.weights
          .map((weight) =>
            face
              .replace(/font-family:[^;]+;/, `font-family: "${font.family}";`)
              .replace(/font-weight:[^;]+;/, `font-weight: ${weight};`)
          )
          .join("\n")
      );
    },
  };
}

/** Renders the pages on request in `pnpm dev`, the way tools/prerender.mjs does for the build. */
function devPages(): Plugin {
  return {
    name: "projia-dev-pages",
    apply: "serve",
    configureServer(server) {
      return () => {
        server.middlewares.use(async (req, res, next) => {
          try {
            const url = req.originalUrl ?? "/";
            const { LANGS, PAGES, pagePath, renderPage } = (await server.ssrLoadModule(
              "/src/entry-server.tsx"
            )) as typeof import("./src/entry-server");
            const { pathname } = new URL(url, "http://localhost");
            const found = PAGES.flatMap((p) => LANGS.map((l) => [l, p] as const)).find(
              (x) => pagePath(...x) === pathname
            );
            if (!found) return next();
            const template = await readFile(new URL("index.html", import.meta.url), "utf8");
            const page = renderPage(await server.transformIndexHtml(url, template), ...found);
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.end(page);
          } catch (error) {
            next(error);
          }
        });
      };
    },
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  appType: "mpa",
  plugins: [fontFaces(), devPages()],
  server: {
    host: "localhost",
    port: 3003,
    strictPort: true,
  },
  preview: {
    host: "localhost",
    port: 3003,
    strictPort: true,
  },
  build: {
    target: "es2022",
    cssMinify: true,
    manifest: !isSsrBuild,
    copyPublicDir: !isSsrBuild,
    /* Small font files must stay files, so a browser fetches only the ones it needs. */
    assetsInlineLimit: 0,
  },
}));
