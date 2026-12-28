import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SectionProps } from "../Landing";
import { PHONE, PHONE_TEXT, sendContact, wrongFields, type Contact as Values, type Field } from "../lib/contact";

const EMPTY: Values = { name: "", phone: "", email: "", message: "" };
const LIMIT: Record<Field, number> = { name: 120, phone: 40, email: 254, message: 2000 };

/** Contact: our number and address, and a form that ends up in god mode */
export function Contact({ v }: SectionProps) {
  const { u } = v;
  const [values, setValues] = useState(EMPTY);
  const [wrong, setWrong] = useState<Field[]>([]);
  const [state, setState] = useState<"open" | "sending" | "sent" | "closed" | "busy" | "failed">("open");
  const form = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLHeadingElement>(null);

  /* The form is gone once it is sent, so the answer takes the focus it had. */
  useEffect(() => {
    if (state === "sent" || state === "closed") done.current?.focus();
  }, [state]);

  const point = (fields: Field[]) => {
    setWrong(fields);
    form.current?.querySelector<HTMLElement>(`[name="${fields[0]}"]`)?.focus();
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (state === "sending") return;
    const fields = wrongFields(values);
    point(fields);
    if (fields.length) return setState("open");
    const website = String(new FormData(e.currentTarget).get("website") ?? "");
    setState("sending");
    const outcome = await sendContact(values, v.lang, website);
    if (Array.isArray(outcome)) {
      setState("open");
      point(outcome);
    } else setState(outcome);
  };

  /* What every field shares: its value, its limit and its error. */
  const bind = (field: Field) => ({
    id: `contact-${field}`,
    name: field,
    value: values[field],
    maxLength: LIMIT[field],
    "aria-invalid": wrong.includes(field) || undefined,
    "aria-describedby": wrong.includes(field) ? `contact-${field}-error` : undefined,
    onChange: (e: { target: { value: string } }) => {
      setValues({ ...values, [field]: e.target.value });
      setWrong(wrong.filter((x) => x !== field));
    },
  });
  const error = (field: Field, text: string) =>
    wrong.includes(field) && (
      <span className="contact-error" id={`contact-${field}-error`}>
        {text}
      </span>
    );
  const optional = <span className="contact-opt">{u.coOpt}</span>;

  return (
    <section className="sec tint" id="contact">
      <div className="wrap contact">
        <div className="contact-us">
          <h2>{u.coH}</h2>
          <p>{u.coP}</p>
          <address>
            <span>{u.coTel}</span>
            <a className="contact-phone" href={`tel:${PHONE}`}>
              <bdi dir="ltr">{PHONE_TEXT}</bdi>
            </a>
            <span>{u.coAddr}</span>
            <strong>{u.coPlace}</strong>
          </address>
        </div>
        {state === "sent" || state === "closed" ? (
          <div className="contact-card contact-done">
            <h3 ref={done} tabIndex={-1}>
              {state === "sent" ? u.coSent : u.coClosed}
            </h3>
            <p>{state === "sent" ? u.coSentP : u.coClosedP}</p>
          </div>
        ) : (
          /* `post` keeps what was typed out of the address if the script never arrives. */
          <form className="contact-card" ref={form} method="post" noValidate onSubmit={submit}>
            <div className="contact-field">
              <label htmlFor="contact-name">{u.coName}</label>
              <input type="text" autoComplete="name" required {...bind("name")} />
              {error("name", u.coNameE)}
            </div>
            <div className="contact-field">
              <label htmlFor="contact-phone">{u.coPhone}</label>
              <input type="tel" autoComplete="tel" dir="ltr" required {...bind("phone")} />
              {error("phone", u.coPhoneE)}
            </div>
            <div className="contact-field">
              <label htmlFor="contact-email">
                {u.coMail} {optional}
              </label>
              <input type="email" autoComplete="email" dir="ltr" {...bind("email")} />
              {error("email", u.coMailE)}
            </div>
            <div className="contact-field">
              <label htmlFor="contact-message">
                {u.coMsg} {optional}
              </label>
              <textarea rows={4} {...bind("message")} />
              {error("message", u.coFailed)}
            </div>
            {/* Only programs fill this one in. */}
            <input
              className="contact-trap"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
            />
            <button className="contact-send" type="submit" aria-disabled={state === "sending"}>
              {state === "sending" ? u.coSending : u.coSend}
            </button>
            <p className="contact-error" role="alert">
              {state === "busy" && u.coBusy}
              {state === "failed" && u.coFailed}
            </p>
          </form>
        )}
      </div>
    </section>
  );
}
