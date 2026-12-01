/** Structured data for search engines. Only facts that are visible on the page. */
import type { MtPageContent } from "./articles";

export function articleJsonLd(page: MtPageContent, urls: { page: string; hub: string; home: string }, labels: { home: string; hub: string }) {
  const crumbs = [
    { name: labels.home, item: urls.home },
    { name: labels.hub, item: urls.hub },
    { name: page.title, item: urls.page },
  ];
  return [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((crumb, index) => ({ "@type": "ListItem", position: index + 1, ...crumb })),
    },
    {
      "@context": "https://schema.org",
      "@type": "MedicalWebPage",
      name: page.title,
      description: page.description,
      url: urls.page,
      dateModified: page.updated,
      ...(page.review ? { lastReviewed: page.review.on, reviewedBy: { "@type": "Person", name: page.review.by } } : {}),
    },
    ...(page.faqs.length
      ? [{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: page.faqs.map((faq) => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })),
        }]
      : []),
  ];
}

/** Safe to place inside a script tag: "<" cannot close it early. */
export const serializeJsonLd = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
