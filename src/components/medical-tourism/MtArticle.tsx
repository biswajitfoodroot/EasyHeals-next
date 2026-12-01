import Link from "next/link";

import type { MtPageContent } from "@/lib/medical-tourism/articles";
import { MT_PREVIEW, MT_VISA_PORTAL_URL } from "@/lib/medical-tourism/config";
import { mtPath } from "@/lib/medical-tourism/languages";
import { MT_RESTRICTED_TREATMENTS } from "@/lib/medical-tourism/options";
import type { PublicPrice } from "@/lib/medical-tourism/server/directory";

import { EnquiryButton } from "./MtSections";
import { MtShell, type MtShellProps } from "./MtShell";

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);

/** A country, treatment or guide page: short answer first, then detail. */
export function MtArticle({ page, prices, related, ...shell }: MtShellProps & {
  page: MtPageContent;
  prices: PublicPrice[];
  related: { slug: string; title: string; href: string }[];
}) {
  const { content, language } = shell;
  const text = content.article;
  const hub = mtPath(language.code);
  const restricted = page.treatmentId ? MT_RESTRICTED_TREATMENTS.includes(page.treatmentId) : false;

  return (
    <MtShell {...shell} enquiryHref={`${hub}#enquiry`}>
      <article className="container section article">
        <nav className="breadcrumbs" aria-label={content.hero.breadcrumbLabel}>
          <Link href="/">{content.hero.home}</Link>
          <span aria-hidden="true">/</span>
          <Link href={hub}>{content.hero.current}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{page.title}</span>
        </nav>

        {MT_PREVIEW && !page.review && (
          <aside className="review-note">
            <strong>{text.notReviewed}</strong>
            {page.toConfirm && page.toConfirm.length > 0 && <ul>{page.toConfirm.map((item) => <li key={item}>{item}</li>)}</ul>}
          </aside>
        )}

        <h1>{page.title}</h1>
        <p className="answer">{page.answer}</p>
        <p className="footnote">
          {text.updated} <time dateTime={page.updated}>{page.updated}</time>
          {page.review ? ` · ${text.reviewedBy} ${page.review.by}, ${page.review.on}` : ""}
        </p>

        {page.treatmentId && !restricted && (
          <section>
            <h2>{text.pricesTitle}</h2>
            {prices.length === 0 ? (
              <p>{text.noPrices}</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr><th>{text.hospital}</th><th>{text.range}</th><th>{text.included}</th><th>{text.excluded}</th><th>{text.validUntil}</th></tr>
                  </thead>
                  <tbody>
                    {prices.map((price) => (
                      <tr key={price.hospitalName}>
                        <td>{price.hospitalName}, {price.city}</td>
                        <td><bdi>{money(price.minAmount, price.currency)} – {money(price.maxAmount, price.currency)}</bdi></td>
                        <td>{price.inclusions}</td>
                        <td>{price.exclusions}</td>
                        <td>{price.validUntil}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {/* the disclaimer stays beside every range */}
            <p className="disclaimer">{content.costs.disclaimer}</p>
          </section>
        )}
        {restricted && <p className="safety-note">{text.restricted}</p>}

        {page.sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {section.bullets && <ul className="check-list">{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>}
            {section.officialVisaLink && (
              <p><a className="text-link" href={MT_VISA_PORTAL_URL} target="_blank" rel="noopener noreferrer">{content.visa.portal} <span aria-hidden="true">↗</span></a></p>
            )}
          </section>
        ))}

        {page.faqs.length > 0 && (
          <section className="questions">
            <h2>{content.faq.eyebrow}</h2>
            {page.faqs.map((faq) => <details key={faq.question}><summary>{faq.question}</summary><p>{faq.answer}</p></details>)}
          </section>
        )}

        <div className="final-cta" data-mt-primary-action>
          <div>
            <h2>{content.finalCta.title}</h2>
            <p>{content.finalCta.text}</p>
          </div>
          <div>
            <EnquiryButton className="button button-white" patch={{ ...(page.countryId ? { country: page.countryId } : {}), ...(page.treatmentId ? { treatment: page.treatmentId } : {}) }}>
              {content.finalCta.request} <span className="mt-arrow" aria-hidden="true">→</span>
            </EnquiryButton>
          </div>
        </div>

        {related.length > 0 && (
          <nav aria-label={text.related}>
            <h2>{text.related}</h2>
            <ul className="related">{related.map((item) => <li key={item.slug}><Link className="text-link" href={item.href}>{item.title}</Link></li>)}</ul>
          </nav>
        )}
      </article>
    </MtShell>
  );
}
