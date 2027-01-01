import { Component, type ChangeEvent, type MouseEvent } from "react";
import { ALLOC, BASE, TEAMS, WHO, team, type TeamKey } from "./data/teams";
import { WALL } from "./data/wall";
import { flatten, isRtl, type Lang, type Locale } from "./i18n";
import { chatScene } from "./lib/chat";
import { tools } from "./lib/format";
import { langUrl } from "./lib/links";
import { LANG, hrScene, personDate, type Person, type Tab } from "./lib/people";
import { HERO, VIEWS, costOf, progress, stage, type WorkView } from "./lib/stage";
import { initials, sum } from "./lib/util";
import { AiRoles } from "./sections/AiRoles";
import { Automation } from "./sections/Automation";
import { Chat } from "./sections/Chat";
import { Contact } from "./sections/Contact";
import { Cost } from "./sections/Cost";
import { Dashboards } from "./sections/Dashboards";
import { Everything } from "./sections/Everything";
import { Faq } from "./sections/Faq";
import { Fields } from "./sections/Fields";
import { Footer } from "./sections/Footer";
import { Header } from "./sections/Header";
import { Hero } from "./sections/Hero";
import { LateWork } from "./sections/LateWork";
import { People } from "./sections/People";
import { Personal } from "./sections/Personal";
import { Structure } from "./sections/Structure";
import { TeamStrip } from "./sections/TeamStrip";
import { Trial } from "./sections/Trial";
import { Views } from "./sections/Views";

interface SceneConfig {
  /** Number of steps. */
  n: number;
  /** Time for each step. */
  ms: number;
  loop?: boolean;
}
export type SceneKey = "hero" | "attr" | "map" | "roll" | "cost" | "flow" | "chat" | "hr";

/** Only the hero loops. */
export const SCENES: Record<SceneKey, SceneConfig> = {
  hero: { n: 5, ms: 3800, loop: true },
  attr: { n: 11, ms: 480 },
  map: { n: 7, ms: 850 },
  roll: { n: 7, ms: 900 },
  cost: { n: 25, ms: 130 },
  flow: { n: 9, ms: 850 },
  chat: { n: 5, ms: 1300 },
  hr: { n: 13, ms: 320 },
};
const SCENE_KEYS = Object.keys(SCENES) as SceneKey[];
const isScene = (k: string | undefined): k is SceneKey => SCENE_KEYS.some((x) => x === k);

/** Letter of each team in WALL. */
const LETTER: Record<TeamKey, string> = {
  software: "s",
  marketing: "m",
  construction: "c",
  engineering: "e",
  consulting: "k",
};

export interface LandingProps {
  startLanguage: Lang;
  startTeam?: TeamKey;
  /** Text of `startLanguage`. The page carries one language; another one is another address. */
  locale: Locale;
}

type Steps = Record<SceneKey, number>;
type Flags = Partial<Record<SceneKey, boolean>>;
/** State that a row of tabs sets by position. */
type TabKey = "dash" | "sub" | "cat" | "rep";

export interface LandingState {
  team: TeamKey;
  /** Current step of each scene. */
  s: Steps;
  view: WorkView;
  dash: number;
  sub: number;
  ai: number;
  cat: number;
  conv: number;
  /** Hours set by hand on the cost slider. */
  hours: number | null;
  /** New work set by hand on the capacity slider. */
  extra: number | null;
  rep: number;
  paused: boolean;
  running: boolean;
  inView: boolean;
  narHero: boolean;
  narViews: boolean;
  /** Counts view changes, so the background layer fades in again. */
  vt: number;
  ppl: Person[];
}

export type Vals = ReturnType<Landing["renderVals"]>;
/** What the header and the footer need. Every page of the site has them. */
export type Chrome = Pick<Vals, "u" | "setLang" | "home"> & { lang: Lang };
export interface SectionProps {
  v: Vals;
}

