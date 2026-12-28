import type { Team } from "../data/teams";
import type { Ui } from "../i18n";
import type { Tools } from "./format";
import { initials } from "./util";

/** CHAT: workspace group, project group, private chat. {p} is a person, {t} and {u} are work items. */
export function chatScene(T: Team, U: Ui, conv: number, step: number, F: Tools, pick: (i: number) => void) {
  const set = [
    { name: U.chAll, un: 3, lines: U.cw, who: [2, 3, 2], p: 3, t: 5, all: [0, 1, 2, 3] },
    { name: T.project, un: 1, lines: U.cp, who: [2, 0, 1], p: 2, t: 2, all: [0, 1, 2, 3] },
    { name: T.people[1], un: 2, lines: U.cd, who: [1, 0, 1], p: 2, t: 1, all: [0, 1] },
  ];
  const c = set[conv];
  const ini = (i: number) => initials(T.people[i]);
  const joined = conv === 2 && step >= 4;
  const word = (w: string) => {
    if (w === "{p}") return { x: "@" + T.people[c.p], c: "men" };
    if (w === "{t}") return { x: T.tasks[c.t], c: "ref" };
    if (w === "{u}") return { x: T.tasks[5], c: "ref" };
    return { x: w, c: "" };
  };
  return {
    groups: set.map((g, i) => ({
      n: U.chG[i],
      name: g.name,
      un: F.n(g.un),
      uc: i === conv ? "no" : "",
      on: i === conv,
      pick: () => pick(i),
    })),
    title: c.name,
    members: (joined ? [0, 1, 2] : c.all).map(ini),
    msgs: c.lines.map((l, i) => ({
      i: ini(c.who[i]),
      who: T.people[c.who[i]],
      c: step > i ? "" : "off",
      parts: l
        .split(/(\{[ptu]\})/)
        .filter(Boolean)
        .map(word),
    })),
    join: conv === 2 ? U.chJoin.replace("{p}", F.iso(T.people[2])) : "",
    jc: joined ? "" : "off",
  };
}
