import type { SectionProps } from "../Landing";

/** Structure and mindmap */
export function Structure({ v }: SectionProps) {
  return (
    <section className="sec">
      <div className="wrap two" data-scene="map">
        <div style={{ display: "grid", gap: "28px" }}>
          <h2>{v.u.mH}</h2>
          <p>{v.u.mP}</p>
          <ul className="tree">
            <li>
              <span className="lv">{v.u.lv0}</span>
              {v.tr.epic}
            </li>
            <li>
              <span className="lv">{v.u.lv1}</span>
              {v.tr.story}
            </li>
            <li>
              <span className="lv">{v.u.lv2}</span>
              {v.tr.feature}
            </li>
            <li>
              <span className="lv">{v.u.lv3}</span>
              {v.tr.task}
            </li>
            <li>
              <span className="lv">{v.u.lv4}</span>
              {v.tr.sub}
            </li>
          </ul>
          <div>
            <button className="again" type="button" onClick={v.replay.map}>
              {v.u.mAgain}
            </button>
          </div>
        </div>
        <div className="map">
          <svg viewBox="0 0 100 430" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M22 90 V340 H46 M22 90 H46 M22 215 H46"
              fill="none"
              stroke="#8493b6"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d="M72 128 V182"
              fill="none"
              stroke="#6c7a9c"
              strokeWidth="2"
              strokeDasharray="6 6"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="nd root" style={{ insetInlineStart: "5%", top: "28px", width: "34%" }}>
            {v.mp.root}
          </div>
          <div className="nd" style={{ insetInlineStart: "46%", top: "52px", width: "49%" }}>
            {v.mp.a}
            <span className="meter">
              <i style={{ width: v.mp.ap }} />
            </span>
          </div>
          <span
            style={{
              position: "absolute",
              insetInlineStart: "74%",
              top: "143px",
              fontSize: "14px",
              color: "#46557a",
              background: "#f5f7fc",
            }}
          >
            {v.u.feeds}
          </span>
          <div
            className={`nd ${v.mp.act}`}
            style={{ insetInlineStart: "46%", top: "182px", width: "49%", minHeight: "66px" }}
          >
            {v.mp.text}
            {v.mp.typing && <span className="caret" />}
            {v.mp.bound && (
              <span className="meter">
                <i style={{ width: v.mp.bp }} />
              </span>
            )}
          </div>
          {v.mp.open && (
            <div className="pick" style={{ insetInlineStart: "46%", top: "256px", width: "49%" }}>
              <span className="hit">{v.mp.b}</span>
              <span>{v.mp.c}</span>
            </div>
          )}
          <div className="nd idea" style={{ insetInlineStart: "46%", top: "316px", width: "49%" }}>
            {v.mp.idea}
          </div>
        </div>
      </div>
    </section>
  );
}