export class Landing extends Component<LandingProps, LandingState> {
  private root: HTMLDivElement | null = null;
  private readonly rootRef = (el: HTMLDivElement | null) => {
    this.root = el;
  };
  private readonly timers: Partial<Record<SceneKey, ReturnType<typeof setInterval>>> = {};
  private readonly started: Flags = {};
  private readonly seen: Flags = {};
  private readonly played: Flags = {};
  private readonly visible: Flags = {};
  private paused = false;
  private mq?: MediaQueryList;
  private ro?: ResizeObserver;
  private io?: IntersectionObserver;

  constructor(props: LandingProps) {
    super(props);
    const lang = props.startLanguage;
    const s = Object.fromEntries(SCENE_KEYS.map((k) => [k, k === "hero" ? 0 : SCENES[k].n - 1])) as Steps;
    this.state = {
      conv: 1,
      team: props.startTeam ?? "software",
      s,
      view: "list",
      dash: 0,
      sub: 0,
      ai: 0,
      cat: 0,
      hours: null,
      extra: null,
      rep: 0,
      paused: false,
      running: false,
      inView: true,
      narHero: false,
      narViews: false,
      vt: 0,
      ppl: [
        /* The first person reads the page's language; the other two already show Persian and Arabic. */
        { lang: isRtl(lang) ? "en" : lang, cal: "gregory", tz: "America/New_York" },
        { lang: "fa", cal: "persian", tz: "Asia/Tehran" },
        { lang: "ar", cal: "islamic-umalqura", tz: "Asia/Riyadh" },
      ],
    };
  }

  override componentDidMount() {
    this.mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.mq.addEventListener("change", this.onMq);
    if (this.mq.matches) this.setPaused(true);
    const root = this.root;
    if (!root) return;
    if (window.ResizeObserver) {
      this.ro = new ResizeObserver((entries) =>
        entries.forEach((e) => {
          const narrow = e.contentRect.width < 620;
          const key = (e.target as HTMLElement).dataset.stage === "hero" ? "narHero" : "narViews";
          /* Compared inside the update: two widths can arrive before the page draws once. */
          this.setState((st) => (st[key] === narrow ? null : ({ [key]: narrow } as Pick<LandingState, typeof key>)));
        })
      );
      root.querySelectorAll("[data-stage]").forEach((n) => this.ro?.observe(n));
    }
    if (window.IntersectionObserver) {
      this.io = new IntersectionObserver((entries) => entries.forEach((e) => this.onSee(e)), {
        threshold: [0, 0.1, 0.2, 0.4, 0.6],
      });
      root.querySelectorAll("[data-scene]").forEach((n) => this.io?.observe(n));
    }
  }

  override componentWillUnmount() {
    Object.values(this.timers).forEach(clearInterval);
    this.ro?.disconnect();
    this.io?.disconnect();
    this.mq?.removeEventListener("change", this.onMq);
  }

  private readonly onMq = () => (this.mq?.matches ? this.calm() : this.resume());

  /* A scene goes to its first step as it enters, plays once it is well in view, and stops when it leaves. */
  private onSee(e: IntersectionObserverEntry) {
    const k = (e.target as HTMLElement).dataset.scene;
    if (!isScene(k)) return;
    this.visible[k] = e.isIntersecting;
    if (!e.isIntersecting) {
      if (this.paused && k !== "hero") this.step(k, SCENES[k].n - 1);
      return this.halt(k);
    }
    this.sync();
    if (this.paused) return;
    if (!this.seen[k] && k !== "hero") {
      this.seen[k] = true;
      this.step(k, 0);
    }
    const vh = e.rootBounds ? e.rootBounds.height : 800;
    if (e.intersectionRatio >= (k === "hero" ? 0.1 : 0.4) || e.intersectionRect.height > vh * 0.5) {
      this.started[k] = true;
      this.play(k);
    }
  }

  private step(k: SceneKey, v: number | ((x: number) => number)) {
    this.setState((st) => ({ s: { ...st.s, [k]: typeof v === "function" ? v(st.s[k]) : v } }));
  }

  private halt(k: SceneKey) {
    clearInterval(this.timers[k]);
    delete this.timers[k];
    this.sync();
  }

  /* The motion button follows what is really moving in view, not only the last click on it. */
  private sync() {
    const running = Object.keys(this.timers).length > 0;
    const inView = SCENE_KEYS.some((k) => this.visible[k]);
    /* Compared inside the update: a scene that starts again stops and plays before the page draws once. */
    this.setState((st) => (st.running === running && st.inView === inView ? null : { running, inView }));
  }

