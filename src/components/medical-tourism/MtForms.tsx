"use client";

import { useEffect, useState } from "react";

import type { MtContent } from "@/lib/medical-tourism/content";
import { MT_RESTRICTED_TREATMENTS, normaliseMtPhone } from "@/lib/medical-tourism/options";
import { MT_PHONE_CODE_REQUIRED } from "@/lib/medical-tourism/verification";
import { MT_UPLOAD_ACCEPT, MT_UPLOAD_MAX_BYTES, MT_UPLOAD_MAX_FILES } from "@/lib/medical-tourism/uploads";

import { trackEnquiryConversion, trackWhatsAppClick } from "@/components/GoogleTag";
import { clickContext } from "@/lib/attribution";
import { trackMetaLead } from "@/components/MetaPixel";
import { trackSiteEvent } from "@/lib/analytics-events";

import { StepLabel } from "./MtEnquiryForm";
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

type ContactContent = Pick<MtContent, "dialogs" | "treatments" | "countries" | "otherCountry" | "services" | "enquiry">;

type Phase = "details" | "codeSending" | "verify" | "checking" | "sending" | "sent";
type Attached = { key: string; file: File };

async function postJson(url: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; error: string }> {
  try {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    const json = (await response.json().catch(() => null)) as { data?: Record<string, unknown>; error?: string } | null;
    return { ok: response.ok, status: response.status, data: json?.data ?? null, error: json?.error ?? "" };
  } catch {
    return { ok: false, status: 0, data: null, error: "" };
  }
}

/**
 * Steps 2 and 3 of the enquiry: details with optional prescription files, then a WhatsApp code that
 * proves the number is the patient's. The enquiry is sent (and so reaches the CRM) only after that code is confirmed.
 */
