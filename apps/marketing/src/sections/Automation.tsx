/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** Roll-up and blocking */
export function Automation({ v }: SectionProps) {
  return (
    <section className="sec tint">
      <div className="wrap" data-scene="roll">
        <div className="lead">
          <h2>{v.u.rH}</h2>
          <p style={{ color: "#0a1740" }}>{v.u.rP}</p>
        </div>
        <div className="chain">
          <div className="box">
            <div className="cap">{v.u.subs}</div>
            {v.ro.subs.map((s, i) => (
              <div key={i} className={`sub ${s.c}`}>
                <span className="tick">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2.4"
                    aria-hidden="true"
                  >
                    <path d="M2.5 7.5 6 11l5.5-7.5" />
                  </svg>
                </span>
                {s.n}
              </div>
            ))}
          </div>
          <div className={`pipe ${v.ro.p1}`}>
            <i />
          </div>
          <div className={`box ${v.ro.parentBox}`}>
            <div className="cap">{v.u.parent}</div>
            <h3 style={{ marginBlockEnd: "18px" }}>{v.ro.parent}</h3>
            <span className={`st ${v.ro.ps}`}>{v.ro.pt}</span>
          </div>
          <div className={`pipe ${v.ro.p2}`}>
            <i />
          </div>
          <div className={`box ${v.ro.nextBox}`}>
            <div className="cap">{v.ro.nextCap}</div>
            <h3 style={{ marginBlockEnd: "18px" }}>{v.ro.next}</h3>
            <span className={`st ${v.ro.ns}`}>{v.ro.nt}</span>
          </div>
        </div>
        <button className="again" type="button" onClick={v.replay.roll} style={{ marginBlockStart: "20px" }}>
          {v.u.again}
        </button>
      </div>
    </section>
  );
}
