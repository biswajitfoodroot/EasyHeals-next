"use client";

import type { MtContent } from "@/lib/medical-tourism/content";

import { MT_PHONE_CODE_REQUIRED } from "@/lib/medical-tourism/verification";

import { useEffect } from "react";

import { useMt } from "./MtProvider";
import { useOpenWhatsApp } from "./MtWhatsApp";

/** International number: "+", country code, 7–15 digits in total. */
const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/;

type FormContent = Pick<MtContent, "enquiry" | "countries" | "otherCountry" | "treatments">;

/**
 * The first step of every enquiry: country, treatment and phone. The page's
 * "Tell us what you need" form and the hospital popup both use it, then continue
 * to the same contact step.
 */
export function EnquiryFields({ content, idPrefix = "", className, withWhatsapp = false, whatsappNumber = "", whatsappMessage = "" }: { content: FormContent; idPrefix?: string; className?: string; withWhatsapp?: boolean; whatsappNumber?: string; whatsappMessage?: string }) {
  const { draft, updateDraft, openDialog, language } = useMt();
  const openWhatsApp = useOpenWhatsApp(whatsappNumber, whatsappMessage);

  // Bengali readers are mostly in Bangladesh: start with that country and its +880 code, only while the visitor has typed nothing
  useEffect(() => {
    if (language === "bn" && !draft.country && !draft.phone) updateDraft({ country: "bangladesh", phone: "+880" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);
  const text = content.enquiry;
  const helpId = `${idPrefix}enquiry-help`;

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = event.currentTarget.elements.namedItem("phone") as HTMLInputElement;
    if (!PHONE_PATTERN.test(draft.phone.trim().replace(/[ ().-]/g, ""))) {
      field.setCustomValidity(text.phoneError);
      field.reportValidity();
      return;
    }
    openDialog({ type: "contactStep" });
  }

  return (
    <>
      <form className={className} onSubmit={submit}>
        <label>
          {text.country}
          <select id={`${idPrefix}country-field`} name="country" required value={draft.country} onChange={(e) => updateDraft({ country: e.target.value })}>
            <option value="">{text.selectCountry}</option>
            {content.countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
            <option value="other">{content.otherCountry}</option>
          </select>
        </label>
        <label>
          {text.treatment}
          <select name="treatment" required value={draft.treatment} onChange={(e) => updateDraft({ treatment: e.target.value })}>
            <option value="">{text.selectTreatment}</option>
            {content.treatments.items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            <option value="other">{content.treatments.other}</option>
            <option value="not-sure">{content.treatments.notSure}</option>
          </select>
        </label>
        <label>
          {text.phone}
          <input
            id={`${idPrefix}phone-field`}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            required
            maxLength={24}
            placeholder={text.phonePlaceholder}
            aria-describedby={helpId}
            value={draft.phone}
            onChange={(e) => {
              e.target.setCustomValidity("");
              updateDraft({ phone: e.target.value });
            }}
          />
        </label>
        <div className="form-actions">
          <button className="button form-submit" type="submit">
            {text.submit} <span className="mt-arrow" aria-hidden="true">→</span>
          </button>
          {withWhatsapp && (
            // brand name, not translated
            <button className="button button-ghost form-submit" type="button" onClick={openWhatsApp}>
              <span className="chat-icon" aria-hidden="true" /> WhatsApp
            </button>
          )}
        </div>
      </form>
      <p className="form-note" id={helpId}>{text.note}</p>
    </>
  );
}

/** "Step 2 of 3 · About you" with a progress bar, shared by the popup steps. */
export function StepLabel({ step, text }: { step: 1 | 2 | 3; text: Pick<MtContent["enquiry"], "step" | "stepNeed" | "stepDetails" | "stepConfirm"> }) {
  const total = MT_PHONE_CODE_REQUIRED ? 3 : 2;
  const name = [text.stepNeed, text.stepDetails, text.stepConfirm][step - 1];
  return (
    <div className="step-label">
      <p>{text.step.replace("{n}", String(step)).replace("{total}", String(total))} · <strong>{name}</strong></p>
      <div className="step-bar" role="presentation"><span style={{ inlineSize: `${(step / total) * 100}%` }} /></div>
    </div>
  );
}

export function MtEnquiryForm({ content, whatsappNumber, whatsappMessage }: { content: FormContent; whatsappNumber: string; whatsappMessage: string }) {
  const { draft, updateDraft } = useMt();
  const text = content.enquiry;

  return (
    <section className="enquiry" id="enquiry" aria-labelledby="enquiry-title" data-mt-primary-action>
      <div className="form-heading">
        <h2 id="enquiry-title">{text.title}</h2>
        <p>{text.subtitle}</p>
      </div>
      {draft.hospital && (
        <p className="enquiry-hospital">
          <span>{text.forHospital} <strong>{draft.hospital.name}</strong></span>
          <button className="text-link" type="button" onClick={() => updateDraft({ hospital: null })}>{text.clearHospital}</button>
        </p>
      )}
      <EnquiryFields content={content} withWhatsapp whatsappNumber={whatsappNumber} whatsappMessage={whatsappMessage} />
    </section>
  );
}

/** Popup body for "Enquire about this hospital": the same fields, stacked. */
export function HospitalEnquiry({ content }: { content: FormContent }) {
  return (
    <div className="dialog-content">
      <StepLabel step={1} text={content.enquiry} />
      <p>{content.enquiry.dialogIntro}</p>
      <EnquiryFields content={content} idPrefix="dialog-" className="dialog-form dialog-form-flush" />
      <ul className="trust-points">
        {content.enquiry.trust.map((point) => (
          <li key={point.title}><span aria-hidden="true">✓</span><span><strong>{point.title}</strong> {point.text}</span></li>
        ))}
      </ul>
    </div>
  );
}
