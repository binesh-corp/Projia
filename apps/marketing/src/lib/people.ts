import type { ChangeEvent } from "react";
import { CREW, ONTIME, PERSON, type Team, type TeamKey } from "../data/teams";
import type { Lang, Ui } from "../i18n";
import { formatDate, type Tools } from "./format";

export interface Tab {
  name: string;
  on: boolean;
  pick: () => void;
}

/** The load bars run to 140%. */
const TOP = 1.4;

const loadClass = (r: number) => {
  if (r > 1) return "short";
  return r < 0.75 ? "free" : "even";
};

export function hrScene(
  k: TeamKey,
  T: Team,
  U: Ui,
  extra: number,
  F: Tools,
  tabs: Tab[],
  rep: number,
  drag: (e: ChangeEvent<HTMLInputElement>) => void
) {
  const load = CREW[k].map(([m, need, share], i) => {
    const cap = m * 40;
    const h = Math.round(need + extra * share);
    return { n: T.groups[i], m, cap, h, r: h / cap };
  });
  const pct = (r: number) => F.pct(Math.round(r * 100));
  const status = (c: string, d: number) => {
    if (c === "free") return F.t(U.hFree, F.h(d));
    if (c === "even") return U.hBal;
    return F.t(-d >= 20 ? U.hHire : U.hShort, F.h(-d));
  };
  return {
    val: extra,
    label: F.t(U.hNew, F.h(extra)),
    cap: 100 / TOP + "%",
    drag,
    tabs,
    groups: load.map((g) => {
      const c = loadClass(g.r);
      return {
        n: g.n,
        m: F.t(U.hMem, F.n(g.m)),
        c,
        s: status(c, g.cap - g.h),
        w: (Math.min(g.r, 1) / TOP) * 100 + "%",
        o: (Math.max(Math.min(g.r, TOP) - 1, 0) / TOP) * 100 + "%",
        p: U.hLoad + ": " + pct(g.r),
        k: F.h(g.cap),
      };
    }),
    rows: (rep ? load.map((g) => ({ n: g.n, r: g.r })) : T.people.map((n, i) => ({ n, r: PERSON[i] }))).map((x, i) => ({
      n: x.n,
      v: U.hLoad + " " + pct(x.r),
      w: Math.min(x.r * 100, 100) + "%",
      t: F.t(U.hOn, F.t(U.of, F.n(ONTIME[rep][i][1]), F.n(ONTIME[rep][i][0]))),
    })),
  };
}

export type Calendar = "gregory" | "persian" | "islamic-umalqura";
export interface Person {
  lang: Lang;
  cal: Calendar;
  tz: string;
}

/** What each person reads on their own screen: [locale, due date, last update, in progress]. */
export const LANG: Record<Lang, [locale: string, due: string, updated: string, state: string]> = {
  en: ["en", "Due date", "Last update", "In progress"],
  fa: ["fa-IR", "موعد", "آخرین به‌روزرسانی", "در حال انجام"],
  ar: ["ar-SA", "تاريخ الاستحقاق", "آخر تحديث", "قيد التنفيذ"],
  fr: ["fr", "Échéance", "Dernière mise à jour", "En cours"],
  tr: ["tr", "Bitiş tarihi", "Son güncelleme", "Devam ediyor"],
  ru: ["ru", "Срок", "Последнее обновление", "В работе"],
  zh: ["zh-CN", "截止日期", "最后更新", "进行中"],
};

/** A date in one person's own language, calendar and time zone. */
export function personDate(p: Person, d: Date, o: Intl.DateTimeFormatOptions) {
  try {
    return formatDate(LANG[p.lang][0] + "-u-ca-" + p.cal, d, o);
  } catch {
    return formatDate("en", d, o);
  }
}
