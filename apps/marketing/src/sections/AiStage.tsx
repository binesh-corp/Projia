/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** The first view of the hero: a request, the proposal, the approval and the new tasks. */
export function AiStage({ v }: SectionProps) {
  return (
    <div className="ask">
      <div className="ask-chat">
        <div className="ask-you">{v.prompt.ask}</div>
        <div className="ask-plan">
          {v.prompt.tasks.map((t, i) => (
            <div key={i} className="ask-row">
              {t.n}
              <em>{t.h}</em>
            </div>
          ))}
          <div className="ask-row">
            {v.u.a1q}
            <span className="ask-ok">{v.u.approve}</span>
          </div>
        </div>
      </div>
      <div className="ask-new">
        <strong>{v.u.added}</strong>
        {v.prompt.tasks.map((t, i) => (
          <div key={i} className="ask-card">
            {t.n}
            <em>{t.h}</em>
          </div>
        ))}
      </div>
    </div>
  );
}
