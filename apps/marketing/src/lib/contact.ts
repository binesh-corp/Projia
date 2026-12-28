import type { Lang } from "../i18n";
import { API_URL } from "./pricing";

/** Our own number, as it is dialled and as it is read. */
export const PHONE = "+982122227375";
export const PHONE_TEXT = "+98 21 2222 7375";

export interface Contact {
  name: string;
  phone: string;
  email: string;
  message: string;
}
export type Field = keyof Contact;
/** `closed`: the instance admin switched the form off. `busy`: too many messages from this address. */
export type Outcome = "sent" | "closed" | "busy" | "failed" | Field[];

/** A typed number as it is dialled: Persian and Arabic digits become Latin, spaces and signs go. */
export const dial = (typed: string) =>
  typed
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^\d+\p{L}]/gu, "");

/** The fields that cannot be sent as they are. The API holds the same rules. */
export function wrongFields(c: Contact): Field[] {
  const wrong: Field[] = [];
  if (!c.name.trim()) wrong.push("name");
  if (!/^\+?\d{7,15}$/.test(dial(c.phone))) wrong.push("phone");
  if (c.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) wrong.push("email");
  return wrong;
}

export async function sendContact(c: Contact, language: Lang, website: string): Promise<Outcome> {
  try {
    /* The form is public: no cookie of the product goes with the request. */
    const res = await fetch(`${API_URL}/api/instances/contact/`, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...c, phone: dial(c.phone), email: c.email.trim(), language, website }),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) return "sent";
    if (res.status === 404) return "closed";
    if (res.status === 429) return "busy";
    if (res.status !== 400) return "failed";
    const refused = (await res.json()) as object;
    const fields = (["name", "phone", "email", "message"] as const).filter((field) => field in refused);
    return fields.length ? fields : "failed";
  } catch {
    return "failed";
  }
}
