"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { trackEnquiryConversion, trackWhatsAppClick } from "@/components/GoogleTag";
import { trackMetaLead } from "@/components/MetaPixel";
import { useTranslations } from "@/i18n/LocaleContext";
import { COUNTRIES, composePhone, findCountry, INDIA, type Country } from "@/lib/countries";
import { trackSiteEvent } from "@/lib/analytics-events";
import { sendEnquiry, uploadEnquiryFile } from "@/lib/enquiry-client";
import { MT_UPLOAD_ACCEPT, MT_UPLOAD_MAX_BYTES } from "@/lib/medical-tourism/uploads";
import { VISA_GENDERS, VISA_MAX_ATTENDANTS, VISA_MAX_FILES, VISA_RELATIONSHIPS, type VisaFileKind } from "@/lib/medical-tourism/visa-request";

const field = "w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:ring-2 focus:border-[#1B8A4A] focus:ring-[#1B8A4A]";
const label = "mb-1 block text-sm font-semibold text-slate-700";
const heading = "font-display text-base font-bold text-[#136836]";

const FOREIGN = COUNTRIES.filter((country) => country.code !== INDIA.code);

type Person = { givenName: string; surname: string; passportNo: string; dateOfBirth: string; relationship: string };
const blankPerson = (): Person => ({ givenName: "", surname: "", passportNo: "", dateOfBirth: "", relationship: "" });
type Picked = { key: string; file: File; kind: VisaFileKind };

type Props = {
  doctorName?: string;
  hospitalId?: string;
  hospitalName?: string;
  /** shown inside the booking popup rather than on its own page */
  onClose?: () => void;
  /** the page shows its own heading */
  hideHeader?: boolean;
};

/**
 * Request for the free visa invitation letter, with passport details and documents. No sign-in.
 * Goes through the Medical Tourism enquiry, so it reaches the CRM with every visa field filled
 * (passport, attendants, hospital, travel date) and the files in the lead's Docs tab.
 */
