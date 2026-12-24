import type { Lang } from "../i18n";
import { APP_URL } from "./links";

export const API_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:3010").replace(/\/+$/, "");

export interface Plan {
  code: string;
  name: string;
  description: string;
  features: string[];
  monthly_price_toman: number;
  per_seat_price_toman: number;
  included_seats: number;
  min_seats: number;
  max_seats: number;
  /** How long the plan can be paid for, shortest first. */
  terms: { months: number; discount_percent: number }[];
}
export interface ComparisonRow {
  code: string;
  name: string;
  description: string;
  unit_label: string;
  /** Keyed by plan code. A null limit on an enabled feature means there is none. */
  values: Record<string, { enabled: boolean; limit: number | null } | undefined>;
}
export interface Pricing {
  plans: Plan[];
  comparison: ComparisonRow[];
}
export interface Quote {
  base_price_toman: number;
  extra_seats: number;
  extra_seats_total_toman: number;
  term_discount_toman: number;
  discount_percent: number;
  total_toman: number;
}
export interface Choice {
  plan: string;
  seats: number;
  months: number;
}

/** The instance admin switched the public price page off. */
export class PricingClosed extends Error {}

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  /* The page is public: no cookie of the product goes with the request. */
  const res = await fetch(`${API_URL}/api/billing/public/pricing/${path}`, { signal, credentials: "omit" });
  if (res.status === 404) throw new PricingClosed();
  if (!res.ok) throw new Error(`Pricing request failed with ${res.status}`);
  return (await res.json()) as T;
}

export const loadPricing = (signal: AbortSignal) => get<Pricing>("", signal);

/** The server's own price for a choice, so the page never shows another total than the invoice. */
export const loadQuote = ({ plan, seats, months }: Choice, signal: AbortSignal) =>
  get<Quote>(`${encodeURIComponent(plan)}/quote/?months=${months}&seats=${seats}`, signal);

export const choiceQuery = ({ plan, seats, months }: Choice) =>
  new URLSearchParams({ plan, seats: String(seats), months: String(months) }).toString();

export function readChoice(search: string): Partial<Choice> {
  const query = new URLSearchParams(search);
  const whole = (key: string) => {
    const value = Number(query.get(key));
    return Number.isInteger(value) && value > 0 ? value : undefined;
  };
  return { plan: query.get("plan") ?? undefined, seats: whole("seats"), months: whole("months") };
}

const within = (plan: Plan, seats: number) => Math.max(plan.min_seats, Math.min(plan.max_seats, seats));

/** A choice the plan can really be bought with. Nothing chosen gives the first plan at its smallest size. */
export function fitChoice(plans: Plan[], wish: Partial<Choice>): Choice | null {
  const wanted = plans.find((p) => p.code === wish.plan);
  const plan = wanted ?? plans[0];
  if (!plan) return null;
  const months = plan.terms.some((t) => t.months === wish.months) ? wish.months! : (plan.terms[0]?.months ?? 1);
  return { plan: plan.code, seats: within(plan, (wanted && wish.seats) || plan.included_seats), months };
}

/** Hands the choice to the product, which keeps it until the purchase and goes on to sign-up or log-in. */
export const buyUrl = (choice: Choice, next: "sign-up" | "login") =>
  `${APP_URL}/pricing?${choiceQuery(choice)}&next=${next}`;

/** Features that tell the plans apart, and those every plan has. What no plan has is left out. */
export function compare(plans: Plan[], rows: ComparisonRow[]) {
  const same = (row: ComparisonRow) => new Set(plans.map((p) => JSON.stringify(row.values[p.code]))).size < 2;
  return {
    differ: rows.filter((row) => !same(row)),
    shared: rows.filter((row) => same(row) && plans.some((p) => row.values[p.code]?.enabled)),
  };
}

/** Text of the price page. The names of features come from the product in Persian; `features` has the others. */
export interface PricingText {
  ui: Record<keyof (typeof import("../i18n/pricing/en.json"))["ui"], string>;
  features: Partial<Record<string, string>>;
}

export const featureName = (text: PricingText, row: ComparisonRow) => text.features[row.code] ?? row.name;
/** Descriptions exist in Persian only. */
export const featureNote = (lang: Lang, row: ComparisonRow) => (lang === "fa" ? row.description : "");
