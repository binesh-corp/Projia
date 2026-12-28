/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** Personal settings */
export function Personal({ v }: SectionProps) {
  return (
    <section className="sec tint">
      <div className="wrap">
        <div className="lead">
          <h2>{v.u.pH}</h2>
          <p style={{ color: "#0a1740" }}>{v.u.pP}</p>
        </div>
        <div className="ppl">
          {v.persons.map((p, i) => (
            <div key={i} className="per">
              <div className="scr" dir={p.dir} lang={p.lang}>
                <div className="row">
                  <span className="av">{p.i}</span>
                  <b>{p.title}</b>
                </div>
                <span>
                  <span className="st d">{p.state}</span>
                </span>
                <div>
                  <small>{p.wd}</small>
                  <b>{p.due}</b>
                </div>
                <div>
                  <small>{p.wu}</small>
                  <b>{p.upd}</b>
                </div>
              </div>
              <label>
                <span>{v.u.lang}</span>
                <select value={p.lang} onChange={p.setL}>
                  <option value="en">English</option>
                  <option value="fa">فارسی</option>
                  <option value="ar">العربية</option>
                  <option value="fr">Français</option>
                  <option value="tr">Türkçe</option>
                  <option value="ru">Русский</option>
                  <option value="zh">简体中文</option>
                </select>
              </label>
              <label>
                <span>{v.u.calendar}</span>
                <select value={p.cal} onChange={p.setC}>
                  <option value="gregory">{v.u.cals0}</option>
                  <option value="persian">{v.u.cals1}</option>
                  <option value="islamic-umalqura">{v.u.cals2}</option>
                </select>
              </label>
              <label>
                <span>{v.u.tz}</span>
                <select value={p.tz} onChange={p.setT}>
                  <option value="America/New_York">{v.u.zones0}</option>
                  <option value="Europe/Paris">{v.u.zones1}</option>
                  <option value="Europe/Istanbul">{v.u.zones2}</option>
                  <option value="Asia/Riyadh">{v.u.zones3}</option>
                  <option value="Asia/Tehran">{v.u.zones4}</option>
                  <option value="Asia/Shanghai">{v.u.zones5}</option>
                </select>
              </label>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
