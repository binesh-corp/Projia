import { appUrl, pagePath } from "../lib/links";
import { PHONE, PHONE_TEXT } from "../lib/contact";
import type { Chrome } from "../Landing";

/** Closing call and footer */
export function Footer({ v }: { v: Chrome }) {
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
        <a href={`${v.home}#views`}>{v.u.nViews}</a>
        <a href={`${v.home}#dashboards`}>{v.u.nDash}</a>
        <a href={pagePath(v.lang, "pricing")}>{v.u.nPrice}</a>
        <a href={`${v.home}#contact`}>{v.u.nContact}</a>
        <address>
          <a href={`tel:${PHONE}`}>
            <bdi dir="ltr">{PHONE_TEXT}</bdi>
          </a>
          <span>{v.u.coPlace}</span>
        </address>
        <small>{v.u.copyright}</small>
      </footer>
    </>
  );
}
