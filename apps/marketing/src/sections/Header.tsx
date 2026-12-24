import { appUrl } from "../lib/links";
import type { SectionProps } from "../Landing";

/** Header, which stays on screen, and hero copy */
export function Header({ v }: SectionProps) {
  return (
    <>
      <div className="tint masthead">
        <header className="wrap top">
          <span className="logo">
            <svg width="29" height="26" viewBox="0 0 590 535" aria-hidden="true">
              <defs>
                <linearGradient id="pjg" x1="20" y1="0" x2="520" y2="430" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#00a7ff" />
                  <stop offset=".45" stopColor="#2456ff" />
                  <stop offset="1" stopColor="#6a1ffe" />
                </linearGradient>
              </defs>
              <path
                fill="url(#pjg)"
                d="M110 0h285a195 195 0 0 1 0 390H270V220h140a35 35 0 0 1 0-70H0v-40A110 110 0 0 1 110 0Z"
              />
              <path
                fill="url(#pjg)"
                d="M55 220h155v270a45 45 0 0 1-45 45h-35A130 130 0 0 1 0 405v-130a55 55 0 0 1 55-55Z"
              />
            </svg>
            Projia
          </span>
          <nav aria-label={v.u.nViews}>
            <a href="#views">{v.u.nViews}</a>
            <a href="#cost">{v.u.nCost}</a>
            <a href="#dashboards">{v.u.nDash}</a>
            <a href="#ai">{v.u.nAi}</a>
            <a href="#everything">{v.u.nAll}</a>
            <a href="#trial">{v.u.nPrice}</a>
          </nav>
          <select className="langs" aria-label={v.u.lang} value={v.lang} onChange={v.setLang}>
            <option value="en">English</option>
            <option value="fa">فارسی</option>
            <option value="ar">العربية</option>
            <option value="fr">Français</option>
            <option value="tr">Türkçe</option>
            <option value="ru">Русский</option>
            <option value="zh">简体中文</option>
          </select>
          <a
            className="login"
            href={appUrl("/")}
            style={{ color: "#0a1740", fontSize: "15.5px", fontWeight: "500", textDecoration: "none" }}
          >
            {v.u.login}
          </a>
          <a className="btn sm" href={appUrl("/sign-up")}>
            {v.u.start}
          </a>
        </header>
      </div>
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
              <a className="btn alt" href={appUrl("/pricing")}>
                {v.u.price}
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
