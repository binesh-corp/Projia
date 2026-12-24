/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** Dashboards */
export function Dashboards({ v }: SectionProps) {
  return (
    <section className="sec tint" id="dashboards">
      <div className="wrap">
        <div className="lead">
          <h2>{v.u.dH}</h2>
          <p style={{ color: "#0a1740" }}>{v.u.dP}</p>
        </div>
        <div className="dash" data-scene="dash">
          <div className="tabs" role="group" aria-label={v.u.nDash} style={{ marginBlockEnd: "28px" }}>
            {v.da.tabs.map((tab, i) => (
              <button key={i} className="tab" type="button" aria-pressed={tab.on} onClick={tab.pick}>
                {tab.name}
              </button>
            ))}
          </div>
          {v.da.project && (
            <div className="cols">
              <div className="pn">
                <h3>{v.u.mix}</h3>
                <div className="tr tall">
                  {v.da.mix.map((m, i) => (
                    <i key={i} className={m.g} style={{ width: m.w }} />
                  ))}
                </div>
                <div className="key">
                  {v.da.mix.map((m, i) => (
                    <span key={i}>
                      <i style={{ opacity: m.o, background: m.bg }} />
                      {m.n} {m.v}
                    </span>
                  ))}
                </div>
              </div>
              <div className="pn">
                <h3>{v.u.mods}</h3>
                {v.da.mods.map((m, i) => (
                  <div key={i} className="hb">
                    <div>
                      <b>{m.n}</b>
                      <em>{m.v}</em>
                    </div>
                    <span className="tr">
                      <i style={{ width: m.w }} />
                    </span>
                  </div>
                ))}
              </div>
              <div className="pn">
                <h3>{v.u.acc}</h3>
                {v.da.acc.map((m, i) => (
                  <div key={i} className="hb">
                    <div>
                      <b>{m.n}</b>
                      <em>{m.v}</em>
                    </div>
                    <span className="tr">
                      <i style={{ width: m.w }} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {v.da.team && (
            <div className="cols four">
              {v.da.people.map((m, i) => (
                <div key={i} className="pn">
                  <div className="row">
                    <span className="av" style={{ width: "40px", height: "40px", fontSize: "14px" }}>
                      {m.i}
                    </span>
                    <h3>{m.n}</h3>
                  </div>
                  <div className="hb">
                    <div>
                      <b>{v.u.cols4}</b>
                      <em>{m.h}</em>
                    </div>
                    <span className="tr">
                      <i style={{ width: m.w }} />
                    </span>
                  </div>
                  <div className="hb">
                    <div>
                      <b>{v.u.deliv}</b>
                      <em>{m.d}</em>
                    </div>
                    <div>
                      <b>{v.u.open}</b>
                      <em>{m.o}</em>
                    </div>
                    <div>
                      <b>{v.u.ds1}</b>
                      <em>{m.c}</em>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {v.da.company && (
            <div>
              <div className="tabs" role="group" aria-label={v.u.nDash} style={{ marginBlockEnd: "24px" }}>
                {v.da.subs.map((tab, i) => (
                  <button key={i} className="tab" type="button" aria-pressed={tab.on} onClick={tab.pick}>
                    {tab.name}
                  </button>
                ))}
              </div>
              {v.da.tasks && (
                <div className="pn">
                  <h3>{v.u.weeks}</h3>
                  <div className="wk" role="img" aria-label={v.u.weeks}>
                    {v.da.weeks.map((w, i) => (
                      <div key={i}>
                        <i style={{ height: w.a }} />
                        <i style={{ height: w.b }} />
                      </div>
                    ))}
                  </div>
                  <div className="key">
                    <span>
                      <i style={{ background: "#aab6d0" }} />
                      {v.u.created}
                    </span>
                    <span>
                      <i />
                      {v.u.deliv}
                    </span>
                  </div>
                </div>
              )}
              {v.da.costs && (
                <div className="pn">
                  <h3>{v.u.budg}</h3>
                  {v.da.budgets.map((m, i) => (
                    <div key={i} className="hb">
                      <div>
                        <b>{m.n}</b>
                        <em>{m.v}</em>
                      </div>
                      <span className="tr">
                        <i style={{ width: m.w }} />
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {v.da.cap && (
                <div className="pn">
                  <h3>{v.u.util}</h3>
                  {v.da.util.map((m, i) => (
                    <div key={i} className="hb">
                      <div>
                        <b>{m.n}</b>
                        <em>{m.v}</em>
                      </div>
                      <span className="tr">
                        <i style={{ width: m.w }} />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
