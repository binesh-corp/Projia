import { WHO, type Team } from "../data/teams";
import type { Tools } from "./format";
import { initials, pc, px, sum } from "./util";

export const HERO = ["ai", "board", "timeline", "mindmap", "dashboard"] as const;
export const VIEWS = ["list", "board", "calendar", "sheet", "timeline"] as const;
export type HeroView = (typeof HERO)[number];
export type WorkView = (typeof VIEWS)[number];
export type View = HeroView | WorkView;

export interface StageBox {
  c: string;
  l: string;
  t: string;
  w: string;
  h: string;
}
export interface StageLabel {
  c: string;
  l: string;
  t: string;
  w: string;
  x: string;
  s: string;
}

/** Module progress: the share of its work items that are done. */
export function progress(T: Team, m: number) {
  const items = T.st.filter((_, i) => T.mod[i] === m);
  return Math.round((items.filter((s) => s === 3).length / items.length) * 100);
}

/** Order of the state groups in the list view. */
const ORDER = [1, 2, 0, 3];
const countState = (T: Team, c: number) => T.st.filter((x) => x === c).length;

/** The bar chart of the dashboard view: longest value, height of the plot and its base line. */
const chart = (T: Team, nar: boolean) => ({
  mx: Math.max(...T.est, ...T.log),
  full: nar ? 150 : 290,
  base: nar ? 176 : 370,
});

/**
 * LAYOUT: where card i sits in each view, as [left, top, width, height].
 * Left and width are percentages, top and height are pixels.
 */
export function place(T: Team, view: View, i: number, nar: boolean): [number, number, number, number] {
  const col = T.st[i];
  const before = T.st.slice(0, i).filter((s) => s === col).length;
  const [s, len] = T.plan[i];
  const due = s + len - 1;
  switch (view) {
    /* The AI panel covers the stage; the hidden cards wait where the board shows them next. */
    case "ai":
    case "board":
      return nar
        ? [2 + (col % 2) * 49, (col < 2 ? 34 : 264) + before * 98, 47, 90]
        : [1.5 + col * 24.5, 50 + before * 204, 23.5, 190];
    case "timeline":
      return nar
        ? [2 + (s / 14) * 96, 70 + i * 66, (len / 14) * 96 - 0.6, 22]
        : [2 + (s / 14) * 96, 46 + i * 68, (len / 14) * 96 - 0.6, 54];
    case "mindmap": {
      const m = T.mod[i];
      const k = T.mod.slice(0, i).filter((x) => x === m).length;
      return nar ? [19 + k * 37, [86, 212, 338][m] + 66, 35, 14] : [42 + k * 15.3, [28, 180, 332][m] + 64, 14.3, 14];
    }
    case "dashboard": {
      const { mx, full, base } = chart(T, nar);
      const h = Math.max((T.log[i] / mx) * full, 4);
      return nar ? [3 + i * 16.2, base - h, 11, h] : [3.4 + i * 10, base - h, 6.4, h];
    }
    case "list": {
      const g = ORDER.indexOf(col);
      const rows = ORDER.slice(0, g).reduce((n, c) => n + countState(T, c), 0);
      return [2, 8 + (g + 1) * 30 + (rows + before) * 52, 96, 46];
    }
    case "sheet":
      return [0, 46 + i * 66, 100, 66];
    case "calendar":
      return [(due % 7) * 14.286 + 0.6, Math.floor(due / 7) * 214 + 72, 13.1, nar ? 34 : 96];
  }
}

