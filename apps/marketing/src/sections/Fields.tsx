/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** Work item fields */
export function Fields({ v }: SectionProps) {
  return (
    <section className="sec tint">
      <div className="wrap">
        <div className="lead">
          <h2>{v.u.iH}</h2>
          <p style={{ color: "#0a1740" }}>{v.u.iP}</p>
        </div>
        <div className="item" data-scene="attr">
          <div className="doc">
            <span style={{ color: "#46557a" }}>{v.at.id}</span>
            <h3>{v.at.title}</h3>
            <p>{v.at.desc}</p>
            <div>
              <button className="again" type="button" onClick={v.replay.attr}>
                {v.u.iAgain}
              </button>
            </div>
          </div>
          <dl className="flds">
            {v.at.fields.map((f, i) => (
              <div key={i} className={`fld ${f.c}`}>
                <dt>{f.n}</dt>
                <dd>{f.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