export function VisaLetterForm({ doctorName, hospitalId, hospitalName, onClose, hideHeader }: Props) {
  const { t, locale } = useTranslations();
  const [country, setCountry] = useState<Country>(FOREIGN[0]);
  const [patient, setPatient] = useState<Person>(blankPerson());
  const [gender, setGender] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [hospital, setHospital] = useState(hospitalName ?? "");
  const [travelDate, setTravelDate] = useState("");
  const [attendants, setAttendants] = useState<Person[]>([]);
  const [files, setFiles] = useState<Picked[]>([]);
  const [consent, setConsent] = useState(true);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ ref: string; whatsapp: string; filesMissed: boolean } | null>(null);
  const touchedCountry = useRef(false);

  useEffect(() => {
    trackSiteEvent("guest_enquiry_open", { button: "visa" });
    fetch("/api/geo", { cache: "no-store" })
      .then((response) => response.json())
      .then((json: { country?: string | null }) => {
        const found = findCountry(json.country);
        if (found && found.code !== INDIA.code && !touchedCountry.current) setCountry(found);
      })
      .catch(() => undefined);
  }, []);

  const setPerson = (index: number, patch: Partial<Person>) => setAttendants((list) => list.map((p, i) => (i === index ? { ...p, ...patch } : p)));

  function addFiles(list: FileList | null, kind: VisaFileKind) {
    if (!list) return;
    setError("");
    const next = [...files];
    for (const file of Array.from(list)) {
      if (next.length >= VISA_MAX_FILES) { setError(t("vil.tooMany")); break; }
      if (file.size > MT_UPLOAD_MAX_BYTES) { setError(t("vil.tooBig")); continue; }
      if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name)) { setError(t("vil.wrongType")); continue; }
      next.push({ key: `${file.name}-${file.size}-${file.lastModified}`, file, kind });
    }
    setFiles(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const full = composePhone(country, phone);
    const named = attendants.filter((p) => p.givenName.trim() || p.passportNo.trim());
    // a passport number that is too short to be real is left out rather than refused
    const passportOf = (value: string) => (value.trim().length >= 5 ? value.trim() : "");
    // only a valid phone number (and the ticked agreement) is needed: everything else is optional
    if (!consent) return setError(t("vil.incomplete"));
    if (!full) return setError(t("guest.badPhone"));
    setBusy(true);
    setError("");
    const fileIds: string[] = [];
    let filesMissed = false;
    for (const { file, kind } of files) {
      const id = await uploadEnquiryFile(file, full, kind);
      if (id) fileIds.push(id);
      else filesMissed = true;
    }
    const result = await sendEnquiry({
      name: `${patient.givenName} ${patient.surname}`.trim(),
      country,
      phone,
      need: "visa_letter",
      doctorName,
      hospitalId,
      hospitalName: hospital.trim() || undefined,
      website,
      fileIds,
      visa: {
        patient: { givenName: patient.givenName, surname: patient.surname, passportNo: passportOf(patient.passportNo), dateOfBirth: patient.dateOfBirth, gender: gender as "male" | "female" | "other" | "" },
        attendants: named.map((p) => ({ givenName: p.givenName.trim() || "Attendant", surname: p.surname, passportNo: passportOf(p.passportNo), dateOfBirth: p.dateOfBirth, relationship: p.relationship as never })),
        hospitalName: hospital.trim(),
        travelDate,
        address: "",
      },
      note: email ? `Email: ${email.trim()}` : undefined,
    });
    setBusy(false);
    if (!result.ok) return setError(result.reason === "rate" ? t("enquiry.failed") : result.reason === "phone" ? t("guest.badPhone") : t("enquiry.failed"));
    trackEnquiryConversion();
    trackMetaLead();
    trackSiteEvent("guest_enquiry_submit", { button: "visa" });
    setDone({ ref: result.ref, whatsapp: result.whatsapp, filesMissed });
  }

  if (done) {
    const text = `Hello EasyHeals, I requested a visa letter (ref ${done.ref}).`;
    return (
      <div role="status" className="space-y-3 py-2 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700" aria-hidden="true">✓</div>
        <h3 className="text-lg font-bold text-slate-900">{t("enquiry.doneTitle")}</h3>
        <p className="text-sm text-slate-700">{t("vil.doneBody")}</p>
        <p className="text-sm font-semibold text-emerald-800">{t("guest.visaNote")}</p>
        {done.filesMissed && <p className="text-sm font-semibold text-amber-700">{t("vil.filesMissed")}</p>}
        <p className="text-sm font-semibold text-slate-600">{t("enquiry.reference")}: <span dir="ltr">{done.ref}</span></p>
        {done.whatsapp && (
          <a
            href={`https://wa.me/${done.whatsapp}?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => { trackWhatsAppClick(); trackSiteEvent("guest_whatsapp_click"); }}
            className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#25D366] px-4 py-3 font-semibold text-white"
          >
            {t("guest.whatsapp")}
          </a>
        )}
        {onClose && <button type="button" onClick={onClose} className="min-h-[44px] w-full text-sm text-slate-500">{t("common.close")}</button>}
      </div>
    );
  }

  const fileList = (kind: VisaFileKind) => files.filter((item) => item.kind === kind);
  const picker = (kind: VisaFileKind, title: string) => (
    <div>
      <p className={label}>{title}</p>
      <ul className="mb-2 space-y-1">
        {fileList(kind).map((item) => (
          <li key={item.key} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span className="truncate" dir="ltr">{item.file.name}</span>
            <button type="button" onClick={() => setFiles((list) => list.filter((x) => x.key !== item.key))} className="min-h-[44px] shrink-0 px-2 font-semibold text-red-700">{t("vil.remove")}</button>
          </li>
        ))}
      </ul>
      {files.length < VISA_MAX_FILES && (
        <label className="flex min-h-[48px] cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-slate-300 px-3 py-2 text-sm font-semibold text-emerald-700">
          {t("vil.attach")}
          <input type="file" multiple accept={MT_UPLOAD_ACCEPT} className="sr-only" onChange={(e) => { addFiles(e.target.files, kind); e.target.value = ""; }} />
        </label>
      )}
    </div>
  );

  const person = (value: Person, set: (patch: Partial<Person>) => void, id: string, attendant: boolean, part: "name" | "passport" | "all" = "all") => (
    <div className="space-y-3">
      {part !== "passport" && <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${id}-given`} className={label}>{t("vil.givenName")}</label>
          <input id={`${id}-given`} autoComplete={attendant ? "off" : "given-name"} maxLength={80} value={value.givenName} onChange={(e) => set({ givenName: e.target.value })} className={field} />
        </div>
        <div>
          <label htmlFor={`${id}-sur`} className={label}>{t("vil.surname")}</label>
          <input id={`${id}-sur`} autoComplete={attendant ? "off" : "family-name"} maxLength={80} value={value.surname} onChange={(e) => set({ surname: e.target.value })} className={field} />
        </div>
      </div>}
      {part !== "name" && <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${id}-pp`} className={label}>{t("vil.passportNo")}</label>
          <input id={`${id}-pp`} dir="ltr" autoComplete="off" maxLength={20} value={value.passportNo} onChange={(e) => set({ passportNo: e.target.value })} className={field} />
        </div>
        <div>
          <label htmlFor={`${id}-dob`} className={label}>{t("vil.dob")}</label>
          <input id={`${id}-dob`} type="date" max={new Date().toISOString().slice(0, 10)} value={value.dateOfBirth} onChange={(e) => set({ dateOfBirth: e.target.value })} className={field} />
        </div>
      </div>}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-5">
      {!hideHeader && (
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t("vil.title")}</h2>
          <p className="mt-1 text-sm text-slate-600">{t("vil.intro")}</p>
          <p className="mt-1 text-sm font-semibold text-emerald-800">{t("guest.visaNote")}</p>
        </div>
      )}

      <fieldset className="space-y-3">
        <legend className={heading}>{t("vil.patientHeading")}</legend>
        {person(patient, (patch) => setPatient((p) => ({ ...p, ...patch })), "vil-patient", false, "name")}
        <div>
          <label htmlFor="vil-country" className={label}>{t("guest.country")}</label>
          <select id="vil-country" value={country.code} onChange={(e) => { touchedCountry.current = true; setCountry(findCountry(e.target.value) ?? FOREIGN[0]); }} className={field}>
            {FOREIGN.map((item) => <option key={item.code} value={item.code}>{item.name} (+{item.dial})</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="vil-phone" className={label}>{t("guest.phone")} *</label>
          <div className="flex gap-2" dir="ltr">
            <span className="flex min-h-[48px] items-center rounded-lg border border-slate-300 bg-slate-50 px-3 text-base text-slate-700">+{country.dial}</span>
            <input id="vil-phone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />
          </div>
        </div>
      </fieldset>

      <details className="rounded-xl border border-[#d0e4d8] bg-[#f4fbf7] p-3" open={Boolean(hospitalName)}>
        <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-bold text-emerald-800">{t("vil.moreDetails")}</summary>
      <div className="mt-2 space-y-5">
      <fieldset className="space-y-3">
        <legend className={heading}>{t("vil.passportHeading")}</legend>
        {person(patient, (patch) => setPatient((p) => ({ ...p, ...patch })), "vil-patient", false, "passport")}
        <div>
          <label htmlFor="vil-gender" className={label}>{t("vil.gender")}</label>
          <select id="vil-gender" value={gender} onChange={(e) => setGender(e.target.value)} className={field}>
            <option value="">—</option>
            {VISA_GENDERS.map((value) => <option key={value} value={value}>{t(`vil.${value}`)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="vil-email" className={label}>{t("vil.email")}</label>
          <input id="vil-email" type="email" dir="ltr" autoComplete="email" maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className={heading}>{t("vil.hospitalHeading")}</legend>
        <div>
          <label htmlFor="vil-hospital" className={label}>{t("vil.hospital")}</label>
          <input id="vil-hospital" maxLength={160} value={hospital} onChange={(e) => setHospital(e.target.value)} className={field} />
          <p className="mt-1 text-xs text-slate-500">{t("vil.hospitalHint")}</p>
        </div>
        <div>
          <label htmlFor="vil-travel" className={label}>{t("vil.travelDate")}</label>
          <input id="vil-travel" type="date" min={new Date().toISOString().slice(0, 10)} value={travelDate} onChange={(e) => setTravelDate(e.target.value)} className={field} />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={heading}>{t("vil.attendantsHeading")}</legend>
        {attendants.map((p, index) => (
          <div key={index} className="space-y-3 rounded-xl border border-slate-200 p-3">
            {person(p, (patch) => setPerson(index, patch), `vil-att-${index}`, true)}
            <div>
              <label htmlFor={`vil-att-${index}-rel`} className={label}>{t("vil.relationship")}</label>
              <select id={`vil-att-${index}-rel`} value={p.relationship} onChange={(e) => setPerson(index, { relationship: e.target.value })} className={field}>
                <option value="">—</option>
                {VISA_RELATIONSHIPS.map((value) => <option key={value} value={value}>{t(`vil.${value}`)}</option>)}
              </select>
            </div>
            <button type="button" onClick={() => setAttendants((list) => list.filter((_, i) => i !== index))} className="min-h-[44px] text-sm font-semibold text-red-700">{t("vil.remove")}</button>
          </div>
        ))}
        {attendants.length < VISA_MAX_ATTENDANTS && (
          <button type="button" onClick={() => setAttendants((list) => [...list, blankPerson()])} className="min-h-[48px] w-full rounded-lg border-2 border-dashed border-emerald-600 px-3 py-2 text-sm font-semibold text-emerald-700">
            + {t("vil.addAttendant")}
          </button>
        )}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={heading}>{t("vil.docsHeading")}</legend>
        {picker("passport", t("vil.passportCopy"))}
        {picker("report", t("vil.reports"))}
        <p className="text-xs text-slate-500">{t("vil.fileHint")}</p>
      </fieldset>
      </div>
      </details>

      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" />

      <label className="flex min-h-[44px] items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
        <span>{t("enquiry.consent")} <Link href="/privacy" className="font-semibold text-emerald-700 underline">{t("footer.privacyPolicy")}</Link></span>
      </label>
      <p className="text-xs text-slate-500">{t("vil.privacyNote")}</p>

      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}

      <button type="submit" disabled={busy} className="min-h-[48px] w-full rounded-lg bg-[#1B8A4A] px-4 py-3 text-base font-bold text-white shadow-md hover:bg-[#136836] disabled:opacity-60">
        {busy ? t("enquiry.sending") : t("vil.submit")}
      </button>
      {onClose && <button type="button" onClick={onClose} className="min-h-[44px] w-full text-sm text-slate-500">{t("common.cancel")}</button>}
    </form>
  );
}
