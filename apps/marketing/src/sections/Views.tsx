/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** Five views */
export function Views({ v }: SectionProps) {
  return (
    <section className="sec" id="views">
      <div className="wrap two">
        <div>
          <h2>{v.u.vH}</h2>
          <p style={{ marginBlockStart: "18px" }}>{v.u.vP}</p>
          <div className="big" role="group" aria-label={v.u.nViews}>
            {v.viewTabs.map((tab, i) => (
              <button key={i} type="button" aria-pressed={tab.on} onClick={tab.pick}>
                {tab.name}
              </button>
            ))}
          </div>
        </div>
        <div className="win">
          <div className="main">
            <div className={`stage ${v.vs.cls}`} data-stage="views">
              <div className={`lay ${v.vs.odd}`}>
                {v.vs.boxes.map((b, i) => (
                  <span
                    key={i}
                    className={`bx ${b.c}`}
                    style={{ insetInlineStart: b.l, top: b.t, width: b.w, height: b.h }}
                  />
                ))}
                {v.vs.labels.map((b, i) => (
                  <span key={i} className={`lb ${b.c}`} style={{ insetInlineStart: b.l, top: b.t, width: b.w }}>
                    {b.x}
                  </span>
                ))}
              </div>
              {v.vs.cards.map((k, i) => (
                <div
                  key={i}
                  className={`k ${k.c}`}
                  style={{ insetInlineStart: k.l, top: k.t, width: k.w, height: k.h }}
                >
                  <div className="ki">
                    <span className="kt">{k.title}</span>
                    <span className="kb">
                      {k.hrs}
                      <span className="meter">
                        <i style={{ width: k.pw }} />
                      </span>
                    </span>
                    <span className="kx">{k.state}</span>
                    <span className="kx d">{k.due}</span>
                    <span className="kx o">{k.est}</span>
                    <span className="kx o">{k.log}</span>
                    <span className="km">
                      <span className="kid">{k.id}</span>
                      <span className="av">{k.who}</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
