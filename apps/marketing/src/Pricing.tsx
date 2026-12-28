import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import { flatten, isRtl, type Lang, type Locale } from "./i18n";
import { formatUnit, tools } from "./lib/format";
import { pagePath } from "./lib/links";
import {
  PricingClosed,
  buyUrl,
  choiceQuery,
  compare,
  featureName,
  featureNote,
  fitChoice,
  loadPricing,
  loadQuote,
  readChoice,
  type Choice,
  type ComparisonRow,
  type Plan,
  type Pricing as PricingData,
  type PricingText,
  type Quote,
} from "./lib/pricing";
import { Footer } from "./sections/Footer";
import { Masthead } from "./sections/Masthead";

export interface PricingProps {
  lang: Lang;
  locale: Locale;
  text: PricingText;
}
type Format = ReturnType<typeof tools> & { months: (n: number) => string; p: PricingText["ui"] };

/** Plans and prices: a page of the site, with live numbers from the product. */
export function Pricing({ lang, locale, text }: PricingProps) {
  const [data, setData] = useState<PricingData | "loading" | "error" | "closed">("loading");
  const [choice, setChoice] = useState<Choice | null>(null);
  const [attempt, setAttempt] = useState(0);
  const f = useMemo<Format>(
    () => ({ ...tools(lang, locale.ui), months: (n) => formatUnit(lang, n, "month"), p: text.ui }),
    [lang, locale, text]
  );

  useEffect(() => {
    const request = new AbortController();
    loadPricing(request.signal).then(
      (found) => {
        setData(found);
        setChoice(fitChoice(found.plans, readChoice(window.location.search)));
        return found;
      },
      (error: unknown) => {
        if (!request.signal.aborted) setData(error instanceof PricingClosed ? "closed" : "error");
      }
    );
    return () => request.abort();
  }, [attempt]);

  /* In the address, so a reload, a shared link and another language keep the choice. */
  const choose = (next: Choice) => {
    setChoice(next);
    window.history.replaceState(null, "", `?${choiceQuery(next)}`);
  };
  const chrome = {
    u: flatten(locale.ui),
    lang,
    home: pagePath(lang),
    setLang: (e: ChangeEvent<HTMLSelectElement>) =>
      window.location.assign(pagePath(e.target.value as Lang, "pricing") + window.location.search),
  };
  const plan = typeof data === "object" && choice ? data.plans.find((p) => p.code === choice.plan) : undefined;
  const failed = data === "error" || data === "closed";

  return (
    <div className="pj software" id="top" lang={lang} dir={isRtl(lang) ? "rtl" : "ltr"}>
      <Masthead v={chrome} />
      <main>
        <section className="tint pr-phead">
          <div className="wrap">
            <h1>{f.p.title}</h1>
            <p>{f.p.sub}</p>
          </div>
        </section>
        {typeof data === "object" && choice && plan ? (
          <>
            <section className="sec pr-first">
              <div className="wrap pr-plans">
                {data.plans.map((p) => (
                  <PlanCard
                    key={p.code}
                    plan={p}
                    f={f}
                    on={p.code === plan.code}
                    pick={() => choose(fitChoice(data.plans, { plan: p.code, months: choice.months })!)}
                  />
                ))}
              </div>
            </section>
            {/* A new plan starts with its own seat count in the field. */}
            <Calculator key={plan.code} plan={plan} choice={choice} choose={choose} f={f} />
            <Comparison data={data} lang={lang} text={text} f={f} />
          </>
        ) : (
          <section className="sec">
            <div className="wrap pr-pstate" role={failed ? "alert" : "status"}>
              <h2>
                {data === "loading" && f.p.loading}
                {data === "error" && f.p.error}
                {data === "closed" && f.p.closed}
                {typeof data === "object" && f.p.empty}
              </h2>
              {data === "error" && (
                <button
                  type="button"
                  className="pr-pick"
                  onClick={() => {
                    setData("loading");
                    setAttempt(attempt + 1);
                  }}
                >
                  {f.p.retry}
                </button>
              )}
            </div>
          </section>
        )}
      </main>
      <Footer v={chrome} />
    </div>
  );
}

