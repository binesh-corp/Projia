/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the product, for the sign-up, pricing and log-in links. */
  readonly VITE_APP_URL?: string;
  /** Public origin of this site, for canonical, hreflang, Open Graph and the sitemap. */
  readonly VITE_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
