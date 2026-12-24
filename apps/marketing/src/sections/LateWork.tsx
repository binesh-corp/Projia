import type { SectionProps } from "../Landing";

/** Late work */
export function LateWork({ v }: SectionProps) {
  return (
    <section className="sec tint">
      <div className="wrap" data-scene="flow">
        <div className="lead">
          <h2>{v.u.lH}</h2>
          <p>{v.fl.intro}</p>
        </div>
        <div className="axis">
          <span className="ln0" />
          <span className="ln1" style={{ width: v.fl.x }} />
          <span className="dot" style={{ insetInlineStart: v.fl.x }} />
          <span className="hr" style={{ insetInlineStart: "0", transform: "none" }}>
            {v.u.cols2}
          </span>
          <span className="hr" style={{ insetInlineStart: "25%" }}>
            {v.u.h24}
          </span>
          <span className="hr x" style={{ insetInlineStart: "50%" }}>
            {v.u.h48}
          </span>
          <span className="hr" style={{ insetInlineStart: "75%" }}>
            {v.u.h72}
          </span>
          <div className={`note a ${v.fl.n1}`}>
            {v.fl.rem}
            <small>{v.u.remS}</small>
          </div>
          <div className={`note b ${v.fl.n2}`}>
            {v.fl.alert}
            <small>{v.u.alertS}</small>
          </div>
        </div>
        <button className="again" type="button" onClick={v.replay.flow}>
          {v.u.again}
        </button>
        <ul className="rules">
          <li>
            <b>{v.u.l1}</b>
            {v.u.l1t}
          </li>
          <li>
            <b>{v.u.l2}</b>
            {v.u.l2t}
          </li>
          <li>
            <b>{v.u.l3}</b>
            {v.u.l3t}
          </li>
          <li>
            <b>{v.u.l4}</b>
            {v.u.l4t}
          </li>
        </ul>
      </div>
    </section>
  );
}
