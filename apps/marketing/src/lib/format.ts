import type { Currency } from "../data/teams";
import { isRtl, type Lang, type Ui } from "../i18n";

const LC: Record<Lang, string> = {
  en: "en-US",
  fa: "fa-IR",
  ar: "ar-SA-u-ca-gregory-nu-latn",
  fr: "fr-FR",
  ru: "ru-RU",
  tr: "tr-TR",
  zh: "zh-CN",
};
const HOUR: Record<Exclude<Lang, "ar">, string> = { en: "h", fa: "ساعت", fr: "h", ru: "ч", tr: "sa", zh: "小时" };
type NamedCurrency = Exclude<Currency, "IRR">;
const COIN: Partial<Record<Lang, Record<NamedCurrency, string>>> = {
  fa: { USD: "دلار", EUR: "یورو", AED: "درهم" },
  ar: { USD: "دولار", EUR: "يورو", AED: "درهم" },
};
const RIAL: Record<Exclude<Lang, "zh">, string> = {
  en: "M rial",
  fa: " میلیون ریال",
  ar: " مليون ريال",
  fr: " M de rials",
  ru: " млн риалов",
  tr: " milyon riyal",
};
/* The sample fortnight starts on each calendar's first day of the week. */
const FIRST: Partial<Record<Lang, string>> = { fa: "2027-01-09", ar: "2027-01-10" };

/**
 * Node and browsers disagree on the narrow spaces that Intl writes. Every Intl result goes
 * through here, so the built page and the browser produce the same text.
 */
export const plainSpaces = (text: string) => text.replace(/[\u202f\u2009]/g, "\u00a0");

/* Making a formatter is slow and the page formats every number again on each step, so they are kept. */
const formatters = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();
function keep<T extends Intl.DateTimeFormat | Intl.NumberFormat>(key: string, make: () => T): T {
  const kept = formatters.get(key) ?? make();
  formatters.set(key, kept);
  return kept as T;
}

export const formatDate = (locale: string, date: Date, options: Intl.DateTimeFormatOptions) =>
  plainSpaces(
    keep(`date ${locale} ${JSON.stringify(options)}`, () => new Intl.DateTimeFormat(locale, options)).format(date)
  );

const formatNumber = (locale: string, value: number, options?: Intl.NumberFormatOptions) =>
  plainSpaces(
    keep(`number ${locale} ${JSON.stringify(options)}`, () => new Intl.NumberFormat(locale, options)).format(value)
  );

/** A count with its unit in words, such as "3 months". */
export const formatUnit = (lang: Lang, value: number, unit: string) =>
  formatNumber(LC[lang], value, { style: "unit", unit, unitDisplay: "long" });

export type Tools = ReturnType<typeof tools>;

/** TOOLS: numbers, hours, money and dates the way one language writes them. */
export function tools(lang: Lang, u: Ui) {
  const loc = LC[lang];
  const start = new Date((FIRST[lang] || "2027-01-11") + "T12:00:00Z").getTime();
  const at = (d: number) => new Date(start + d * 864e5);
  const date = (d: number, o: Intl.DateTimeFormatOptions) => formatDate(loc, at(d), { ...o, timeZone: "UTC" });
  const n = (v: number, o?: Intl.NumberFormatOptions) => formatNumber(loc, v, o);
  /* Keeps a Latin name from reordering the right-to-left sentence around it. */
  const iso = (v?: string) => (isRtl(lang) && v && /[A-Za-z]/.test(v) ? "\u2068" + v + "\u2069" : (v ?? ""));
  const hours = (v: number) => {
    if (lang !== "ar") return n(v) + "\u00a0" + HOUR[lang];
    if (v === 2) return "ساعتان";
    if (v === 1) return "ساعة واحدة";
    return n(v) + "\u00a0" + (v >= 3 && v <= 10 ? "ساعات" : "ساعة");
  };
  const rial = (v: number) => {
    if (lang === "zh")
      return (v >= 1e8 ? n(v / 1e8, { maximumFractionDigits: 2 }) + " 亿" : n(v / 1e4) + " 万") + "里亚尔";
    return n(v / 1e6, { maximumFractionDigits: v >= 1e8 ? 0 : 1 }) + RIAL[lang];
  };
  return {
    u,
    rtl: isRtl(lang),
    n,
    sep: { fa: "، ", ar: "، ", zh: "，" }[lang as string] || ", ",
    col: { fr: " : ", zh: "：" }[lang as string] || ": ",
    t: (s: string, a?: string, b?: string) => s.replace("{a}", () => iso(a)).replace("{b}", () => iso(b)),
    iso,
    pct: (v: number) => n(v / 100, { style: "percent" }),
    h: hours,
    day: (d: number) => date(d, { day: "numeric", month: "short" }),
    dom: (d: number) => (lang === "zh" ? String(at(d).getUTCDate()) : date(d, { day: "numeric" })),
    week: (nar: boolean) => [0, 1, 2, 3, 4, 5, 6].map((d) => date(d, { weekday: nar ? "narrow" : "short" })),
    money: (v: number, c: Currency) => {
      if (c === "IRR") return rial(v);
      const coin = COIN[lang];
      if (coin) return n(Math.round(v)) + "\u00a0" + coin[c];
      return n(v, { style: "currency", currency: c, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 });
    },
  };
}
