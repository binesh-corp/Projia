import { appUrl, pagePath } from "../lib/links";
import type { SectionProps } from "../Landing";

/** Trial */
export function Trial({ v }: SectionProps) {
  return (
    <section className="sec tint" id="trial">
      <div className="wrap">
        <h2>{v.u.tH}</h2>
        <div className="days" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "20px", fontWeight: "600" }}>
          <span>{v.u.d1}</span>
          <span style={{ textAlign: "end" }}>{v.u.d14}</span>
        </div>
        <p style={{ marginBlock: "28px", color: "#0a1740", fontSize: "19px" }}>{v.u.tP}</p>
        <div className="row">
          <a className="btn" href={appUrl("/sign-up")}>
            {v.u.start}
          </a>
          <a className="btn alt" href={pagePath(v.lang, "pricing")}>
            {v.u.price}
          </a>
        </div>
      </div>
    </section>
  );
}