  /* now: take the first step at once, so a click on Play is answered straight away. */
  private play(k: SceneKey, now?: boolean) {
    if (this.timers[k] || this.played[k] || this.paused) return;
    const c = SCENES[k];
    const tick = () => {
      if (!c.loop && this.state.s[k] >= c.n - 1) {
        this.played[k] = true;
        return this.halt(k);
      }
      this.step(k, (x) => (c.loop ? (x + 1) % c.n : Math.min(x + 1, c.n - 1)));
    };
    this.timers[k] = setInterval(tick, c.ms);
    this.sync();
    if (now) tick();
  }

  private setPaused(v: boolean) {
    this.paused = v;
    this.setState({ paused: v });
  }

  /* Pause: scenes in view stay exactly where they are. The others wait in their finished state. */
  pause() {
    this.setPaused(true);
    SCENE_KEYS.forEach((k) => {
      this.halt(k);
      if (k !== "hero" && !this.visible[k]) {
        this.step(k, SCENES[k].n - 1);
        if (!this.played[k]) this.seen[k] = false;
      }
    });
  }

  /* Play: unfinished scenes in view go on from there. If all of them are finished, they start again. */
  resume() {
    this.setPaused(false);
    const seen = SCENE_KEYS.filter((k) => this.visible[k]);
    const open = seen.filter(
      (k) => k !== "hero" && this.started[k] && !this.played[k] && this.state.s[k] < SCENES[k].n - 1
    );
    seen.forEach((k) => {
      if (k === "hero") {
        this.played.hero = false;
        this.play("hero", true);
      } else if (open.includes(k)) this.play(k, true);
      else if (!open.length) this.again(k);
    });
  }

  again(k: SceneKey) {
    if (this.paused) this.setPaused(false);
    this.halt(k);
    this.played[k] = false;
    this.seen[k] = this.started[k] = true;
    this.step(k, 0);
    this.play(k);
  }

  /* Reduce Motion: show every scene finished and start nothing. */
  calm() {
    this.pause();
    this.setState((st) => {
      const s = { ...st.s };
      SCENE_KEYS.forEach((k) => {
        if (k !== "hero") s[k] = SCENES[k].n - 1;
      });
      return { s };
    });
  }

  pickHero(i: number) {
    this.halt("hero");
    this.played.hero = true;
    this.step("hero", i);
  }

  /** A slider moved by hand ends the automatic run of its scene. */
  private takeOver(k: SceneKey) {
    this.halt(k);
    this.played[k] = true;
  }

  private pickTeam(k: TeamKey, e: MouseEvent<HTMLButtonElement>) {
    const b = e.currentTarget;
    b.parentElement?.scrollTo({ left: b.offsetLeft - 60, behavior: this.state.paused ? "auto" : "smooth" });
    this.setState({ team: k, hours: null, extra: null });
  }