function PlanCard({ plan, f, on, pick }: { plan: Plan; f: Format; on: boolean; pick: () => void }) {
  const base = plan.monthly_price_toman;
  const seat = plan.per_seat_price_toman;
  const free = base === 0 && seat === 0;
  /* The price of a seat leads. A plan without one is sold for its base price alone. */
  const unit = !seat ? f.p.month : plan.included_seats ? f.p.perExtra : f.p.perSeat;
  const best = Math.max(0, ...plan.terms.map((t) => t.discount_percent));
  const seats = plan.included_seats
    ? f.t(f.p.included, f.n(plan.included_seats), f.n(plan.max_seats))
    : f.t(f.p.range, f.n(plan.min_seats), f.n(plan.max_seats));
  return (
    <article className={on ? "pr-plan pr-on" : "pr-plan"}>
      <h2>
        <bdi>{plan.name}</bdi>
      </h2>
      {plan.description && (
        <p>
          <bdi>{plan.description}</bdi>
        </p>
      )}
      <div>
        <strong className="pr-price">{free ? f.p.free : f.n(seat || base)}</strong>
        {!free && <span className="pr-per">{unit}</span>}
      </div>
      <ul>
        {seat > 0 && base > 0 && <li>{f.t(f.p.plusBase, f.n(base))}</li>}
        <li>{seats}</li>
        {!free && best > 0 && <li>{f.t(f.p.save, f.pct(best))}</li>}
        {plan.features.map((line) => (
          <li key={line}>
            <bdi>{line}</bdi>
          </li>
        ))}
      </ul>
      <button type="button" className="pr-pick" aria-pressed={on} onClick={pick}>
        {on ? f.p.picked : f.t(f.p.pick, plan.name)}
      </button>
    </article>
  );
}

/** The price of a choice. It keeps the last answer until the next one is in, so the numbers do not flicker. */
function useQuote(choice: Choice, valid: boolean) {
  const key = choiceQuery(choice);
  const kept = useRef(new Map<string, Quote>());
  const [shown, setShown] = useState<{ key: string; quote?: Quote; failed?: boolean }>({ key: "" });

  useEffect(() => {
    if (!valid) return;
    const known = kept.current.get(key);
    if (known) {
      setShown({ key, quote: known });
      return;
    }
    const request = new AbortController();
    /* Dragging the slider passes many sizes; only the one it rests on is asked for. */
    const timer = setTimeout(() => {
      loadQuote(choice, request.signal).then(
        (quote) => {
          kept.current.set(key, quote);
          setShown({ key, quote });
          return quote;
        },
        () => {
          if (!request.signal.aborted) setShown({ key, failed: true });
        }
      );
    }, 250);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `key` holds every value of `choice`
  }, [key, valid]);

  return { ...shown, fresh: valid && shown.key === key };
}

/** Persian and Arabic digits, as people type them, turned into the ones Number() reads. */
const plainDigits = (text: string) => text.replace(/[۰-۹٠-٩]/g, (digit) => String(digit.charCodeAt(0) & 15));

