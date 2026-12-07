"use client";

/**
 * A small card, bottom corner, for visitors outside India: "Visiting from outside India?
 * See Medical Tourism." Never a redirect. The country comes from /api/geo after the page has
 * loaded, so pages stay cacheable and nothing shifts. Choosing either button is remembered.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { FeatureGate } from "@/components/FeatureGate";
import { useTranslations } from "@/i18n/LocaleContext";
import { audienceCookie, readAudience, shouldShowInternationalHint } from "@/lib/audience";

function Card() {
  const { t } = useTranslations();
  const pathname = usePathname();
  const [show, setShow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (readAudience(document.cookie)) return; // already chose; no need to look the country up
    fetch("/api/geo", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { country: null }))
      .then((data: { country: string | null }) => {
        if (!cancelled) setShow(shouldShowInternationalHint({ country: data.country, pathname, audience: readAudience(document.cookie) }));
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [pathname]);

  if (!show) return null;

  const choose = (value: "domestic" | "international") => {
    document.cookie = audienceCookie(value);
    setShow(false);
  };

  return (
    <aside
      role="complementary"
      aria-label={t("intlHint.text")}
      style={{
        position: "fixed",
        insetInlineStart: 12,
        insetBlockEnd: "calc(76px + env(safe-area-inset-bottom, 0px))",
        zIndex: 9980,
        maxWidth: 360,
        width: "calc(100vw - 24px)",
        background: "#fff",
        border: "1px solid #d7ece0",
        borderRadius: 16,
        boxShadow: "0 8px 28px rgba(0,0,0,0.14)",
        padding: "14px 14px 12px",
        textAlign: "start",
      }}
    >
      <p style={{ margin: "0 0 10px", fontSize: 14, lineHeight: 1.45, color: "#1f3a2d" }}>🌏 {t("intlHint.text")}</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Link
          href="/medicaltourism"
          onClick={() => choose("international")}
          style={{ minHeight: 44, display: "inline-flex", alignItems: "center", padding: "0 16px", borderRadius: 12, background: "#1B8A4A", color: "#fff", fontWeight: 700, fontSize: 14, textDecoration: "none" }}
        >
          {t("intlHint.cta")}
        </Link>
        <button
          type="button"
          onClick={() => choose("domestic")}
          style={{ minHeight: 44, padding: "0 14px", borderRadius: 12, border: "1px solid #cfd8d3", background: "transparent", color: "#4b5f55", fontSize: 14, cursor: "pointer" }}
        >
          {t("intlHint.dismiss")}
        </button>
      </div>
    </aside>
  );
}

export function InternationalHint() {
  return (
    <FeatureGate flag="medical_tourism">
      <Card />
    </FeatureGate>
  );
}
