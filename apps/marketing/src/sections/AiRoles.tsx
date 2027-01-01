/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** AI roles */
export function AiRoles({ v }: SectionProps) {
  return (
    <section className="sec night" id="ai">
      <div className="wrap two">
        <div>
          <h2 style={{ marginBlockEnd: "18px" }}>{v.u.aH}</h2>
          <p>{v.u.aP}</p>
          <ul className="can">
            <li>{v.u.aCan0}</li>
            <li>{v.u.aCan1}</li>
            <li>{v.u.aCan2}</li>
            <li>{v.u.aCan3}</li>
          </ul>
          <div className="big" role="group" aria-label={v.u.nAi}>
            {v.aiTabs.map((tab, i) => (
              <button key={i} type="button" aria-pressed={tab.on} onClick={tab.pick}>
                {tab.name}
                {tab.soon && <small className="soon">{tab.soon}</small>}
              </button>
            ))}
          </div>
        </div>
        <div className="aibox">
          {v.ai.a && (
            <div>
              <h3>{v.u.a1}</h3>
              <div className="say" style={{ marginBlock: "18px 8px" }}>
                {v.ai.ask}
              </div>
              <div className="ln2">
                {v.ai.t0}
                <em>{v.ai.e0}</em>
              </div>
              <div className="ln2">
                {v.ai.t1}
                <em>{v.ai.e1}</em>
              </div>
              <div className="ln2">
                {v.ai.t2}
                <em>{v.ai.e2}</em>
              </div>
              <div className="ln2">
                {v.u.a1q}
                <em>{v.u.you}</em>
              </div>
            </div>
          )}
          {v.ai.b && (
            <div>
              <h3>
                {v.u.a2}
                <small className="soon">{v.aiTabs[1].soon}</small>
              </h3>
              <div className="say" style={{ marginBlock: "18px 8px" }}>
                {v.ai.how}
              </div>
              <div className="ln2">
                {v.u.fin}
                <em>{v.ai.done}</em>
              </div>
              <div className="ln2">
                {v.u.hours}
                <em>{v.ai.hours}</em>
              </div>
              <div className="ln2">
                {v.u.ds1}
                <em>{v.ai.cost}</em>
              </div>
              <div className="ln2">
                {v.u.att}
                <em>{v.ai.over}</em>
              </div>
            </div>
          )}
          {v.ai.c && (
            <div>
              <h3>
                {v.u.a3}
                <small className="soon">{v.aiTabs[2].soon}</small>
              </h3>
              <div className="say" style={{ marginBlock: "18px 8px" }}>
                {v.ai.rev}
              </div>
              <div className="ln2">
                {v.ai.s0}
                <em>{v.u.met}</em>
              </div>
              <div className="ln2">
                {v.ai.s1}
                <em>{v.u.met}</em>
              </div>
              <div className="ln2">
                {v.ai.s2}
                <em>{v.u.noev}</em>
              </div>
              <div className="ln2">
                {v.u.a3q}
                <em>{v.u.you}</em>
              </div>
            </div>
          )}
          {v.ai.d && (
            <div>
              <h3>
                {v.u.a4}
                <small className="soon">{v.aiTabs[3].soon}</small>
              </h3>
              <div className="say" style={{ marginBlock: "18px 8px" }}>
                {v.ai.job}
              </div>
              <div className="ln2">
                {v.u.a4a0}
                <em>{v.u.a4b0}</em>
              </div>
              <div className="ln2">
                {v.u.a4a1}
                <em>{v.u.a4b1}</em>
              </div>
              <div className="ln2">
                {v.u.a4a2}
                <em>{v.u.a4b2}</em>
              </div>
              <div className="ln2">
                {v.u.a4a3}
                <em>{v.u.you}</em>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
