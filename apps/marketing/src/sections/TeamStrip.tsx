/* oxlint-disable react/no-array-index-key -- lists are positional: an item keeps its element, and its transition, when the team changes */
import type { SectionProps } from "../Landing";

/** Sticky team switch: drives every scene below */
export function TeamStrip({ v }: SectionProps) {
  return (
    <div className="strip">
      <div className="wrap" role="group" aria-label={v.u.teamAria}>
        {v.teams.map((t, i) => (
          <button key={i} className="tm" type="button" aria-pressed={t.on} onClick={t.pick}>
            {t.name}
          </button>
        ))}
        <button className="mo" type="button" onClick={v.toggleMotion}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d={v.motionIcon} />
          </svg>
          {v.motionLabel}
        </button>
      </div>
    </div>
  );
}
