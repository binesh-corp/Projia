/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** Everything */
export function Everything({ v }: SectionProps) {
  return (
    <section className="sec" id="everything">
      <div className="wrap">
        <h2>{v.u.eH}</h2>
        <p style={{ marginBlock: "18px 22px" }}>{v.teamPhrase}</p>
        <div className="tabs" role="group" aria-label={v.u.nAll} style={{ flexWrap: "wrap" }}>
          {v.cats.map((tab, i) => (
            <button key={i} className="tab" type="button" aria-pressed={tab.on} onClick={tab.pick}>
              {tab.name}
            </button>
          ))}
        </div>
        <ul className="wall">
          {v.wall.map((w, i) => (
            <li key={i} className={w.c}>
              {w.n}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