/** Everything one stage shows: six cards, and the boxes, labels and lines behind them. */
export function stage(T: Team, view: View, nar: boolean, tick: number, F: Tools) {
  const U = F.u;
  const STATES = U.st;
  const day = F.day;
  const boxes: StageBox[] = [];
  const labels: StageLabel[] = [];
  const B = (c: string, l: number, t: number, w: number | string, h: number) =>
    boxes.push({ c, l: pc(l), t: px(t), w: typeof w === "string" ? w : pc(w), h: px(h) });
  const L = (c: string, l: number, t: number, w: number, x: string, s = "") =>
    labels.push({ c, l: pc(l), t: px(t), w: pc(w), x, s });
  let edge = "";
  let dash = "";

  if (view === "board")
    STATES.forEach((n, c) =>
      nar ? L("lh", 3 + (c % 2) * 49, c < 2 ? 9 : 239, 46, n) : L("lh", 2.5 + c * 24.5, 18, 22, n)
    );
  if (view === "timeline") {
    for (let d = 0; d < 14; d++) {
      B("b-line", 2 + (d / 14) * 96, 34, "1px", 436);
      if (!nar || d % 3 === 0) L("ln", 2.4 + (d / 14) * 96, 11, nar ? 18 : 7, day(d));
    }
    B("b-today", 2 + (8 / 14) * 96, 34, "2px", 436);
  }
  if (view === "mindmap") {
    const ys = nar ? [86, 212, 338] : [28, 180, 332];
    if (nar) {
      B("b-root", 4, 14, 92, 48);
      L("lr", 8, 28, 84, T.project);
      edge = "M9 62 V390 H15 M9 138 H15 M9 264 H15";
    } else {
      B("b-root", 3, 198, 25, 64);
      L("lr", 5, 220, 21, T.project);
      edge = ys.map((y) => `M28 230 C34 230 34 ${y + 50} 40 ${y + 50}`).join(" ") + " M74 78 H80";
      dash = "M57 128 V180";
      B("b-free", 80, 48, 18, 60);
      L("lf", 81.5, 60, 15.5, T.idea);
      L("ln", 58.5, 146, 14, U.feeds);
    }
    T.mods.forEach((n, m) => {
      const x = nar ? 15 : 40;
      const w = nar ? 81 : 34;
      B("b-node", x, ys[m], w, 100);
      L("lm", x + (nar ? 4 : 2), ys[m] + 20, w * 0.62, n);
      L("lp", x + w * 0.7, ys[m] + 20, w * 0.24, F.pct(progress(T, m)));
    });
  }
  if (view === "dashboard") {
    const { mx, full, base } = chart(T, nar);
    const a = sum(T.log);
    const b = sum(T.est);
    T.est.forEach((e, i) => {
      const h = (e / mx) * full;
      const p = place(T, view, i, nar);
      B("b-plan", p[0], base - h, p[2], h);
    });
    B("b-line", 2, base, nar ? 96 : 60, 2);
    if (!nar) L("lh", 3, 18, 56, U.hvp);
    const cost = costOf(T, T.log);
    const bud = costOf(T, T.est);
    const rows: [string, string, number][] = [
      [F.t(U.of, F.n(2), F.n(6)), U.done6, 2 / 6],
      [F.h(a), F.t(U.logOf, "", F.h(b)), a / b],
      [F.money(cost, T.cur), F.t(U.spOf, "", F.money(bud, T.cur)), cost / bud],
    ];
    rows.forEach((r, i) => {
      const x = nar ? 3 : 67;
      const w = nar ? 94 : 30;
      const y = (nar ? 232 : 44) + i * (nar ? 80 : 134);
      L("ls", x, y, w, r[0], r[1]);
      B("b-track", x, y + (nar ? 52 : 66), w, 8);
      B("b-fill", x, y + (nar ? 52 : 66), w * r[2], 8);
    });
  }
  if (view === "list") {
    let y = 8;
    ORDER.forEach((c) => {
      L("lh", 2.5, y + 7, 60, STATES[c]);
      y += 30 + countState(T, c) * 52;
    });
  }
  if (view === "sheet") {
    const g = nar ? [2, 1.1, 1] : [2.4, 1.1, 1, 0.8, 0.8];
    const tot = sum(g);
    let x = 0;
    g.forEach((f, i) => {
      L("ln", (x / tot) * (nar ? 93 : 95) + (nar ? 3.4 : 2.6), 14, 20, U.cols[i]);
      x += f;
    });
    B("b-line", 0, 45, 100, 1);
  }
  if (view === "calendar") {
    F.week(nar).forEach((d, i) => {
      L("ln", i * 14.286 + 1, 10, 12, d);
      if (i) B("b-line", i * 14.286, 0, "1px", 470);
    });
    for (let d = 0; d < 14; d++) L("lh", (d % 7) * 14.286 + 1, Math.floor(d / 7) * 214 + 44, 10, F.dom(d));
    B("b-line", 0, 34, 100, 1);
    B("b-line", 0, 250, 100, 1);
  }

  const cards = T.tasks.map((title, i) => {
    const [l, t, w, h] = place(T, view, i, nar);
    return {
      title,
      id: T.key + "-" + (12 + i),
      who: initials(T.people[WHO[i]]),
      state: STATES[T.st[i]],
      due: day(T.plan[i][0] + T.plan[i][1] - 1),
      est: F.h(T.est[i]),
      log: F.h(T.log[i]),
      hrs: F.t(U.of, F.h(T.log[i]), F.h(T.est[i])),
      pw: Math.min((T.log[i] / T.est[i]) * 100, 100) + "%",
      lab: nar ? F.h(T.log[i]) : title,
      c: (T.st[i] === 3 ? "done" : "") + (T.plan[i][0] > 5 ? " late" : ""),
      l: pc(l),
      t: px(t),
      w: pc(w),
      h: px(h),
    };
  });
  return { boxes, labels, cards, edge, dash, cls: view + (nar ? " nar" : ""), odd: tick % 2 ? "odd" : "" };
}

/** Cost of a list of hours, one entry for each work item, at the rate of the person assigned to it. */
export const costOf = (X: Pick<Team, "rates">, hours: number[]) => sum(hours.map((h, i) => h * X.rates[WHO[i]]));
