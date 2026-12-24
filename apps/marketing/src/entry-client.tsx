/* oxlint-disable import/no-unassigned-import -- side-effect imports load the fonts and the styles */
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "./fonts/vazirmatn.css";
import "./styles.css";
import { hydrateRoot } from "react-dom/client";
import { isTeam } from "./data/teams";
import { isLang, type Locale } from "./i18n";
import { Landing } from "./Landing";
import type { PricingText } from "./lib/pricing";
import { Pricing } from "./Pricing";

/* Each language is its own chunk; a page loads only its own text. */
const texts = import.meta.glob<Locale>("./i18n/locales/*.json", { import: "default" });

const priceTexts = import.meta.glob<PricingText>("./i18n/pricing/*.json", { import: "default" });

const root = document.getElementById("root");
const lang = root?.dataset.lang ?? "";

if (root && isLang(lang)) {
  /* Only the Chinese page needs the Chinese font. The built page already links its style sheet. */
  if (lang === "zh") void import("./fonts/noto-sans-sc");
  const onPricing = root.dataset.page === "pricing";
  const [locale, text] = await Promise.all([
    texts[`./i18n/locales/${lang}.json`](),
    onPricing ? priceTexts[`./i18n/pricing/${lang}.json`]() : null,
  ]);
  const team = new URLSearchParams(window.location.search).get("team");
  hydrateRoot(
    root,
    text ? (
      <Pricing lang={lang} locale={locale} text={text} />
    ) : (
      <Landing
        startLanguage={lang}
        locale={locale}
        /* The built page shows the first team. Another team is set after hydration, so the markup matches. */
        ref={(page) => {
          if (page && isTeam(team)) page.setState({ team });
        }}
      />
    )
  );
}
