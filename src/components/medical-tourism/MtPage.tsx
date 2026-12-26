import Link from "next/link";
import { Fragment } from "react";

import { countrySlug } from "@/lib/medical-tourism/articles";
import { MT_WHATSAPP_NUMBER } from "@/lib/medical-tourism/config";
import { isLeanLanguage } from "@/lib/medical-tourism/languages";

import { MtEnquiryForm } from "./MtEnquiryForm";
import { MtOffers } from "./MtOffers";
import { HeroPhoto } from "./MtPhotos";
import { CountryGuides, DialogButton, HospitalDirectory, TreatmentGrid, type DirectoryHospital } from "./MtSections";
import { MtShell, type MtShellProps } from "./MtShell";

const SECTION_IDS = ["journey", "treatments", "costs", "hospitals", "travel", "services", "aftercare", "faq"] as const;

export function MtPage({ hospitals, ...shell }: MtShellProps & { hospitals: DirectoryHospital[] }) {
  const { content, language, links } = shell;
  const { hero } = content;
  // ad landing pages (Bengali) are cut down to pitch, trust points and the form
  const lean = isLeanLanguage(language.code);
  const countryLinks = Object.fromEntries(
    content.countries.flatMap((country) => {
      const href = links[countrySlug(country.id) ?? ""];
      return href ? [[country.id, href]] : [];
    }),
  );

  return (
    <MtShell {...shell} enquiryHref="#enquiry">
        <section className={lean ? "hero lean" : "hero"} aria-labelledby="hero-title">
          <div className="container">
            <nav className="breadcrumbs" aria-label={hero.breadcrumbLabel}>
              <Link href="/">{hero.home}</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{hero.current}</span>
            </nav>
            <div className="hero-grid">
              <div className="hero-copy">
                <p className="eyebrow"><span className="status-dot" aria-hidden="true" /> {hero.eyebrow}</p>
                <h1 id="hero-title">
                  {hero.titleStart}<br className="wide-break" /> {hero.titleMiddle} <em>{hero.titleEmphasis}</em>
                </h1>
                <p className="hero-intro">{hero.intro}</p>
                <p className="hero-note">
                  <span aria-hidden="true">✓</span>
                  {hero.notes.map((note, index) => (
                    <span key={note} style={{ display: "contents" }}>
                      {index > 0 && <span className="separator" aria-hidden="true" />}
                      {note}
                    </span>
                  ))}
                </p>
                <p className="hero-note"><span aria-hidden="true">✓</span> {hero.replyPromise}</p>
              </div>
              <HeroPhoto text={content.photos} caption={hero.imageCaption} language={language.code} />
            </div>
            <MtOffers />
            <MtEnquiryForm content={{ enquiry: content.enquiry, countries: content.countries, otherCountry: content.otherCountry, treatments: content.treatments }} whatsappNumber={MT_WHATSAPP_NUMBER} whatsappMessage={content.dialogs.contact.message} />
            <ul className="trust-card" aria-label={content.trust.label}>
              {content.trust.items.map((item) => (
                <li key={item.title}>
                  <span className="tile-icon mint" aria-hidden="true">✓</span>
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.text}</small>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {!lean && <nav className="section-nav" aria-label={content.sectionNav.label}>
          <div className="container">
            {SECTION_IDS.map((id) => (
              <Fragment key={id}>
                <a href={`#${id}`}>{content.sectionNav[id]}</a>
                {/* opens a popup rather than scrolling to a section */}
                {id === "travel" && (
                  <DialogButton className="partner-link" dialog={{ type: "partners" }}>
                    {content.sectionNav.partners} <span aria-hidden="true">↗</span>
                  </DialogButton>
                )}
              </Fragment>
            ))}
          </div>
        </nav>}

        <section className="container section" id="journey">
          <div className="section-heading">
            <p className="eyebrow">{content.journey.eyebrow}</p>
            <h2>{content.journey.title}</h2>
            <p>{content.journey.intro}</p>
          </div>
          <ol className="steps">
            {content.journey.steps.map((step, index) => (
              <li key={step.title}>
                <span className="step-number">{index + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {!lean && <>
        <section className="section pale" id="treatments">
          <div className="container">
            <div className="section-heading heading-split">
              <div>
                <p className="eyebrow">{content.treatments.eyebrow}</p>
                <h2>{content.treatments.title}</h2>
                <p>{content.treatments.intro}</p>
              </div>
              <Link className="text-link" href="/treatments">{content.treatments.browse} <span aria-hidden="true">↗</span></Link>
            </div>
            <TreatmentGrid items={content.treatments.items} />
          </div>
        </section>

        <section className="container section split" id="costs">
          <div className="section-heading">
            <p className="eyebrow">{content.costs.eyebrow}</p>
            <h2>{content.costs.title}</h2>
            <p>{content.costs.intro}</p>
            <p className="disclaimer">{content.costs.disclaimer}</p>
          </div>
          <div>
            <div className="info-panel">
              <h3>{content.costs.panelTitle}</h3>
              <dl className="cost-list">
                {content.costs.rows.map((row) => (
                  <div key={row.term}><dt>{row.term}</dt><dd>{row.detail}</dd></div>
                ))}
              </dl>
            </div>
            <p className="safety-note">{content.costs.safety}</p>
          </div>
        </section>

        <section className="section pale" id="hospitals">
          <div className="container">
            <HospitalDirectory text={content.hospitals} eyebrowId="hospitals-title" hospitals={hospitals} />
          </div>
        </section>

        <section className="container section" id="travel">
          <div className="section-heading">
            <p className="eyebrow">{content.travel.eyebrow}</p>
            <h2>{content.travel.title}</h2>
            <p>{content.travel.intro}</p>
          </div>
          <CountryGuides text={content.travel} countries={content.countries} partnerLabel={content.partners.find} photoText={content.photos} guideLinks={countryLinks} guideLabel={content.article.fullGuide} />
        </section>

        <section className="container section" id="services">
          <div className="section-heading">
            <p className="eyebrow">{content.services.eyebrow}</p>
            <h2>{content.services.title}</h2>
            <p>{content.services.intro}</p>
          </div>
          <ul className="service-grid">
            {content.services.items.map((service) => (
              <li key={service.id}><h3>{service.title}</h3><p>{service.text}</p></li>
            ))}
          </ul>
        </section>

        <section className="section pale" id="aftercare">
          <div className="container split aftercare">
            <div className="section-heading">
              <p className="eyebrow">{content.aftercare.eyebrow}</p>
              <h2>{content.aftercare.title}</h2>
              <p>{content.aftercare.intro}</p>
            </div>
            <div className="info-panel">
              <h3>{content.aftercare.panelTitle}</h3>
              <ul className="check-list">
                {content.aftercare.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          </div>
        </section>

        </>}

        <section className="container section faq" id="faq">
          <div className="section-heading">
            <p className="eyebrow">{content.faq.eyebrow}</p>
            <h2>{content.faq.title}</h2>
          </div>
          <div className="questions">
            {content.faq.items.map((item) => (
              <details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>
            ))}
          </div>
        </section>

        <section className="container final-cta" aria-labelledby="final-title" data-mt-primary-action>
          <div>
            <h2 id="final-title">{content.finalCta.title}</h2>
            <p>{content.finalCta.text}</p>
          </div>
          <div>
            <a className="button button-white" href="#enquiry">{content.finalCta.request} <span className="mt-arrow" aria-hidden="true">→</span></a>
            <DialogButton className="button button-outline-white" dialog={{ type: "contact", channel: "callback" }}>
              {content.finalCta.callback}
            </DialogButton>
          </div>
        </section>
    </MtShell>
  );
}
