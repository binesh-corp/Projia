/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** People and capacity */
export function People({ v }: SectionProps) {
  return (
    <section className="sec" id="people">
      <div className="wrap" data-scene="hr">
        <div className="lead">
          <h2>{v.u.hH}</h2>
          <p>{v.u.hP}</p>
        </div>
        <div className="hr2">
          <div className="pn">
            <label className="hslide">
              <span>{v.hr.label}</span>
              <input type="range" min="0" max="80" step="5" value={v.hr.val} onChange={v.hr.drag} />
            </label>
            {v.hr.groups.map((g, i) => (
              <div key={i} className="grp">
                <div className="gh">
                  <h3>{g.n}</h3>
                  <span className="gm">{g.m}</span>
                  <b className={g.c}>{g.s}</b>
                </div>
                <div className="lbar">
                  <i className={g.c} style={{ width: g.w }} />
                  <i className="ov" style={{ insetInlineStart: v.hr.cap, width: g.o }} />
                  <span className="lim" style={{ insetInlineStart: v.hr.cap }} />
                </div>
                <div className="gf">
                  <span>{g.p}</span>
                  <span>
                    {v.u.hCap}: {g.k}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div className="rep">
            <div className="gh">
              <h3>{v.u.hRep}</h3>
            </div>
            <div className="tabs" role="group" aria-label={v.u.hRep}>
              {v.hr.tabs.map((tab, i) => (
                <button key={i} className="tab" type="button" aria-pressed={tab.on} onClick={tab.pick}>
                  {tab.name}
                </button>
              ))}
            </div>
            {v.hr.rows.map((m, i) => (
              <div key={i} className="hb">
                <div>
                  <b>{m.n}</b>
                  <em>{m.v}</em>
                </div>
                <span className="tr">
                  <i style={{ width: m.w }} />
                </span>
                <div>
                  <em>{m.t}</em>
                </div>
              </div>
            ))}
          </div>
        </div>
        <p style={{ marginBlockStart: "18px", fontSize: "15px" }}>{v.u.hNote}</p>
        <button className="again" type="button" onClick={v.replay.hr}>
          {v.u.again}
        </button>
        <ul className="rules five">
          <li>
            <b>{v.u.h1t}</b>
            {v.u.h1d}
          </li>
          <li>
            <b>{v.u.h2t}</b>
            {v.u.h2d}
          </li>
          <li>
            <b>{v.u.h3t}</b>
            {v.u.h3d}
          </li>
          <li>
            <b>{v.u.h4t}</b>
            {v.u.h4d}
          </li>
          <li>
            <b>{v.u.h5t}</b>
            {v.u.h5d}
          </li>
        </ul>
      </div>
    </section>
  );
}
