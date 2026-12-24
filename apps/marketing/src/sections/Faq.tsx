import type { SectionProps } from "../Landing";

/** FAQ */
export function Faq({ v }: SectionProps) {
  return (
    <section className="sec faq">
      <div className="wrap two" style={{ alignItems: "start" }}>
        <h2>{v.u.qH}</h2>
        <div>
          <details open>
            <summary>{v.u.q0}</summary>
            <p>{v.u.qa0}</p>
          </details>
          <details>
            <summary>{v.u.q1}</summary>
            <p>{v.u.qa1}</p>
          </details>
          <details>
            <summary>{v.u.q2}</summary>
            <p>{v.u.qa2}</p>
          </details>
          <details>
            <summary>{v.u.q3}</summary>
            <p>{v.u.qa3}</p>
          </details>
          <details>
            <summary>{v.u.q4}</summary>
            <p>{v.u.qa4}</p>
          </details>
        </div>
      </div>
    </section>
  );
}
