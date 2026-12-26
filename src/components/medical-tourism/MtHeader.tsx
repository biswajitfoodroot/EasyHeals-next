"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { MtContent } from "@/lib/medical-tourism/content";
import { trackSiteEvent } from "@/lib/analytics-events";
import { audienceCookie, readAudience } from "@/lib/audience";
import { siteLocaleCookie } from "@/lib/languages";
import { isLeanLanguage, LEAN_SECTION_IDS, mtPath, type MtLanguageCode } from "@/lib/medical-tourism/languages";

import { useMt } from "./MtProvider";

/** The visa letter page is not in the guide content, so its label is kept here (only published languages need one). */
const VISA_LABEL: Partial<Record<MtLanguageCode, string>> = { en: "Free visa letter", bn: "বিনামূল্যে ভিসা পত্র" };

export type LanguageOption = { code: MtLanguageCode; name: string };

export function MtHeader({
  text,
  language,
  languages,
  enquiryHref,
}: {
  text: MtContent["header"];
  language: MtLanguageCode;
  languages: LanguageOption[];
  enquiryHref: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { openDialog } = useMt();
  const router = useRouter();
  const pathname = usePathname();

  // someone using this site is an international visitor unless they said otherwise; remember it (register B5)
  useEffect(() => {
    if (!readAudience(document.cookie)) document.cookie = audienceCookie("international");
  }, []);

  // shown only once a second language is approved
  const languagePicker = (className: string) =>
    languages.length > 1 && (
      <label className={className}>
        <span aria-hidden="true">🌐</span>
        <select
          aria-label={text.language}
          value={language}
          onChange={(event) => {
            setMenuOpen(false);
            const next = event.target.value as MtLanguageCode;
            // one language choice across the whole site: the rest of the site follows when it has that language
            const siteCookie = siteLocaleCookie(next);
            if (siteCookie) document.cookie = siteCookie;
            const page = pathname.slice(mtPath(language).length);
            trackSiteEvent("mt_language_switch", { language: next });
            router.push(`${mtPath(next)}${page}`, { scroll: false });
          }}
        >
          {languages.map((option) => (
            <option key={option.code} value={option.code} lang={option.code}>{option.name}</option>
          ))}
        </select>
      </label>
    );

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link className="brand" href="/" aria-label={text.home}>
          <Image src="/mt-assets/logo.png" width={34} height={34} alt="" />
          <span>Easy<b>Heals</b></span>
        </Link>
        {languagePicker("language-field language-mobile")}
        <button
          className="menu-button"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="site-nav"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {text.menu} <span aria-hidden="true">☰</span>
        </button>
        <nav className={menuOpen ? "site-nav is-open" : "site-nav"} id="site-nav" aria-label={text.navLabel}>
          {/* international patients see only international pages: no Indian doctor, diagnostics or treatment listings */}
          {[
            ["journey", text.howItWorks],
            ["treatments", text.treatments],
            ["costs", text.costs],
            ["hospitals", text.hospitals],
            ["travel", text.travel],
            ["faq", text.faq],
          ].filter(([id]) => !isLeanLanguage(language) || (LEAN_SECTION_IDS as readonly string[]).includes(id)).map(([id, label]) => (
            <Link key={id} href={`${mtPath(language)}#${id}`} onClick={() => setMenuOpen(false)}>{label}</Link>
          ))}
          {/* the short landing page has no hospital section, so its menu points to the hospital list instead */}
          {isLeanLanguage(language) && <Link href="/hospitals" onClick={() => setMenuOpen(false)}>{text.hospitals}</Link>}
          <Link
            href="/visa-letter"
            className="nav-visa"
            style={{ fontWeight: 700, color: "#0f7a3d" }}
            onClick={() => { setMenuOpen(false); trackSiteEvent("mt_cta_click", { button: "nav_visa" }); }}
          >
            {VISA_LABEL[language] ?? VISA_LABEL.en}
          </Link>
          {/* desktop: beside the links; phones get their own copy in the bar so it is not hidden behind Menu */}
          {languagePicker("language-field language-desktop")}
          {/* a patient in India can switch back; the choice is remembered so the pointer never returns */}
          <Link
            className="india-link"
            href="/"
            onClick={() => { setMenuOpen(false); document.cookie = audienceCookie("domestic"); }}
          >
            {text.indiaSite}
          </Link>
        </nav>
        {/* opens the enquiry popup on every page; the address stays a working fallback without scripts */}
        <a className="button button-small header-cta" href={enquiryHref} onClick={(event) => { event.preventDefault(); setMenuOpen(false); openDialog({ type: "enquiry" }); }}>
          {text.cta} <span aria-hidden="true">↗</span>
        </a>
      </div>
    </header>
  );
}