  private setPerson(i: number, patch: Partial<Person>) {
    this.setState((q) => ({ ppl: q.ppl.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));
  }

  renderVals() {
    const st = this.state;
    const { locale, startLanguage: lang } = this.props;
    const F = tools(lang, locale.ui);
    const U = F.u;
    const T = team(st.team, locale);
    const s = st.s;
    const hv = HERO[s.hero];
    const { day, money } = F;
    const STATES = U.st;
    const playing = !st.paused && (st.running || !st.inView);
    const tab = (names: string[], cur: number, key: TabKey): Tab[] =>
      names.map((name, i) => ({
        name,
        on: i === cur,
        pick: () => this.setState({ [key]: i } as Pick<LandingState, TabKey>),
      }));
    const rate = (i: number) => T.rates[WHO[i]];
    const fields = [
      STATES[0],
      U.urgent,
      T.people[3],
      day(T.plan[5][0]),
      day(T.plan[5][0] + T.plan[5][1] - 1),
      T.label,
      T.mods[T.mod[5]],
      F.h(T.est[5]),
      money(T.est[5] * rate(5), T.cur),
      T.tasks[4],
    ];
    const b = T.mods[1];
    const ms = s.map;
    const mapText = ["", "", "!", "!" + b.slice(0, 2), "!" + b.slice(0, 4), b, b][ms];
    const r = s.roll;
    const max = Math.ceil(T.est[1] * 1.5);
    const h = st.hours ?? Math.round(((T.log[1] * s.cost) / (SCENES.cost.n - 1)) * 2) / 2;
    const diff = h - T.est[1];
    const againstPlan = () => {
      if (diff > 0) return F.t(U.over, F.h(diff));
      return diff < 0 ? F.t(U.left, F.h(-diff)) : U.exact;
    };
    const parentStep = () => {
      if (r >= 4) return { ps: "d", pt: STATES[3] };
      return r >= 1 ? { ps: "p", pt: STATES[1] } : { ps: "", pt: STATES[0] };
    };
    const util = T.people.map((n, p) => {
      const lg = sum(T.log.filter((_, i) => WHO[i] === p));
      const c = (80 * ALLOC[p]) / 100;
      return {
        n,
        v: lg ? F.t(U.of, F.h(lg), F.h(c)) + F.sep + F.pct(Math.round((lg / c) * 100)) : F.t(U.free, F.h(c)),
        w: Math.min((lg / c) * 100, 100) + "%",
        lg,
      };
    });
    const maxLg = Math.max(...util.map((u) => u.lg));
    const wall = WALL.map((w, i) => ({ n: locale.wall[i], cat: w[0], c: w[1].includes(LETTER[st.team]) ? "hot" : "" }))
      .filter((w) => !st.cat || w.cat === st.cat)
      .toSorted((x, y) => (y.c ? 1 : 0) - (x.c ? 1 : 0));
    const mix = [3, 2, 1, 0].map((c, i) => {
      const v = T.st.filter((x) => x === c).length;
      return {
        n: STATES[c],
        v: F.n(v),
        w: (v / 6) * 100 + "%",
        g: ["", "g1", "g2", "g3"][i],
        o: [1, 0.62, 0.36, 1][i],
        bg: i === 3 ? "#aab6d0" : "var(--t)",
      };
    });
    const weeks = [
      [14, 6],
      [16, 9],
      [15, 12],
      [18, 13],
      [13, 15],
      [12, 17],
      [14, 18],
      [11, 19],
    ].map(([x, y]) => ({ a: x * 5 + "%", b: y * 5 + "%" }));
    const accuracy = (d: number) => {
      if (d > 0) return F.t(U.aOver, F.h(d));
      return d < 0 ? F.t(U.aUnder, F.h(-d)) : U.aOn;
    };
    const spent = costOf(T, T.log);
    const bud = costOf(T, T.est);
    return {
      rootRef: this.rootRef,
      team: st.team,
      still: st.paused ? "paused" : "",
      project: T.project,
      teamPhrase: F.t(U.eP, T.phrase),
      u: flatten(U),
      lang,
      dir: F.rtl ? "rtl" : "ltr",
      /** Empty on this page: its menu points at its own sections. */
      home: "",
      setLang: (e: ChangeEvent<HTMLSelectElement>) =>
        window.location.assign(langUrl(e.target.value as Lang, this.state.team)),
      teams: TEAMS.map((k) => ({
        name: locale.teams[k][0],
        on: k === st.team,
        pick: (e: MouseEvent<HTMLButtonElement>) => this.pickTeam(k, e),
      })),
      toggleMotion: () => (playing ? this.pause() : this.resume()),
      motionLabel: playing ? U.pause : U.play,
      motionIcon: playing ? "M3 2h4v12H3zM9 2h4v12H9z" : "M4 2v12l10-6z",
      heroTabs: HERO.map((n, i) => ({ name: U[n], on: hv === n, pick: () => this.pickHero(i) })),
      hs: stage(T, hv, st.narHero, s.hero, F),
      heroNote: { ai: U.nAiHero, board: U.nBoard, timeline: U.nTime, mindmap: U.nMap, dashboard: U.nDashb }[hv],
      prompt: {
        show: hv === "ai",
        ask: F.t(U.quote, T.ask),
        tasks: T.ai.map((n, i) => ({ n, h: F.h([6, 8, 3][i]) })),
      },
      viewTabs: VIEWS.map((k) => ({
        name: U[k],
        on: st.view === k,
        pick: () => this.setState({ view: k, vt: st.vt + 1 }),
      })),
      vs: stage(T, st.view, st.narViews, st.vt, F),
      replay: {
        attr: () => this.again("attr"),
        map: () => this.again("map"),
        roll: () => this.again("roll"),
        flow: () => this.again("flow"),
        chat: () => this.again("chat"),
        hr: () => {
          this.setState({ extra: null });
          this.again("hr");
        },
      },
      at: {
        id: T.key + "-17",
        title: T.tasks[5],
        desc: T.desc,
        fields: fields.map((v, i) => ({ n: U.f[i], v: s.attr > i ? v : U.empty, c: s.attr > i ? "" : "no" })),
      },
      tr: { epic: T.tree[0], story: T.tree[1], feature: T.tree[2], task: T.tasks[3], sub: T.subs[0] },
      mp: {
        root: T.project,
        a: T.mods[0],
        ap: progress(T, 0) + "%",
        b,
        c: T.mods[2],
        idea: T.idea,
        text: mapText,
        typing: ms < 5,
        bound: ms >= 5,
        bp: ms >= 6 ? progress(T, 1) + "%" : "0%",
        open: ms >= 2 && ms < 5,
        act: ms < 5 ? "act" : "",
      },
      ro: {
        subs: T.subs.map((n, i) => ({ n, c: r > i ? "ok" : "" })),
        p1: r >= 1 ? "on" : "",
        parent: T.tasks[4],
        parentBox: r >= 1 && r < 5 ? "on" : "",
        ...parentStep(),
        p2: r >= 5 ? "on" : "",
        next: T.tasks[5],
        nextCap: r >= 5 ? U.nextU : U.nextB,
        nextBox: r >= 5 ? "on" : "lock",
        ns: r >= 5 ? "p" : "",
        nt: r >= 5 ? U.ready : U.locked,
      },
      co: {
        h: F.h(h),
        rate: money(rate(1), T.cur),
        cost: money(h * rate(1), T.cur),
        fill: Math.min((h / max) * 100, 100) + "%",
        mark: (T.est[1] / max) * 100 + "%",
        plan: F.t(U.plan, F.h(T.est[1])),
        max,
        val: h,
        label: F.iso(T.tasks[1]) + F.sep + F.iso(T.people[1]) + F.col + againstPlan(),
        drag: (e: ChangeEvent<HTMLInputElement>) => {
          this.takeOver("cost");
          this.setState({ hours: parseFloat(e.target.value) });
        },
      },
      da: {
        tabs: tab(U.dt, st.dash, "dash"),
        subs: tab(U.ds, st.sub, "sub"),
        project: st.dash === 0,
        team: st.dash === 1,
        company: st.dash === 2,
        tasks: st.sub === 0,
        costs: st.sub === 1,
        cap: st.sub === 2,
        mix,
        weeks,
        mods: T.mods.map((n, m) => ({ n, v: F.pct(progress(T, m)), w: progress(T, m) + "%" })),
        acc: [0, 1].map((i) => ({
          n: T.tasks[i],
          v: F.t(U.of, F.h(T.log[i]), F.h(T.est[i])) + F.sep + accuracy(T.log[i] - T.est[i]),
          w: Math.min((T.log[i] / T.est[i]) * 100, 100) + "%",
        })),
        people: T.people.map((n, p) => {
          const mine = WHO.map((x, i) => (x === p ? i : -1)).filter((i) => i >= 0);
          const d = mine.filter((i) => T.st[i] === 3).length;
          return {
            n,
            i: initials(n),
            h: F.h(util[p].lg),
            w: (util[p].lg / maxLg) * 100 + "%",
            d: F.n(d),
            o: F.n(mine.length - d),
            c: money(util[p].lg * T.rates[p], T.cur),
          };
        }),
        budgets: TEAMS.map((k) => {
          const X = BASE[k];
          const a = costOf(X, X.log);
          const c = costOf(X, X.est);
          return {
            n: team(k, locale).project,
            v: F.t(U.of, money(a, X.cur), money(c, X.cur)) + F.sep + F.pct(Math.round((a / c) * 100)),
            w: (a / c) * 100 + "%",
          };
        }),
        util,
      },
      hr: hrScene(st.team, T, U, st.extra ?? s.hr * 5, F, tab(U.hTabs, st.rep, "rep"), st.rep, (e) => {
        this.takeOver("hr");
        this.setState({ extra: parseFloat(e.target.value) });
      }),
      chat: chatScene(T, U, st.conv, s.chat, F, (i) => {
        this.setState({ conv: i });
        this.again("chat");
      }),
      fl: {
        intro: F.t(U.lP, T.tasks[3]),
        rem: F.t(U.rem, T.people[0]),
        alert: F.t(U.alert, T.people[0], T.people[2]),
        x: (s.flow / 8) * 100 + "%",
        n1: s.flow >= 2 ? "" : "off",
        n2: s.flow >= 7 ? "" : "off",
      },
      persons: st.ppl.map((p, i) => ({
        ...p,
        i: initials(T.people[i]),
        dir: isRtl(p.lang) ? "rtl" : "ltr",
        title: T.tasks[3],
        state: LANG[p.lang][3],
        wd: LANG[p.lang][1],
        wu: LANG[p.lang][2],
        due: personDate(p, new Date("2027-01-20T12:00:00Z"), {
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }),
        upd: personDate(p, new Date("2027-01-14T21:40:00Z"), {
          day: "numeric",
          month: "long",
          hour: "numeric",
          minute: "2-digit",
          timeZone: p.tz,
        }),
        setL: (e: ChangeEvent<HTMLSelectElement>) => this.setPerson(i, { lang: e.target.value as Lang }),
        setC: (e: ChangeEvent<HTMLSelectElement>) => this.setPerson(i, { cal: e.target.value as Person["cal"] }),
        setT: (e: ChangeEvent<HTMLSelectElement>) => this.setPerson(i, { tz: e.target.value }),
      })),
      /* Only the task assistant is built; the other roles say so. */
      aiTabs: U.roles.map((name, i) => ({
        name,
        on: st.ai === i,
        pick: () => this.setState({ ai: i }),
        soon: i ? U.soon : "",
      })),
      ai: {
        a: st.ai === 0,
        b: st.ai === 1,
        c: st.ai === 2,
        d: st.ai === 3,
        ask: F.t(U.quote, T.ask),
        how: F.t(U.a2q, T.project),
        t0: T.ai[0],
        e0: F.h(6),
        t1: T.ai[1],
        e1: F.h(8),
        t2: T.ai[2],
        e2: F.h(3),
        done: F.t(U.items, F.n(2), F.n(6)),
        hours: F.t(U.of, F.h(sum(T.log)), F.h(sum(T.est))),
        cost: F.t(U.of, money(spent, T.cur), money(bud, T.cur)),
        over: F.t(U.blocks, T.tasks[4], T.tasks[5]),
        rev: F.t(U.rev, T.tasks[4]),
        s0: T.subs[0],
        s1: T.subs[1],
        s2: T.subs[2],
        job: F.t(U.ass, T.ai[1]),
      },
      cats: tab(U.cats, st.cat, "cat"),
      wall,
    };
  }

  override render() {
    const v = this.renderVals();
    return (
      <div className={`pj ${v.team} ${v.still}`} ref={v.rootRef} id="top" lang={v.lang} dir={v.dir}>
        <Header v={v} />
        <TeamStrip v={v} />
        <Hero v={v} />
        <AiRoles v={v} />
        <Views v={v} />
        <Fields v={v} />
        <Structure v={v} />
        <Automation v={v} />
        <Cost v={v} />
        <Dashboards v={v} />
        <People v={v} />
        <LateWork v={v} />
        <Chat v={v} />
        <Personal v={v} />
        <Everything v={v} />
        <Trial v={v} />
        <Faq v={v} />
        <Contact v={v} />
        <Footer v={v} />
      </div>
    );
  }
}
