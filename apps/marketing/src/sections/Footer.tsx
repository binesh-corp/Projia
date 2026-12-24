import { appUrl } from "../lib/links";
import type { SectionProps } from "../Landing";

/** Closing call and footer */
export function Footer({ v }: SectionProps) {
  return (
    <>
      <section className="night end" style={{ paddingBlock: "clamp(72px, 9vw, 130px)" }}>
        <div className="wrap" style={{ display: "grid", gap: "32px" }}>
          <h2 style={{ fontSize: "clamp(38px, 6vw, 84px)", maxWidth: "14ch" }}>{v.u.end}</h2>
          <div className="row">
            <a className="btn" href={appUrl("/sign-up")} style={{ background: "#fff", color: "#0a1740" }}>
              {v.u.start}
            </a>
          </div>
        </div>
      </section>
      <footer className="wrap foot">
        <strong style={{ font: "800 20px var(--head)" }}>Projia</strong>
        <a href="#views">{v.u.nViews}</a>
        <a href="#dashboards">{v.u.nDash}</a>
        <a href="#trial">{v.u.nPrice}</a>
        <p>{v.u.credit}</p>
      </footer>
    </>
  );
}
