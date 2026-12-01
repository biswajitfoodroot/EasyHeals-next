"use client";

import { useState } from "react";

import type { MtContent } from "@/lib/medical-tourism/content";
import type { LocalPartner } from "@/lib/medical-tourism/partners";

import { useMt } from "./MtProvider";

/** Contents of the local partners popup: country filter and contact cards. */
export function MtPartners({
  text,
  countries,
  partners,
  initialCountryId,
}: {
  text: MtContent["partners"];
  countries: MtContent["countries"];
  partners: LocalPartner[];
  initialCountryId?: string;
}) {
  const [countryId, setCountryId] = useState(initialCountryId ?? "all");
  const { goToEnquiry, openDialog } = useMt();
  const visible = partners.filter((partner) => countryId === "all" || partner.countryId === countryId);
  const countryName = (id: string) => countries.find((country) => country.id === id)?.name ?? "";

  return (
    <div className="dialog-content">
      <p>{text.intro}</p>
      <label>
        {text.filter}
        <select value={countryId} onChange={(event) => setCountryId(event.target.value)}>
          <option value="all">{text.allCountries}</option>
          {countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
        </select>
      </label>

      <div aria-live="polite">
        {visible.length === 0 ? (
          <p className="empty-state">{text.empty}</p>
        ) : (
          <ul className="partner-list">
            {visible.map((partner) => (
              <li key={partner.id} className="partner-card">
                {partner.sample && <span className="partner-sample">{text.sample}</span>}
                <h3>{partner.name}</h3>
                <p>{partner.city}, {countryName(partner.countryId)}</p>
                <p>{text.languages}: {partner.languages}</p>
                <p><bdi dir="ltr">{partner.phone}</bdi>{partner.email ? <> · <bdi dir="ltr">{partner.email}</bdi></> : null}</p>
                <div className="partner-actions">
                  <ContactLink sample={partner.sample} href={`tel:${partner.phone.replace(/[^+\d]/g, "")}`} label={text.call} primary />
                  {partner.whatsapp && (
                    <ContactLink sample={partner.sample} href={`https://wa.me/${partner.whatsapp.replace(/\D/g, "")}`} label={text.whatsapp} external />
                  )}
                  {partner.email && <ContactLink sample={partner.sample} href={`mailto:${partner.email}`} label={text.email} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="footnote">{text.commission}</p>
      <p className="safety-note">{text.safety}</p>
      <button
        className="button button-ghost"
        type="button"
        onClick={() => goToEnquiry(countryId === "all" ? undefined : { country: countryId })}
      >
        {text.enquire} <span className="mt-arrow" aria-hidden="true">→</span>
      </button>
      <button className="text-link" type="button" onClick={() => openDialog({ type: "partnerRequest" })}>
        {text.become} <span aria-hidden="true">↗</span>
      </button>
    </div>
  );
}

/** A link without an address is not clickable, so sample entries cannot contact anyone. */
function ContactLink({ href, label, sample, primary, external }: { href: string; label: string; sample?: boolean; primary?: boolean; external?: boolean }) {
  return (
    <a
      className={primary ? "button" : "button button-ghost"}
      href={sample ? undefined : href}
      aria-disabled={sample || undefined}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {label}
    </a>
  );
}
