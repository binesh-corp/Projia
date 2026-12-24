import { appUrl, pagePath } from "../lib/links";
import type { SectionProps } from "../Landing";
import { Masthead } from "./Masthead";

/** Header, which stays on screen, and hero copy */
export function Header({ v }: SectionProps) {
  return (
    <>
      <Masthead v={v} />
      <div className="tint">
        <div
          className="wrap"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "28px 64px",
            alignItems: "flex-end",
            paddingBlock: "clamp(40px, 6vw, 88px) clamp(28px, 3.4vw, 48px)",
          }}
        >
          <h1 style={{ flex: "1 1 560px" }}>{v.u.h1}</h1>
          <div style={{ flex: "1 1 320px", display: "grid", gap: "26px" }}>
            <p style={{ fontSize: "19px", color: "#0a1740" }}>{v.u.sub}</p>
            <div className="row">
              <a className="btn" href={appUrl("/sign-up")}>
                {v.u.start}
              </a>
              <a className="btn alt" href={pagePath(v.lang, "pricing")}>
                {v.u.price}
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