function Calculator({
  plan,
  choice,
  choose,
  f,
}: {
  plan: Plan;
  choice: Choice;
  choose: (c: Choice) => void;
  f: Format;
}) {
  const id = useId();
  /* The text of the field: while someone types, it may be empty or outside the plan. */
  const [typed, setTyped] = useState(String(choice.seats));
  const fits = (n: number) => Number.isInteger(n) && n >= plan.min_seats && n <= plan.max_seats;
  const valid = fits(Number(typed));
  const { quote, failed, fresh } = useQuote(choice, valid);
  const ready = fresh && !!quote;
  const setSeats = (value: string) => {
    setTyped(value);
    if (fits(Number(value))) choose({ ...choice, seats: Number(value) });
  };
  const money = (n: number) => f.n(n);

  return (
    <section className="sec tint">
      <div className="wrap pr-calc">
        <div className="pr-set">
          <h2>{f.p.calcH}</h2>
          <div>
            <label htmlFor={id}>{f.p.seats}</label>
            <div className="pr-seats">
              <input
                id={id}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={typed.replace(/\d/g, (digit) => f.n(Number(digit)))}
                aria-invalid={!valid}
                aria-describedby={`${id}-hint`}
                onChange={(e) => setSeats(plainDigits(e.target.value))}
              />
              <input
                type="range"
                aria-label={f.p.seats}
                min={plan.min_seats}
                max={plan.max_seats}
                value={choice.seats}
                onChange={(e) => setSeats(e.target.value)}
              />
            </div>
            <p id={`${id}-hint`} className={valid ? "" : "pr-bad"}>
              {f.t(f.p.seatHint, f.n(plan.min_seats), f.n(plan.max_seats))}
            </p>
          </div>
          {plan.terms.length > 1 && (
            <div role="group" aria-labelledby={`${id}-term`}>
              <span id={`${id}-term`}>{f.p.term}</span>
              <div className="pr-terms">
                {plan.terms.map((t) => (
                  <button
                    key={t.months}
                    type="button"
                    aria-pressed={t.months === choice.months}
                    onClick={() => choose({ ...choice, months: t.months })}
                  >
                    {f.months(t.months)}
                    {t.discount_percent > 0 && <small>{f.t(f.p.off, f.pct(t.discount_percent))}</small>}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className={ready ? "pr-bill" : "pr-bill pr-old"}>
          <h3>
            <bdi>{plan.name}</bdi>
          </h3>
          {failed && fresh ? (
            <p role="alert">{f.p.error}</p>
          ) : (
            <dl>
              <div>
                <dt>{f.t(f.p.base, f.months(choice.months))}</dt>
                <dd>{quote ? money(quote.base_price_toman) : "…"}</dd>
              </div>
              {!!quote?.extra_seats && (
                <div>
                  <dt>{f.t(f.p.extra, f.n(quote.extra_seats))}</dt>
                  <dd>{money(quote.extra_seats_total_toman)}</dd>
                </div>
              )}
              {!!quote?.term_discount_toman && (
                <div>
                  <dt>{f.t(f.p.discount, f.pct(quote.discount_percent))}</dt>
                  <dd>{`\u2066\u2212${money(quote.term_discount_toman)}\u2069`}</dd>
                </div>
              )}
              <div className="pr-sum">
                <dt>{f.p.total}</dt>
                <dd aria-live="polite">{quote ? f.t(f.p.toman, money(quote.total_toman)) : "…"}</dd>
              </div>
            </dl>
          )}
          <a className="btn" href={ready ? buyUrl(choice, "sign-up") : undefined} aria-disabled={!ready}>
            {f.p.buy}
          </a>
          <a className="pr-have" href={ready ? buyUrl(choice, "login") : undefined} aria-disabled={!ready}>
            {f.p.have}
          </a>
        </div>
      </div>
    </section>
  );
}

function Comparison({ data, lang, text, f }: { data: PricingData; lang: Lang; text: PricingText; f: Format }) {
  const { differ, shared } = compare(data.plans, data.comparison);
  if (differ.length + shared.length === 0) return null;
  const name = (row: ComparisonRow) => {
    const note = featureNote(lang, row);
    return (
      <>
        <b>
          <bdi>{featureName(text, row)}</bdi>
        </b>
        {note && <span>{note}</span>}
      </>
    );
  };
  return (
    <section className="sec">
      <div className="wrap">
        {differ.length > 0 && (
          <>
            <h2>{f.p.differ}</h2>
            <div className="pr-cmp">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{f.p.feature}</th>
                    {data.plans.map((p) => (
                      <th key={p.code} scope="col">
                        <bdi>{p.name}</bdi>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {differ.map((row) => (
                    <tr key={row.code}>
                      <th scope="row">{name(row)}</th>
                      {data.plans.map((p) => {
                        const value = row.values[p.code];
                        const limit = value?.enabled && value.limit !== null ? value.limit : null;
                        /* The unit is a Persian word from the admin. */
                        const unit = lang === "fa" ? ` ${row.unit_label}` : "";
                        return (
                          <td key={p.code} className={value?.enabled ? "pr-yes" : "pr-no"}>
                            {limit !== null ? f.t(f.p.upTo, f.n(limit) + unit) : value?.enabled ? f.p.yes : f.p.no}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {shared.length > 0 && (
          <>
            <h2>{f.t(f.p.same, f.n(shared.length))}</h2>
            <ul className="pr-shared">
              {shared.map((row) => (
                <li key={row.code}>{name(row)}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
