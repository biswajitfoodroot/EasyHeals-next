"use client";

import { useState } from "react";

import type { MtContent } from "@/lib/medical-tourism/content";
import { MT_RESTRICTED_TREATMENTS, normaliseMtPhone } from "@/lib/medical-tourism/options";

import { useMt, type ContactChannel } from "./MtProvider";

type SendState = { step: "form" } | { step: "sending" } | { step: "sent"; ref: string };

/** Posts a form to one of the public medical tourism APIs and tracks its progress. */
function useSend(url: string, errors: { error: string; rateLimited: string }) {
  const [state, setState] = useState<SendState>({ step: "form" });
  const [error, setError] = useState("");

  async function send(body: Record<string, unknown>): Promise<boolean> {
    setState({ step: "sending" });
    setError("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const json = (await response.json().catch(() => null)) as { data?: { ref?: string } } | null;
      if (response.ok && json?.data?.ref) {
        setState({ step: "sent", ref: json.data.ref });
        return true;
      }
      setError(response.status === 429 ? errors.rateLimited : errors.error);
    } catch {
      setError(errors.error);
    }
    setState({ step: "form" });
    return false;
  }

  return { state, error, send };
}

/**
 * Hidden from people; automated form fillers tend to complete it. Its name means
 * nothing to a browser, and read-only fields are skipped by autofill.
 */
function Honeypot() {
  return (
    <input className="hp-field" type="text" name="eh_hp" readOnly tabIndex={-1} autoComplete="off" aria-hidden="true" data-1p-ignore data-lpignore="true" />
  );
}

const honeypotValue = (form: HTMLFormElement) => (form.elements.namedItem("eh_hp") as HTMLInputElement | null)?.value ?? "";

type ContactContent = Pick<MtContent, "dialogs" | "treatments" | "countries" | "otherCountry" | "services">;

