/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import { Fragment } from "react";
import type { SectionProps } from "../Landing";

/** Chat */
export function Chat({ v }: SectionProps) {
  return (
    <section className="sec">
      <div className="wrap two" data-scene="chat">
        <div>
          <h2 style={{ marginBlockEnd: "18px" }}>{v.u.chH}</h2>
          <p style={{ color: "#0a1740" }}>{v.u.chP}</p>
          <button className="again" type="button" onClick={v.replay.chat} style={{ marginBlockStart: "18px" }}>
            {v.u.again}
          </button>
        </div>
        <div className="win chat">
          <div className="cl" role="group" aria-label={v.u.chH}>
            {v.chat.groups.map((g, i) => (
              <Fragment key={i}>
                <div className="cap">{g.n}</div>
                <button type="button" aria-pressed={g.on} onClick={g.pick}>
                  <span className="cn">{g.name}</span>
                  <span className={`un ${g.uc}`}>{g.un}</span>
                </button>
              </Fragment>
            ))}
            <span className="cnew">+ {v.u.chNew}</span>
          </div>
          <div className="cm">
            <div className="ct">
              <strong>{v.chat.title}</strong>
              <span className="avs">
                {v.chat.members.map((a, i) => (
                  <span key={i} className="av">
                    {a}
                  </span>
                ))}
              </span>
            </div>
            <div className="cb">
              {v.chat.msgs.map((m, i) => (
                <div key={i} className={`ms ${m.c}`}>
                  <span className="av">{m.i}</span>
                  <div>
                    <b>{m.who}</b>
                    <p>
                      {m.parts.map((q, part) => (
                        <span key={part} className={q.c}>
                          {q.x}
                        </span>
                      ))}
                    </p>
                  </div>
                </div>
              ))}
              <div className={`jn ${v.chat.jc}`}>{v.chat.join}</div>
            </div>
            <div className="ci">
              <span>{v.u.chPh}</span>
              <b>@</b>
              <b>!</b>
              <i>{v.u.send}</i>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
