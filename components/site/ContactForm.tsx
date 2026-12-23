"use client";

import { useState } from "react";

import { uiStringsFor } from "@/lib/ui-strings";

type Strings = ReturnType<typeof uiStringsFor>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The site's own contact form: posts to the Worker, which stores the message
// in this site's D1 database and reports back. Missing or invalid fields are
// listed at once, each beside its own field.
export function ContactForm({ strings: t }: { strings: Strings }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email: string; message: string }>({
    email: "",
    message: "",
  });
  const [outcome, setOutcome] = useState<"idle" | "invalid" | "sending" | "ok" | "error">("idle");
  const [statusText, setStatusText] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = { email: "", message: "" };
    if (!EMAIL_RE.test(email.trim())) errors.email = t.contactEmailInvalid;
    if (message.trim().length < 2) errors.message = t.contactMessageInvalid;
    setFieldErrors(errors);
    if (errors.email || errors.message) {
      setOutcome("invalid");
      setStatusText(t.contactInvalid);
      return;
    }
    setOutcome("sending");
    setSending(true);
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), message: message.trim() }),
      });
      if (!res.ok) {
        setOutcome("error");
        setStatusText(t.contactErr);
        return;
      }
      const data = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      if (data && data.ok) {
        setOutcome("ok");
        setStatusText(data.message ?? t.contactOk);
      } else {
        setOutcome("error");
        setStatusText(t.contactErr);
      }
    } catch {
      setOutcome("error");
      setStatusText(t.contactErr);
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={onSubmit} noValidate>
      <div className="field">
        <label htmlFor="contact-email">{t.contactEmail}</label>
        <input
          id="contact-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder={t.contactEmailPlaceholder}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={fieldErrors.email ? true : undefined}
          aria-describedby={fieldErrors.email ? "contact-email-error" : undefined}
        />
        {fieldErrors.email ? (
          <p className="field-error" id="contact-email-error">
            {fieldErrors.email}
          </p>
        ) : null}
      </div>
      <div className="field">
        <label htmlFor="contact-message">{t.contactMessage}</label>
        <textarea
          id="contact-message"
          name="message"
          rows={5}
          placeholder={t.contactMessagePlaceholder}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          aria-invalid={fieldErrors.message ? true : undefined}
          aria-describedby={fieldErrors.message ? "contact-message-error" : undefined}
        />
        {fieldErrors.message ? (
          <p className="field-error" id="contact-message-error">
            {fieldErrors.message}
          </p>
        ) : null}
      </div>
      <button className="btn-accent contact-send" type="submit" aria-busy={sending} disabled={sending}>
        {sending ? t.contactSending : t.contactSend}
      </button>
      <p
        className={
          "contact-status" +
          (outcome === "ok" ? " is-ok" : outcome === "error" ? " is-error" : "")
        }
        data-shipsite-status
        role="status"
        aria-live="polite"
      >
        {statusText}
      </p>
    </form>
  );
}
