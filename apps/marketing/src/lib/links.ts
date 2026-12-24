import { langPath, type Lang } from "../i18n";
import type { TeamKey } from "../data/teams";

const trim = (url: string) => url.replace(/\/+$/, "");

export const APP_URL = trim(import.meta.env.VITE_APP_URL || "http://localhost:3000");
export const SITE_URL = trim(import.meta.env.VITE_SITE_URL || "https://projia.io");

/** Link into the product. */
export const appUrl = (path: string) => APP_URL + path;

/** The same page in another language, with the chosen team kept. */
export const langUrl = (lang: Lang, team: TeamKey) => `${langPath(lang)}?team=${team}`;
