"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import type { MtContent } from "@/lib/medical-tourism/content";
import { mtPath, type MtLanguageCode } from "@/lib/medical-tourism/languages";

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
  const router = useRouter();
  const pathname = usePathname();

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link className="brand" href="/" aria-label={text.home}>
          <Image src="/mt-assets/logo.png" width={34} height={34} alt="" />
          <span>Easy<b>Heals</b></span>
        </Link>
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
          <Link href="/treatments">{text.treatments}</Link>
          <Link href="/diagnostics">{text.diagnostics}</Link>
          <Link href="/hospitals">{text.hospitals}</Link>
          <Link href="/doctors">{text.doctors}</Link>
          <Link href={mtPath(language)} aria-current="page" onClick={() => setMenuOpen(false)}>{text.medicalTourism}</Link>
          {/* shown only once a second language is approved */}
          {languages.length > 1 && (
            <label className="language-field">
              <span aria-hidden="true">🌐</span>
              <select
                aria-label={text.language}
                value={language}
                onChange={(event) => {
                  setMenuOpen(false);
                  const next = event.target.value as MtLanguageCode;
                  const page = pathname.slice(mtPath(language).length);
                  router.push(`${mtPath(next)}${page}`, { scroll: false });
                }}
              >
                {languages.map((option) => (
                  <option key={option.code} value={option.code} lang={option.code}>{option.name}</option>
                ))}
              </select>
            </label>
          )}
        </nav>
        <a className="button button-small header-cta" href={enquiryHref}>
          {text.cta} <span aria-hidden="true">↗</span>
        </a>
      </div>
    </header>
  );
}
