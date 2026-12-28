import type { SectionProps } from "../Landing";

/** Time and cost */
export function Cost({ v }: SectionProps) {
  return (
    <section className="sec" id="cost">
      <div className="wrap" data-scene="cost">
        <div className="lead">
          <h2>{v.u.cH}</h2>
          <p>{v.u.cP}</p>
        </div>
        <div className="eq" aria-live="off">
          {v.co.h} <span className="op">×</span> {v.co.rate} <span className="op">=</span> <b>{v.co.cost}</b>
        </div>
        <div className="gauge">
          <i style={{ width: v.co.fill }} />
          <span className="mk" style={{ insetInlineStart: v.co.mark }}>
            {v.co.plan}
          </span>
        </div>
        <label style={{ display: "grid", gap: "4px", fontSize: "16px" }}>
          <span>{v.co.label}</span>
          <input type="range" min="0" max={v.co.max} step="0.5" value={v.co.val} onChange={v.co.drag} />
        </label>
        <ul className="rules">
          <li>
            <b>{v.u.c1}</b>
            {v.u.c1t}
          </li>
          <li>
            <b>{v.u.c2}</b>
            {v.u.c2t}
          </li>
          <li>
            <b>{v.u.c3}</b>
            {v.u.c3t}
          </li>
        </ul>
      </div>
    </section>
  );
}
