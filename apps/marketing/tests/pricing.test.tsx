// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALES, PRICING } from "../src/entry-server";
import type { Lang } from "../src/i18n";
import { Pricing } from "../src/Pricing";

const terms = [
  { months: 1, discount_percent: 0 },
  { months: 12, discount_percent: 20 },
];
const plan = (code: string, min_seats: number, included_seats: number) => ({
  code,
  name: code,
  description: "",
  features: [],
  monthly_price_toman: 2_000_000,
  per_seat_price_toman: 500_000,
  included_seats,
  min_seats,
  max_seats: 100,
  terms,
});
const row = (code: string, name: string, pro: boolean, limit: number | null = null) => ({
  code,
  name,
  description: "توضیح",
  unit_label: "پروژه",
  values: { basic: { enabled: true, limit }, pro: { enabled: pro, limit: null } },
});
const catalogue = {
  plans: [plan("basic", 2, 1), plan("pro", 5, 0)],
  comparison: [row("chat", "گفتگو", true), row("webhooks", "وب‌هوک", false), row("new_one", "قابلیت تازه", true)],
};

let host: HTMLElement;
let root: Root;
let answer: (url: string) => { status: number; body: unknown };
const asked: string[] = [];
const flush = () => act(() => vi.advanceTimersByTimeAsync(300));
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(text))!;
const type = (value: string) =>
  act(() => {
    const field = host.querySelector<HTMLInputElement>("input[inputmode=numeric]")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });

async function open(lang: Lang = "en") {
  act(() => root.render(<Pricing lang={lang} locale={LOCALES[lang]} text={PRICING[lang]} />));
  await flush();
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  asked.length = 0;
  answer = (url) => {
    if (!url.includes("/quote/")) return { status: 200, body: catalogue };
    const seats = Number(new URL(url).searchParams.get("seats"));
    return {
      status: 200,
      body: {
        base_price_toman: 2_000_000,
        extra_seats: seats - 1,
        extra_seats_total_toman: 1,
        term_discount_toman: 0,
        discount_percent: 0,
        total_toman: seats * 1000,
      },
    };
  };
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    const { status, body } = answer(url);
    return { status, ok: status === 200, json: async () => body };
  });
  window.history.replaceState(null, "", "/pricing/");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("price page", () => {
  it("shows the plans of the product and the server's total for the first one", async () => {
    await open();
    expect([...host.querySelectorAll(".pr-plan h2")].map((x) => x.textContent)).toEqual(["basic", "pro"]);
    expect(host.querySelector(".pr-sum dd")!.textContent).toBe("2,000 toman");
    expect(host.querySelector<HTMLAnchorElement>(".pr-bill .btn")!.href).toBe(
      "http://localhost:3000/pricing?plan=basic&seats=2&months=1&next=sign-up"
    );
  });

  it("leads with the price of a seat and names the base price under it", async () => {
    await open();
    const [basic, pro] = [...host.querySelectorAll(".pr-plan")];
    expect(basic.querySelector(".pr-price")!.textContent).toBe("500,000");
    /* One seat is part of its base price, so the seat price is for the others. */
    expect(basic.querySelector(".pr-per")!.textContent).toBe("toman a month per extra seat");
    expect(basic.querySelector("li")!.textContent).toBe("+ 2,000,000 toman a month base price");
    expect(pro.querySelector(".pr-per")!.textContent).toBe("toman a month per seat");
  });

  it("leads with the base price of a plan that has no seat price", async () => {
    const flat = { ...plan("flat", 1, 5), per_seat_price_toman: 0 };
    const other = answer;
    answer = (url) => (url.includes("/quote/") ? other(url) : { status: 200, body: { plans: [flat], comparison: [] } });
    await open();
    expect(host.querySelector(".pr-price")!.textContent).toBe("2,000,000");
    expect(host.querySelector(".pr-per")!.textContent).toBe("toman a month");
    expect(host.querySelector(".pr-plan ul")!.textContent).not.toContain("base price");
  });

  it("follows plan, size and term, keeps them in the address and asks once for a dragged size", async () => {
    await open();
    act(() => button("Choose pro").click());
    act(() => button("12 months").click());
    asked.length = 0;
    for (const n of ["6", "7", "8"]) type(n);
    await flush();
    expect(asked).toHaveLength(1);
    expect(window.location.search).toBe("?plan=pro&seats=8&months=12");
    expect(host.querySelector(".pr-sum dd")!.textContent).toBe("8,000 toman");
  });

  it.each(["", "1", "101", "2.5"])("does not sell a size outside the plan: %j", async (bad) => {
    await open();
    asked.length = 0;
    type(bad);
    await flush();
    expect(host.querySelector(".pr-bill .btn")!.hasAttribute("href")).toBe(false);
    expect(host.querySelector("input[inputmode=numeric]")!.getAttribute("aria-invalid")).toBe("true");
    expect(asked).toHaveLength(0);
  });

  it("opens with the choice in the address, fitted to the plan", async () => {
    window.history.replaceState(null, "", "/pricing/?plan=pro&seats=900&months=5");
    await open();
    expect(host.querySelector(".pr-plan.pr-on h2")!.textContent).toBe("pro");
    expect(host.querySelector<HTMLInputElement>("input[inputmode=numeric]")!.value).toBe("100");
    expect(button("1 month").getAttribute("aria-pressed")).toBe("true");
  });

  it("separates what differs from what every plan has, in the page's language", async () => {
    await open();
    expect(host.querySelector(".pr-cmp tbody")!.textContent).toBe("Webhooks and integrationsIncludedNot included");
    expect([...host.querySelectorAll(".pr-shared li")].map((x) => x.textContent)).toEqual(["Chat", "قابلیت تازه"]);
  });

  it("reads and shows the size in Persian digits", async () => {
    await open("fa");
    type("۱۲");
    await flush();
    expect(window.location.search).toContain("seats=12&");
    expect(host.querySelector<HTMLInputElement>("input[inputmode=numeric]")!.value).toBe("۱۲");
  });

  it("shows the product's names and notes in Persian", async () => {
    await open("fa");
    expect(host.querySelector(".pr-shared li")!.textContent).toBe("گفتگوتوضیح");
    expect(host.querySelector(".pr-price")!.textContent).toBe("۵۰۰٬۰۰۰");
  });

  it("offers another try after a failure, and says when prices are not published", async () => {
    const works = answer;
    answer = () => ({ status: 500, body: {} });
    await open();
    expect(host.querySelector("[role=alert]")!.textContent).toContain("could not be loaded");
    answer = works;
    act(() => button("Try again").click());
    await flush();
    expect(host.querySelectorAll(".pr-plan")).toHaveLength(2);
    act(() => root.unmount());
    root = createRoot(host);
    answer = () => ({ status: 404, body: {} });
    await open();
    expect(host.querySelector("[role=alert]")!.textContent).toBe("Prices are not published right now.");
  });
});
