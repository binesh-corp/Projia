import { useEffect, useRef, useState } from "react";
import { appUrl, pagePath } from "../lib/links";
import type { Chrome } from "../Landing";

/** Main menu. On narrow screens the links are in a panel that the menu button opens. */
export function Masthead({ v }: { v: Chrome }) {
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    /* A press or the focus went to the page. */
    const onLeave = (e: Event) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    /* On a wider screen the button is gone and the links are back in the bar. */
    const onResize = () => {
      if (!button.current?.offsetParent) setOpen(false);
    };
    document.addEventListener("pointerdown", onLeave);
    document.addEventListener("focusin", onLeave);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onLeave);
      document.removeEventListener("focusin", onLeave);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div className="tint masthead" ref={bar}>
      <header className="wrap top">
        <a className="logo" href={v.home || "#top"}>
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
        </a>
        <button
          type="button"
          className="burger"
          ref={button}
          aria-label={v.u.menu}
          aria-expanded={open}
          aria-controls="menu"
          onClick={() => setOpen(!open)}
        >
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
            <path
              d={open ? "M5 5l12 12M17 5L5 17" : "M3 6h16M3 11h16M3 16h16"}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <nav id="menu" className={open ? "open" : ""} aria-label={v.u.menu}>
          <a href={`${v.home}#views`} onClick={close}>
            {v.u.nViews}
          </a>
          <a href={`${v.home}#cost`} onClick={close}>
            {v.u.nCost}
          </a>
          <a href={`${v.home}#dashboards`} onClick={close}>
            {v.u.nDash}
          </a>
          <a href={`${v.home}#ai`} onClick={close}>
            {v.u.nAi}
          </a>
          <a href={`${v.home}#everything`} onClick={close}>
            {v.u.nAll}
          </a>
          <a href={pagePath(v.lang, "pricing")} aria-current={v.home ? "page" : undefined} onClick={close}>
            {v.u.nPrice}
          </a>
          <a href={`${v.home}#contact`} onClick={close}>
            {v.u.nContact}
          </a>
          <span className="more">
            <a href={appUrl("/")} onClick={close}>
              {v.u.login}
            </a>
            <a className="btn" href={appUrl("/sign-up")} onClick={close}>
              {v.u.start}
            </a>
          </span>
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
  );
}
