import Image from "next/image";
import Link from "next/link";

import { MT_PREVIEW, MT_VISA_PORTAL_URL, MT_WHATSAPP_NUMBER } from "@/lib/medical-tourism/config";
import type { MtContent } from "@/lib/medical-tourism/content";
import { mtPath, type MtLanguage } from "@/lib/medical-tourism/languages";
import type { LocalPartner } from "@/lib/medical-tourism/partners";

import { MtDialogs } from "./MtDialogs";
import { MtHeader, type LanguageOption } from "./MtHeader";
import { DialogButton, MobileActions } from "./MtSections";

/** Guides linked from the footer when they are open. */
const FOOTER_GUIDES = ["how-it-works", "visa-guide", "cost-guide", "payment-safety", "trust", "faq"] as const;

export type MtShellProps = {
  content: MtContent;
  language: MtLanguage;
  languages: LanguageOption[];
  partners: LocalPartner[];
  /** slug → address of the pages that are open */
  links: Record<string, string>;
};

/** Header, footer, phone action bar and popups shared by every medical tourism page. */
export function MtShell({
  content,
  language,
  languages,
  partners,
  links,
  enquiryHref,
  children,
}: MtShellProps & { enquiryHref: string; children: React.ReactNode }) {
  return (
    <div className="mt-root" id="top" lang={language.code} dir={language.dir}>
      <a className="skip" href="#mt-main">{content.skip}</a>
      {MT_PREVIEW && <p className="preview-banner">{content.preview}</p>}
      <MtHeader text={content.header} language={language.code} languages={languages} enquiryHref={enquiryHref} />

      <div id="mt-main">{children}</div>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <Link className="brand" href="/">
              <Image src="/mt-assets/logo.png" width={33} height={33} alt="" />
              <span>Easy<b>Heals</b></span>
            </Link>
            <p>{content.footer.about}</p>
            <p>{content.footer.disclaimer}</p>
          </div>
          <nav aria-label={content.footer.navLabel}>
            <Link href={mtPath(language.code)}>{content.footer.medicalTourism}</Link>
            {FOOTER_GUIDES.map((slug) => links[slug] && <Link key={slug} href={links[slug]}>{content.footer.guides[slug]}</Link>)}
            <Link href="/privacy">{content.footer.privacy}</Link>
            <Link href="/terms-and-conditions">{content.footer.terms}</Link>
            <Link href="/about-us">{content.footer.aboutLink}</Link>
            <DialogButton className="footer-link" dialog={{ type: "partnerRequest" }}>{content.partners.become}</DialogButton>
          </nav>
        </div>
      </footer>

      <MobileActions text={content.mobile} enquiryHref={enquiryHref} whatsappNumber={MT_WHATSAPP_NUMBER} whatsappMessage={content.dialogs.contact.message} />
      <MtDialogs
        content={{
          dialogs: content.dialogs, treatments: content.treatments, visa: content.visa, countries: content.countries,
          otherCountry: content.otherCountry, services: content.services, partners: content.partners, partnerRequest: content.partnerRequest,
          enquiry: content.enquiry,
        }}
        visaPortalUrl={MT_VISA_PORTAL_URL}
        whatsappNumber={MT_WHATSAPP_NUMBER}
        partners={partners}
        links={links}
      />
    </div>
  );
}
