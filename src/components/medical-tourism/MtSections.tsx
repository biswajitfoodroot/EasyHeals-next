"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { MtContent } from "@/lib/medical-tourism/content";
import { guidePhotos } from "@/lib/medical-tourism/photos";

import { PhotoRotator } from "./MtPhotos";
import { useMt, type EnquiryDraft, type MtDialog } from "./MtProvider";
import { useOpenWhatsApp } from "./MtWhatsApp";

export function DialogButton({ dialog, className, children }: { dialog: MtDialog; className: string; children: React.ReactNode }) {
  const { openDialog } = useMt();
  return (
    <button className={className} type="button" onClick={() => openDialog(dialog)}>
      {children}
    </button>
  );
}

export function TreatmentGrid({ items }: { items: MtContent["treatments"]["items"] }) {
  const { openDialog } = useMt();
  return (
    <div className="treatment-grid">
      {items.map((item) => (
        <button key={item.id} className="treatment-card" type="button" onClick={() => openDialog({ type: "treatment", id: item.id })}>
          <span className={`tile-icon ${item.tone}`} aria-hidden="true">{item.icon}</span>
          <span>
            <strong>{item.title}</strong>
            <small>{item.summary}</small>
          </span>
          <span className="tile-arrow" aria-hidden="true">↗</span>
        </button>
      ))}
    </div>
  );
}

export type DirectoryHospital = {
  /** absent only for the design-review samples, which cannot be enquired about */
  id?: string;
  slug: string;
  city: string;
  name: string;
  accreditations?: { type: string; verifiedYear: string }[];
  languages?: string[];
  deskPhone?: string | null;
  deskEmail?: string | null;
};

