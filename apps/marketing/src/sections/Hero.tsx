/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";
import { AiStage } from "./AiStage";

/** Hero stage */
export function Hero({ v }: SectionProps) {
  return (
    <section
      className="tint"
      data-scene="hero"
      aria-label={v.u.sample}
      style={{ paddingBlock: "4px clamp(48px, 6vw, 88px)" }}
    >
      <div className="wrap">
        <p style={{ marginBlockEnd: "16px", fontSize: "15.5px", color: "#0a1740" }}>{v.u.also}</p>
        <div className="win">
          <div className="rail" aria-hidden="true">
            <svg
              width="22"
              height="230"
              viewBox="0 0 22 230"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              <path d="M3 10 11 3l8 7v9H3zM3 54h16v14H3zM3 59h16M4 104h14M4 111h14M4 118h9M4 164v-9M11 164v-14M18 164v-6M11 196a5 5 0 1 0 0 10 5 5 0 0 0 0-10M2 222c1-7 5-9 9-9s8 2 9 9" />
            </svg>
          </div>
          <div className="main">
            <div className="bar">
              <strong>{v.project}</strong>
              <div className="tabs" role="group" aria-label={v.u.nViews}>
                {v.heroTabs.map((tab, i) => (
                  <button key={i} className="tab" type="button" aria-pressed={tab.on} onClick={tab.pick}>
                    {tab.name}
                  </button>
                ))}
              </div>
            </div>
            <div className={`stage ${v.hs.cls}`} data-stage="hero">
              <div className={`lay ${v.hs.odd}`}>
                <svg viewBox="0 0 100 470" preserveAspectRatio="none" aria-hidden="true">
                  <path d={v.hs.edge} fill="none" stroke="#9aa8c7" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  <path
                    d={v.hs.dash}
                    fill="none"
                    stroke="#6c7a9c"
                    strokeWidth="1.8"
                    strokeDasharray="6 6"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {v.hs.boxes.map((b, i) => (
                  <span
                    key={i}
                    className={`bx ${b.c}`}
                    style={{ insetInlineStart: b.l, top: b.t, width: b.w, height: b.h }}
                  />
                ))}
                {v.hs.labels.map((b, i) => (
                  <span key={i} className={`lb ${b.c}`} style={{ insetInlineStart: b.l, top: b.t, width: b.w }}>
                    {b.x}
                    <small>{b.s}</small>
                  </span>
                ))}
              </div>
              {v.prompt.show && <AiStage v={v} />}
              {v.hs.cards.map((k, i) => (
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
                  <span className="kl">{k.lab}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <p style={{ marginBlockStart: "16px", fontSize: "15px", color: "#0a1740" }}>
          {v.heroNote} {v.u.sample}
        </p>
      </div>
    </section>
  );
}