export function ContactStep({ content, whatsappNumber }: { content: ContactContent; whatsappNumber: string }) {
  const { draft, updateDraft, resetDraft, closeDialog, attribution, language } = useMt();
  const text = content.dialogs.contactStep;
  const [phase, setPhase] = useState<Phase>("details");
  const [error, setError] = useState("");
  const [files, setFiles] = useState<Attached[]>([]);
  const [code, setCode] = useState("");
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [result, setResult] = useState<{ ref: string; filesMissed: boolean } | null>(null);
  const country = content.countries.find((entry) => entry.id === draft.country)?.name ?? content.otherCountry;
  const treatment = content.treatments.items.find((entry) => entry.id === draft.treatment)?.title
    ?? (draft.treatment === "other" ? content.treatments.other : content.treatments.notSure);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // the "send a new code" button waits 30 seconds after each code
  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = window.setTimeout(() => setWaitSeconds((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [waitSeconds]);

  function toggleNeed(id: string, checked: boolean) {
    updateDraft({ needs: checked ? [...draft.needs, id] : draft.needs.filter((need) => need !== id) });
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    setError("");
    const next = [...files];
    for (const file of Array.from(list)) {
      if (next.length >= MT_UPLOAD_MAX_FILES) { setError(text.upload.tooMany); break; }
      if (file.size > MT_UPLOAD_MAX_BYTES) { setError(text.upload.tooBig); continue; }
      if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name)) { setError(text.upload.wrongType); continue; }
      next.push({ key: `${file.name}-${file.size}-${file.lastModified}`, file });
    }
    setFiles(next);
  }

  async function sendCode(): Promise<boolean> {
    setError("");
    setPhase("codeSending");
    const reply = await postJson("/api/public/medicaltourism/verify/send", { phone: draft.phone });
    if (!reply.ok) {
      setError(reply.error || text.verify.unavailable);
      setPhase(phase === "verify" || phase === "checking" ? "verify" : "details");
      return false;
    }
    setCode("");
    setWaitSeconds(30);
    setPhase("verify");
    return true;
  }

  // no code: the lead is still captured and marked as not confirmed. Files go up only while the code step is switched off.
  async function sendWithoutCode(form: HTMLFormElement | null) {
    setError("");
    setPhase("sending");
    const fileIds: string[] = [];
    let filesMissed = files.length > 0;
    if (!MT_PHONE_CODE_REQUIRED && files.length > 0) {
      filesMissed = false;
      for (const { file } of files) {
        const body = new FormData();
        body.append("file", file);
        body.append("phone", draft.phone);
        try {
          const response = await fetch("/api/public/medicaltourism/upload", { method: "POST", body, cache: "no-store" });
          const json = (await response.json().catch(() => null)) as { data?: { id?: string } } | null;
          if (response.ok && json?.data?.id) fileIds.push(json.data.id);
          else filesMissed = true;
        } catch {
          filesMissed = true;
        }
      }
    }
    const sent = await postJson("/api/public/medicaltourism/enquiry", {
      ...draft,
      hospitalId: draft.hospital?.id,
      preferredTime: draft.channel === "callback" ? draft.time : "",
      email: draft.channel === "email" ? draft.email : "",
      timeZone,
      language,
      unverified: true,
      fileIds,
      website: form ? honeypotValue(form) : "",
      ...attribution(),
      context: clickContext(attribution()),
    });
    const ref = typeof sent.data?.ref === "string" ? sent.data.ref : "";
    if (!sent.ok || !ref) {
      setError(sent.status === 429 ? text.rateLimited : sent.error || text.error);
      setPhase(MT_PHONE_CODE_REQUIRED ? "verify" : "details");
      return;
    }
    // while the code step is off, every captured enquiry counts as an ad conversion
    if (!MT_PHONE_CODE_REQUIRED) {
      trackEnquiryConversion();
      trackMetaLead();
      trackSiteEvent("mt_enquiry_submit");
    }
    setResult({ ref, filesMissed });
    setPhase("sent");
    resetDraft();
  }

  async function confirmAndSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // read now: the event target is gone after the first await
    const form = event.currentTarget;
    setError("");
    setPhase("checking");
    const checked = await postJson("/api/public/medicaltourism/verify/check", { phone: draft.phone, code: code.trim() });
    const token = typeof checked.data?.token === "string" ? checked.data.token : "";
    if (!checked.ok || !token) {
      setError(checked.error || text.verify.wrongCode);
      setPhase("verify");
      return;
    }

    setPhase("sending");
    // files go up now that the number is confirmed; a file that fails never blocks the enquiry
    const fileIds: string[] = [];
    let filesMissed = false;
    for (const { file } of files) {
      const body = new FormData();
      body.append("file", file);
      body.append("phone", draft.phone);
      body.append("token", token);
      try {
        const response = await fetch("/api/public/medicaltourism/upload", { method: "POST", body, cache: "no-store" });
        const json = (await response.json().catch(() => null)) as { data?: { id?: string } } | null;
        if (response.ok && json?.data?.id) fileIds.push(json.data.id);
        else filesMissed = true;
      } catch {
        filesMissed = true;
      }
    }

    const sent = await postJson("/api/public/medicaltourism/enquiry", {
      ...draft,
      // only the id travels; the server looks the name up itself
      hospitalId: draft.hospital?.id,
      preferredTime: draft.channel === "callback" ? draft.time : "",
      email: draft.channel === "email" ? draft.email : "",
      timeZone,
      language,
      verifyToken: token,
      fileIds,
      website: honeypotValue(form),
      ...attribution(),
      context: clickContext(attribution()),
    });
    const ref = typeof sent.data?.ref === "string" ? sent.data.ref : "";
    if (!sent.ok || !ref) {
      setError(sent.status === 429 ? text.rateLimited : sent.error || text.error);
      setPhase("verify");
      return;
    }
    // a confirmed WhatsApp number counts as an ad conversion; unconfirmed leads are captured but not counted
    trackEnquiryConversion();
    trackMetaLead();
    trackSiteEvent("mt_enquiry_submit");
    setResult({ ref, filesMissed });
    setPhase("sent");
    resetDraft();
  }

  if (phase === "sent" && result) {
    return (
      <div className="dialog-content" role="status">
        <h3>{text.successTitle}</h3>
        <p>{text.reference} <bdi className="reference" dir="ltr">{result.ref}</bdi></p>
        <p>{text.successText}</p>
        {result.filesMissed && <p className="form-error">{text.upload.notSent}</p>}
        {whatsappNumber && <p>{text.whatsappPrompt}</p>}
        <p className="safety-note">{text.safety}</p>
        <div className="dialog-actions">
          {whatsappNumber && (
            // the message holds the reference only, never health or contact details
            <a className="button" onClick={trackWhatsAppClick} href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`${text.whatsappMessage} ${result.ref}`)}`} target="_blank" rel="noopener noreferrer">
              {text.whatsappButton} <span aria-hidden="true">↗</span>
            </a>
          )}
          <button className={whatsappNumber ? "button button-ghost" : "button"} type="button" onClick={closeDialog}>{text.done}</button>
        </div>
      </div>
    );
  }

  const busy = phase === "codeSending" || phase === "checking" || phase === "sending";

  if (phase === "verify" || phase === "checking" || (phase === "sending" && MT_PHONE_CODE_REQUIRED)) {
    return (
      <form className="dialog-form" onSubmit={(event) => void confirmAndSend(event)}>
        <StepLabel step={3} text={content.enquiry} />
        <h3>{text.verify.title}</h3>
        <p>{text.verify.intro.replace("{phone}", draft.phone)}</p>
        <label className="code-field">
          <span className="visually-hidden">{text.verify.code}</span>
          <input
            type="text" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" dir="ltr" required autoFocus
            placeholder="······" aria-label={text.verify.code} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <Honeypot />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button" type="submit" disabled={busy || code.length !== 6}>
          {phase === "checking" ? text.verify.checking : phase === "sending" ? text.sending : text.verify.confirm}
        </button>
        <div className="dialog-actions split">
          <button className="text-link" type="button" disabled={busy || waitSeconds > 0} onClick={() => void sendCode()}>
            {waitSeconds > 0 ? text.verify.resendWait.replace("{s}", String(waitSeconds)) : text.verify.resend}
          </button>
          <button className="text-link" type="button" disabled={busy} onClick={() => { setError(""); setPhase("details"); }}>{text.verify.change}</button>
        </div>
        <p className="footnote">{text.verify.noCode}</p>
        <div className="skip-code">
          <p className="footnote">{text.verify.skipHint}</p>
          <button className="button button-ghost" type="button" disabled={busy} onClick={(e) => void sendWithoutCode(e.currentTarget.form)}>{text.verify.skip}</button>
        </div>
      </form>
    );
  }

  return (
    <form
      className="dialog-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (MT_PHONE_CODE_REQUIRED) void sendCode();
        else void sendWithoutCode(event.currentTarget);
      }}
    >
      <StepLabel step={2} text={content.enquiry} />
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
        {content.enquiry.phone}
        <input
          type="tel" inputMode="tel" autoComplete="tel" dir="ltr" required maxLength={24} placeholder={content.enquiry.phonePlaceholder} value={draft.phone}
          onChange={(e) => {
            e.target.setCustomValidity(normaliseMtPhone(e.target.value) ? "" : content.enquiry.phoneError);
            updateDraft({ phone: e.target.value });
          }}
        />
      </label>
      <Honeypot />
      <p className="footnote">{text.freeNote}</p>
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
      <details className="more-details">
      <summary>{text.moreDetails}</summary>
      <label>
        {text.message}
        <textarea rows={3} maxLength={1000} placeholder={text.messagePlaceholder} value={draft.message} onChange={(e) => updateDraft({ message: e.target.value })} />
        <small>{text.messageHint}</small>
      </label>
      <fieldset className="upload-box">
        <legend>{text.upload.title}</legend>
        <small>{text.upload.hint}</small>
        {files.length > 0 && (
          <ul className="file-list">
            {files.map((item) => (
              <li key={item.key}>
                <span>{item.file.name}</span>
                <button type="button" onClick={() => setFiles(files.filter((other) => other.key !== item.key))}>{text.upload.remove}</button>
              </li>
            ))}
          </ul>
        )}
        {files.length < MT_UPLOAD_MAX_FILES && (
          <label className="button button-ghost">
            {text.upload.choose}
            <input type="file" multiple accept={MT_UPLOAD_ACCEPT} onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </label>
        )}
      </fieldset>
      <fieldset className="needs">
        <legend>{text.needs}</legend>
        {content.services.items.map((service) => (
          <label key={service.id} className="check-field">
            <input type="checkbox" checked={draft.needs.includes(service.id)} onChange={(e) => toggleNeed(service.id, e.target.checked)} />
            {service.title}
          </label>
        ))}
      </fieldset>
      </details>
      <label className="check-field">
        <input type="checkbox" required checked={draft.consent} onChange={(e) => updateDraft({ consent: e.target.checked })} />
        <span>{text.consent} <a className="text-link" href="/privacy" target="_blank" rel="noopener">{text.privacy}</a></span>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {error && MT_PHONE_CODE_REQUIRED && (
        <button className="button button-ghost" type="button" disabled={busy} onClick={(e) => void sendWithoutCode(e.currentTarget.form)}>{text.verify.skip}</button>
      )}
      <button className="button" type="submit" disabled={busy}>
        {phase === "sending" ? text.sending : phase === "codeSending" ? text.verify.sendingCode : MT_PHONE_CODE_REQUIRED ? text.next : text.submit} <span className="mt-arrow" aria-hidden="true">→</span>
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
