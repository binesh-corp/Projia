// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dial, wrongFields } from "../src/lib/contact";
import { Contact } from "../src/sections/Contact";
import { valsOf } from "./helpers";

const u = valsOf("fa", "software").u;
const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
let host: HTMLElement;
let root: Root;

const field = (name: string) => host.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const type = (name: string, value: string) =>
  act(() => {
    const input = field(name);
    /* Past React's own setter, so that it sees a change. */
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input) as object, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = () =>
  act(async () => {
    host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
const fill = () => {
  type("name", "سارا");
  type("phone", "۰۹۱۲ ۱۲۳ ۴۵۶۷");
};
const answer = (status: number, body: unknown = null) =>
  request.mockResolvedValue(new Response(body === null ? null : JSON.stringify(body), { status }));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", request.mockReset());
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root.render(<Contact v={valsOf("fa", "software")} />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("contact section", () => {
  it("shows our number, ready to dial, and our address", () => {
    expect(host.querySelector('a[href="tel:+982122227375"]')!.textContent).toBe("+98 21 2222 7375");
    expect(host.querySelector("address")!.textContent).toContain(
      "میرداماد، شاه نظری، ابن سینا، مرکز نوآوری ماجرا، طبقه اول"
    );
  });

  it("sends the details without a cookie, and says that they arrived", async () => {
    answer(201);
    fill();
    await submit();
    const [url, init] = request.mock.calls[0]!;
    expect(url).toMatch(/\/api\/instances\/contact\/$/);
    expect(init.credentials).toBe("omit");
    expect(JSON.parse(init.body as string)).toEqual({
      name: "سارا",
      phone: "09121234567",
      email: "",
      message: "",
      language: "fa",
      website: "",
    });
    expect(host.querySelector("form")).toBeNull();
    expect(document.activeElement!.textContent).toBe(u.coSent);
  });

  it("does not send what cannot be answered, and leads to the first mistake", async () => {
    type("email", "nobody");
    await submit();
    expect(request).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field("name"));
    for (const name of ["name", "phone", "email"]) {
      const id = field(name).getAttribute("aria-describedby")!;
      expect(host.querySelector(`#${id}`)!.textContent).toBeTruthy();
    }
    type("name", "سارا");
    expect(field("name").getAttribute("aria-invalid")).toBeNull();
  });

  it("points at the field the server refused", async () => {
    answer(400, { phone: ["no"] });
    fill();
    await submit();
    expect(document.activeElement).toBe(field("phone"));
    expect(host.textContent).toContain(u.coPhoneE);
  });

  it.each([
    [429, "coBusy"],
    [500, "coFailed"],
  ] as const)("keeps what was typed after a %i", async (status, key) => {
    answer(status);
    fill();
    await submit();
    expect(host.querySelector('[role="alert"]')!.textContent).toBe(u[key]);
    expect(field("name").value).toBe("سارا");
  });

  it("says so when there is no connection", async () => {
    request.mockRejectedValue(new TypeError("offline"));
    fill();
    await submit();
    expect(host.querySelector('[role="alert"]')!.textContent).toBe(u.coFailed);
  });

  it("asks for a call when the form is switched off", async () => {
    answer(404);
    fill();
    await submit();
    expect(host.querySelector("form")).toBeNull();
    expect(host.textContent).toContain(u.coClosed);
    expect(host.querySelector('a[href="tel:+982122227375"]')).toBeTruthy();
  });
});

describe("phone numbers", () => {
  it("are read in any digits and with any separators", () => {
    expect(dial("+۹۸ (۲۱) ۲۲۲۲-۷۳۷۵")).toBe("+982122227375");
    expect(dial("٠٩١٢.١٢٣.٤٥٦٧")).toBe("09121234567");
  });
  it("are refused when they are not a number", () => {
    for (const phone of ["", "12345", "call 09121234567", "1".repeat(16)])
      expect(wrongFields({ name: "a", phone, email: "", message: "" })).toEqual(["phone"]);
  });
});