/** Second step of the enquiry: how to be contacted, support needed and consent. */
export function ContactStep({ content, whatsappNumber }: { content: ContactContent; whatsappNumber: string }) {
  const { draft, updateDraft, resetDraft, closeDialog, attribution, language } = useMt();
  const text = content.dialogs.contactStep;
  const { state, error, send } = useSend("/api/public/medicaltourism/enquiry", text);
  const country = content.countries.find((entry) => entry.id === draft.country)?.name ?? content.otherCountry;
  const treatment = content.treatments.items.find((entry) => entry.id === draft.treatment)?.title
    ?? (draft.treatment === "other" ? content.treatments.other : content.treatments.notSure);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  function toggleNeed(id: string, checked: boolean) {
    updateDraft({ needs: checked ? [...draft.needs, id] : draft.needs.filter((need) => need !== id) });
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sent = await send({
      ...draft,
      // only the id travels; the server looks the name up itself
      hospitalId: draft.hospital?.id,
      preferredTime: draft.channel === "callback" ? draft.time : "",
      email: draft.channel === "email" ? draft.email : "",
      timeZone,
      language,
      website: honeypotValue(event.currentTarget),
      ...attribution(),
    });
    if (sent) resetDraft();
  }

  if (state.step === "sent") {
    return (
      <div className="dialog-content" role="status">
        <h3>{text.successTitle}</h3>
        <p>{text.reference} <bdi className="reference" dir="ltr">{state.ref}</bdi></p>
        <p>{text.successText}</p>
        {whatsappNumber && <p>{text.whatsappPrompt}</p>}
        <p className="safety-note">{text.safety}</p>
        <div className="dialog-actions">
          {whatsappNumber && (
            // the message holds the reference only, never health or contact details
            <a className="button" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`${text.whatsappMessage} ${state.ref}`)}`} target="_blank" rel="noopener noreferrer">
              {text.whatsappButton} <span aria-hidden="true">↗</span>
            </a>
          )}
          <button className={whatsappNumber ? "button button-ghost" : "button"} type="button" onClick={closeDialog}>{text.done}</button>
        </div>
      </div>
    );
  }

  return (
    <form className="dialog-form" onSubmit={(event) => void submit(event)}>
      <p className="dialog-summary">
        {country} · {treatment}
        {draft.hospital ? ` · ${draft.hospital.name}` : ""}
        {MT_RESTRICTED_TREATMENTS.includes(draft.treatment) ? ` · ${text.restricted}` : ""}
      </p>
      <label>
        {text.name}
        <input type="text" autoComplete="name" required maxLength={120} value={draft.name} onChange={(e) => updateDraft({ name: e.target.value })} />
      </label>
      <label>
        {text.preference}
        <select value={draft.channel} onChange={(e) => updateDraft({ channel: e.target.value as ContactChannel })}>
          {(Object.keys(text.channels) as ContactChannel[]).map((channel) => (
            <option key={channel} value={channel}>{text.channels[channel]}</option>
          ))}
        </select>
      </label>
      {draft.channel === "callback" && (
        <label>
          {text.time}
          <input type="time" value={draft.time} onChange={(e) => updateDraft({ time: e.target.value })} />
          <small>{timeZone.replaceAll("_", " ")}</small>
        </label>
      )}
      {draft.channel === "email" && (
        <label>
          {text.email}
          <input type="email" autoComplete="email" dir="ltr" required maxLength={200} value={draft.email} onChange={(e) => updateDraft({ email: e.target.value })} />
        </label>
      )}
      <fieldset className="needs">
        <legend>{text.needs}</legend>
        {content.services.items.map((service) => (
          <label key={service.id} className="check-field">
            <input type="checkbox" checked={draft.needs.includes(service.id)} onChange={(e) => toggleNeed(service.id, e.target.checked)} />
            {service.title}
          </label>
        ))}
      </fieldset>
      <Honeypot />
      <label className="check-field">
        <input type="checkbox" required checked={draft.consent} onChange={(e) => updateDraft({ consent: e.target.checked })} />
        <span>{text.consent} <a className="text-link" href="/privacy" target="_blank" rel="noopener">{text.privacy}</a></span>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button" type="submit" disabled={state.step === "sending"}>
        {state.step === "sending" ? text.sending : text.submit}
      </button>
      <p className="footnote">{text.reply}</p>
    </form>
  );
}

export function PartnerRequestForm({
  text,
  countries,
  otherCountry,
}: {
  text: MtContent["partnerRequest"];
  countries: MtContent["countries"];
  otherCountry: string;
}) {
  const { draft, closeDialog } = useMt();
  const { state, error, send } = useSend("/api/public/medicaltourism/partner-request", text);
  const [form, setForm] = useState({
    name: "", organisation: "", countryId: draft.country, city: "", languages: "", phone: "", email: "", message: "", consent: false,
  });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  if (state.step === "sent") {
    return (
      <div className="dialog-content" role="status">
        <h3>{text.successTitle}</h3>
        <p>{text.reference} <bdi className="reference" dir="ltr">{state.ref}</bdi></p>
        <p>{text.successText}</p>
        <button className="button" type="button" onClick={closeDialog}>{text.done}</button>
      </div>
    );
  }

  return (
    <form
      className="dialog-form"
      onSubmit={(event) => {
        event.preventDefault();
        const phoneField = event.currentTarget.elements.namedItem("phone") as HTMLInputElement;
        if (!normalised(form.phone)) {
          phoneField.setCustomValidity(text.phoneError);
          phoneField.reportValidity();
          return;
        }
        void send({ ...form, website: honeypotValue(event.currentTarget) });
      }}
    >
      <p>{text.intro}</p>
      <label>{text.name}<input type="text" required maxLength={120} autoComplete="name" value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label>{text.organisation}<input type="text" maxLength={160} autoComplete="organization" value={form.organisation} onChange={(e) => set({ organisation: e.target.value })} /></label>
      <label>
        {text.country}
        <select required value={form.countryId} onChange={(e) => set({ countryId: e.target.value })}>
          <option value="">{text.selectCountry}</option>
          {countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
          <option value="other">{otherCountry}</option>
        </select>
      </label>
      <label>{text.city}<input type="text" required maxLength={80} value={form.city} onChange={(e) => set({ city: e.target.value })} /></label>
      <label>{text.languages}<input type="text" required maxLength={160} value={form.languages} onChange={(e) => set({ languages: e.target.value })} /></label>
      <label>
        {text.phone}
        <input
          name="phone" type="tel" dir="ltr" required maxLength={24} placeholder={text.phonePlaceholder} value={form.phone}
          onChange={(e) => { e.target.setCustomValidity(""); set({ phone: e.target.value }); }}
        />
      </label>
      <label>{text.email}<input type="email" dir="ltr" maxLength={200} autoComplete="email" value={form.email} onChange={(e) => set({ email: e.target.value })} /></label>
      <label>{text.message}<textarea rows={3} maxLength={1000} value={form.message} onChange={(e) => set({ message: e.target.value })} /></label>
      <Honeypot />
      <label className="check-field">
        <input type="checkbox" required checked={form.consent} onChange={(e) => set({ consent: e.target.checked })} />
        <span>{text.consent} <a className="text-link" href="/privacy" target="_blank" rel="noopener">{text.privacy}</a></span>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button" type="submit" disabled={state.step === "sending"}>
        {state.step === "sending" ? text.sending : text.submit}
      </button>
    </form>
  );
}

const normalised = (phone: string) => normaliseMtPhone(phone) !== null;