export function HospitalDirectory({
  text,
  eyebrowId,
  hospitals,
}: {
  text: MtContent["hospitals"];
  eyebrowId: string;
  hospitals: DirectoryHospital[];
}) {
  const [city, setCity] = useState("all");
  const { openDialog, updateDraft } = useMt();
  // any city can be listed, so the filter offers the cities of the hospitals shown
  const cities = [...new Set(hospitals.map((hospital) => hospital.city))].sort((a, b) => a.localeCompare(b));
  const visible = hospitals.filter((hospital) => city === "all" || hospital.city === city);

  return (
    <>
      <div className="section-heading heading-split">
        <div>
          <p className="eyebrow">{text.eyebrow}</p>
          <h2 id={eyebrowId}>{text.title}</h2>
          <p>{text.intro}</p>
        </div>
        <label className="filter-label">
          {text.filter}
          <select value={city} onChange={(event) => setCity(event.target.value)}>
            <option value="all">{text.allCities}</option>
            {cities.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </div>
      <div className="hospital-grid" aria-live="polite">
        {visible.map((hospital) => (
          <article key={hospital.slug} className="hospital-card">
            <span className="tile-icon mint" aria-hidden="true">✚</span>
            <p>{hospital.city}</p>
            <h3>{hospital.name}</h3>
            {hospital.accreditations?.map((item) => (
              <p key={item.type}>{item.type} · {text.verified} {item.verifiedYear}</p>
            ))}
            {hospital.languages && hospital.languages.length > 0 && <p>{text.languages}: {hospital.languages.join(", ")}</p>}
            {(hospital.deskPhone || hospital.deskEmail) && (
              <p>
                {text.desk}:{" "}
                {hospital.deskPhone && <a className="text-link" dir="ltr" href={`tel:${hospital.deskPhone}`}>{hospital.deskPhone}</a>}
                {hospital.deskPhone && hospital.deskEmail ? " · " : ""}
                {hospital.deskEmail && <a className="text-link" dir="ltr" href={`mailto:${hospital.deskEmail}`}>{hospital.deskEmail}</a>}
              </p>
            )}
            <Link className="text-link" href={`/hospitals/${hospital.slug}`}>
              {text.profile} <span aria-hidden="true">↗</span>
            </Link>
            {hospital.id && (
              <button className="button button-ghost hospital-enquire" type="button" onClick={() => {
                  updateDraft({ hospital: { id: hospital.id as string, name: hospital.name } });
                  openDialog({ type: "enquiry" });
                }}>
                {text.enquire}
              </button>
            )}
          </article>
        ))}
        {visible.length === 0 && (
          <p className="empty-state">
            {text.empty} <Link className="text-link" href="/hospitals">{text.directory} ↗</Link>
          </p>
        )}
      </div>
      <p className="footnote">{text.footnote}</p>
    </>
  );
}

export function CountryGuides({
  text,
  countries,
  partnerLabel,
  photoText,
  guideLinks,
  guideLabel,
}: {
  text: MtContent["travel"];
  countries: MtContent["countries"];
  partnerLabel: string;
  photoText: MtContent["photos"];
  /** country id → address of its page, when open */
  guideLinks: Record<string, string>;
  guideLabel: string;
}) {
  const [selected, setSelected] = useState(countries[0].id);
  const [status, setStatus] = useState("");
  const { openDialog } = useMt();

  // Deep links such as #guide-kenya open that country's guide.
  useEffect(() => {
    function syncFromLink() {
      const id = window.location.hash.match(/^#guide-([a-z-]+)$/)?.[1];
      if (!id || !countries.some((country) => country.id === id)) return;
      setSelected(id);
      document.getElementById("travel")?.scrollIntoView();
    }
    syncFromLink();
    window.addEventListener("hashchange", syncFromLink);
    return () => window.removeEventListener("hashchange", syncFromLink);
  }, [countries]);

  function select(id: string) {
    setSelected(id);
    setStatus("");
    window.history.replaceState(null, "", `#guide-${id}`);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const index = countries.findIndex((country) => country.id === selected);
    const rtl = event.currentTarget.closest("[dir]")?.getAttribute("dir") === "rtl";
    const step = rtl ? -1 : 1;
    const moves: Record<string, number> = {
      ArrowRight: index + step,
      ArrowLeft: index - step,
      Home: 0,
      End: countries.length - 1,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const next = countries[(moves[event.key] + countries.length) % countries.length];
    select(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  }

  async function copyLink() {
    const url = `${window.location.origin}${window.location.pathname}#guide-${selected}`;
    try {
      await navigator.clipboard.writeText(url);
      setStatus(text.copied);
    } catch {
      setStatus(`${text.copyManually} ${url}`);
    }
  }

  return (
    <>
      <div className="country-tabs" role="tablist" aria-label={text.tabsLabel} onKeyDown={onKeyDown}>
        {countries.map((country) => (
          <button
            key={country.id}
            id={`tab-${country.id}`}
            type="button"
            role="tab"
            aria-selected={country.id === selected}
            aria-controls={`panel-${country.id}`}
            tabIndex={country.id === selected ? 0 : -1}
            onClick={() => select(country.id)}
          >
            {country.name}
          </button>
        ))}
      </div>
      <article className="travel-panel">
        {/* every guide is in the page so search engines can read it */}
        {countries.map((country) => (
          <div
            key={country.id}
            className="travel-copy"
            id={`panel-${country.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${country.id}`}
            hidden={country.id !== selected}
          >
            <h3>{text.guideTitle} {country.name}</h3>
            <ul>
              {text.points[country.id as keyof typeof text.points].map((point) => <li key={point}>{point}</li>)}
            </ul>
            <div className="travel-actions">
              <button className="button button-ghost" type="button" onClick={() => openDialog({ type: "visa", countryId: country.id })}>
                {text.checklist} <span aria-hidden="true">↗</span>
              </button>
              <button className="text-link" type="button" onClick={() => void copyLink()}>{text.copy}</button>
              <button className="button button-ghost partner-button" type="button" onClick={() => openDialog({ type: "partners", countryId: country.id })}>
                {partnerLabel} <span aria-hidden="true">↗</span>
              </button>
            </div>
            {guideLinks[country.id] && (
              <p><Link className="text-link" href={guideLinks[country.id]}>{guideLabel} <span className="mt-arrow" aria-hidden="true">→</span></Link></p>
            )}
            {status && <p className="footnote" aria-live="polite">{status}</p>}
          </div>
        ))}
        <div className="travel-photo">
          <PhotoRotator key={selected} photos={guidePhotos(selected)} text={photoText} sizes="(max-width: 600px) 100vw, 45vw" />
        </div>
      </article>
    </>
  );
}

/** Takes the visitor to the enquiry form with what we already know filled in. */
export function EnquiryButton({ patch, className, children }: { patch: Partial<EnquiryDraft>; className: string; children: React.ReactNode }) {
  const { goToEnquiry } = useMt();
  return (
    <button className={className} type="button" onClick={() => goToEnquiry(patch)}>
      {children}
    </button>
  );
}

/** Fixed phone-screen action bar; hidden while another enquiry button is on screen. */
export function MobileActions({ text, enquiryHref, whatsappNumber, whatsappMessage }: { text: MtContent["mobile"]; enquiryHref: string; whatsappNumber: string; whatsappMessage: string }) {
  const [visible, setVisible] = useState(false);
  const { openDialog } = useMt();
  const openWhatsApp = useOpenWhatsApp(whatsappNumber, whatsappMessage);

  useEffect(() => {
    const onScreen = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) onScreen.add(entry.target);
          else onScreen.delete(entry.target);
        }
        setVisible(onScreen.size === 0);
      },
      { rootMargin: "-60px 0px -65px 0px" },
    );
    document.querySelectorAll("[data-mt-primary-action]").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="mobile-actions" hidden={!visible}>
      <a className="button" href={enquiryHref} onClick={(event) => { event.preventDefault(); openDialog({ type: "enquiry" }); }}>{text.enquire} <span className="mt-arrow" aria-hidden="true">→</span></a>
      <button className="button button-ghost" type="button" onClick={openWhatsApp}>
        <span className="chat-icon" aria-hidden="true" /> {text.whatsapp}
      </button>
    </div>
  );
}
