import type { LandingProps } from "../src/Landing";
import type { TeamKey } from "../src/data/teams";
import { LOCALES } from "../src/entry-server";
import type { Lang } from "../src/i18n";
import { Landing, type LandingState } from "../src/Landing";

/** Values the page shows for one language and team, without a browser. */
export function valsOf(lang: Lang, team: TeamKey, patch: Partial<LandingState> = {}) {
  const props: LandingProps = { startLanguage: lang, startTeam: team, locale: LOCALES[lang] };
  const page = new Landing(props);
  page.state = { ...page.state, ...patch };
  return page.renderVals();
}
