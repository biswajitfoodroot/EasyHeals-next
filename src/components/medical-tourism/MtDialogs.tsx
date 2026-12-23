"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import { treatmentSlug } from "@/lib/medical-tourism/articles";
import type { MtContent } from "@/lib/medical-tourism/content";
import type { LocalPartner } from "@/lib/medical-tourism/partners";

import { trackWhatsAppClick } from "@/components/GoogleTag";

import { HospitalEnquiry } from "./MtEnquiryForm";
import { ContactStep, PartnerRequestForm } from "./MtForms";
import { MtPartners } from "./MtPartners";
import { useMt } from "./MtProvider";

type DialogContent = Pick<MtContent, "dialogs" | "treatments" | "visa" | "countries" | "otherCountry" | "services" | "partners" | "partnerRequest" | "enquiry">;

/** One native <dialog> whose contents follow the current dialog state. */
export function MtDialogs({
  content,
  visaPortalUrl,
  whatsappNumber,
  partners,
  links,
}: {
  content: DialogContent;
  visaPortalUrl: string;
  whatsappNumber: string;
  partners: LocalPartner[];
  links: Record<string, string>;
}) {
  const { dialog, closeDialog, draft } = useMt();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (dialog && !element.open) element.showModal();
    if (!dialog && element.open) element.close();
  }, [dialog]);

  let title = "";
  let body: React.ReactNode = null;

  if (dialog?.type === "enquiry") {
    title = draft.hospital ? content.enquiry.dialogTitle.replace("{hospital}", draft.hospital.name) : content.enquiry.title;
    body = <HospitalEnquiry content={content} />;
  } else if (dialog?.type === "contactStep") {
    title = content.dialogs.contactStep.title;
    body = <ContactStep content={content} whatsappNumber={whatsappNumber} />;
  } else if (dialog?.type === "contact") {
    const whatsapp = dialog.channel === "whatsapp";
    title = whatsapp ? content.dialogs.contact.whatsappTitle : content.dialogs.contact.callbackTitle;
    body = <ContactChoice text={content.dialogs.contact} whatsapp={whatsapp} whatsappNumber={whatsappNumber} />;
  } else if (dialog?.type === "treatment") {
    const item = content.treatments.items.find((entry) => entry.id === dialog.id);
    if (item) {
      title = item.title;
      body = <TreatmentGuide item={item} text={content.treatments} href={links[treatmentSlug(item.id) ?? ""]} />;
    }
  } else if (dialog?.type === "partners") {
    title = content.partners.title;
    body = (
      <MtPartners
        key={dialog.countryId ?? "all"}
        text={content.partners}
        countries={content.countries}
        partners={partners}
        initialCountryId={dialog.countryId}
      />
    );
  } else if (dialog?.type === "partnerRequest") {
    title = content.partnerRequest.title;
    body = <PartnerRequestForm text={content.partnerRequest} countries={content.countries} otherCountry={content.otherCountry} />;
  } else if (dialog?.type === "visa") {
    const country = content.countries.find((entry) => entry.id === dialog.countryId);
    title = content.visa.title;
    body = (
      <div className="dialog-content">
        <p>{content.visa.context} {country?.name}. {content.visa.contextEnd}</p>
        <ul className="check-list">
          {content.visa.items.map((item) => <li key={item}>{item}</li>)}
        </ul>
        <a className="text-link" href={visaPortalUrl} target="_blank" rel="noopener noreferrer">
          {content.visa.portal} <span aria-hidden="true">↗</span>
        </a>
      </div>
    );
  }

  return (
    // "sheet" slides from the bottom on phones and keeps its title bar while scrolling
    <dialog ref={ref} className={dialog?.type === "partners" || dialog?.type === "partnerRequest" || dialog?.type === "enquiry" || dialog?.type === "contactStep" ? "sheet" : undefined} aria-labelledby="mt-dialog-title" onClose={closeDialog}>
      {dialog && (
        <>
          <div className="dialog-head">
            <h2 id="mt-dialog-title">{title}</h2>
            <button className="close" type="button" onClick={closeDialog} aria-label={content.dialogs.close}>×</button>
          </div>
          {body}
        </>
      )}
    </dialog>
  );
}

function TreatmentGuide({ item, text, href }: { item: MtContent["treatments"]["items"][number]; text: MtContent["treatments"]; href?: string }) {
  const { goToEnquiry, closeDialog } = useMt();
  return (
    <div className="dialog-content">
      <p>{item.guide}</p>
      <h3>{text.guideTitle}</h3>
      <ul className="check-list">
        {item.questions.map((question) => <li key={question}>{question}</li>)}
      </ul>
      {href && <Link className="text-link" href={href} onClick={closeDialog}>{text.guideLink} <span className="mt-arrow" aria-hidden="true">→</span></Link>}
      <button className="button" type="button" onClick={() => goToEnquiry({ treatment: item.id })}>
        {text.continue} <span className="mt-arrow" aria-hidden="true">→</span>
      </button>
    </div>
  );
}

function ContactChoice({ text, whatsapp, whatsappNumber }: { text: MtContent["dialogs"]["contact"]; whatsapp: boolean; whatsappNumber: string }) {
  const { goToEnquiry, attribution } = useMt();
  const [copied, setCopied] = useState(false);
  const connected = whatsappNumber.length > 0;
  // the page and campaign tag show where the chat started; no health details are added
  const { landingPath, utmCampaign } = attribution();
  const tag = [landingPath, utmCampaign].filter(Boolean).join(" · ");
  const message = tag ? `${text.message} [${tag}]` : text.message;

  return (
    <div className="dialog-content">
      <p>{!whatsapp ? text.callbackText : connected ? text.whatsappText : text.whatsappUnavailable}</p>
      {whatsapp && <p className="dialog-summary">{message}</p>}
      <div className="dialog-actions">
        {whatsapp && connected && (
          <a className="button" onClick={trackWhatsAppClick} href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
            {text.open} <span aria-hidden="true">↗</span>
          </a>
        )}
        {whatsapp && (
          <button
            className="button button-ghost"
            type="button"
            onClick={() => void navigator.clipboard?.writeText(message).then(() => setCopied(true))}
          >
            {copied ? "✓ " : ""}{text.copy}
          </button>
        )}
        <button
          className={whatsapp && connected ? "button button-ghost" : "button"}
          type="button"
          onClick={() => goToEnquiry({ channel: whatsapp ? "whatsapp" : "callback" })}
        >
          {text.useForm} <span className="mt-arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );
}
