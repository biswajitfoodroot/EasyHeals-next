"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { dictionaries, type Locale } from "@/i18n/translations";
import { useTranslations } from "@/i18n/LocaleContext";
import { trackSiteEvent } from "@/lib/analytics-events";
import { captureAttribution, type Attribution } from "@/lib/attribution";
import { mtLanguageFromPath, mtPath, type MtLanguageCode } from "@/lib/medical-tourism/languages";

export type ContactChannel = "whatsapp" | "callback" | "email";

/** What the visitor has typed. Kept in the module layout so a language switch does not lose it. */
export type EnquiryDraft = {
  country: string;
  treatment: string;
  phone: string;
  name: string;
  channel: ContactChannel;
  time: string;
  email: string;
  /** optional free-text detail */
  message: string;
  needs: string[];
  consent: boolean;
  /** set when the visitor chose "Enquire" on a hospital card */
  hospital: { id: string; name: string } | null;
};

export type MtDialog =
  | { type: "contactStep" }
  /** the first step in a popup, for a hospital card */
  | { type: "enquiry" }
  | { type: "contact"; channel: "whatsapp" | "callback" }
  | { type: "treatment"; id: string }
  | { type: "visa"; countryId: string }
  | { type: "partners"; countryId?: string }
  | { type: "partnerRequest" }
  | null;

type MtContextValue = {
  draft: EnquiryDraft;
  updateDraft: (patch: Partial<EnquiryDraft>) => void;
  dialog: MtDialog;
  openDialog: (dialog: MtDialog) => void;
  closeDialog: () => void;
  goToEnquiry: (patch?: Partial<EnquiryDraft>) => void;
  resetDraft: () => void;
  /** where the visit came from, for campaign reporting */
  attribution: () => Attribution;
  language: MtLanguageCode;
};

export type { Attribution };

const EMPTY_DRAFT: EnquiryDraft = {
  country: "", treatment: "", phone: "", name: "", channel: "whatsapp", time: "", email: "", message: "", needs: [], consent: false, hospital: null,
};

const MtContext = createContext<MtContextValue | null>(null);

export function useMt(): MtContextValue {
  const value = useContext(MtContext);
  if (!value) throw new Error("useMt must be used inside MtProvider");
  return value;
}

export function MtProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [dialog, setDialog] = useState<MtDialog>(null);
  const pathname = usePathname();
  const router = useRouter();
  const { locale: siteLocale, setLocale } = useTranslations();
  // captured once, from the page the visitor arrived on
  const arrival = useRef<Attribution>({});
  useEffect(() => {
    // the campaign that brought the visitor, remembered for 30 days (see lib/attribution.ts)
    arrival.current = captureAttribution();
    // a link such as /medicaltourism?enquiry=1 (for ad sitelinks) opens the enquiry popup straight away
    if (new URLSearchParams(window.location.search).get("enquiry") === "1") setDialog({ type: "enquiry" });
  }, []);
  const attribution = useCallback(() => arrival.current, []);
  const language0 = mtLanguageFromPath(pathname).code;
  /** opens a popup and counts it: the enquiry popup as an enquiry start, any other as a button click */
  const openDialog = useCallback((next: MtDialog) => {
    if (next) {
      if (next.type === "enquiry") trackSiteEvent("mt_enquiry_open", { language: language0 });
      else if (next.type === "contactStep") trackSiteEvent("mt_enquiry_step", { step: "contact", language: language0 });
      else trackSiteEvent("mt_cta_click", { dialog: next.type, language: language0 });
    }
    setDialog(next);
  }, [language0]);
  const resetDraft = useCallback(() => setDraft(EMPTY_DRAFT), []);
  const language = mtLanguageFromPath(pathname).code;

  // The server sets <html lang/dir> on first load; keep it right across client navigation.
  useEffect(() => {
    const language = mtLanguageFromPath(pathname);
    document.documentElement.lang = language.code;
    document.documentElement.dir = language.dir;
    return () => {
      document.documentElement.lang = siteLocale;
      document.documentElement.removeAttribute("dir");
    };
  }, [pathname, siteLocale]);

  // Keep the rest of the site (for example /visa-letter) in the language chosen on this page
  useEffect(() => {
    const code = mtLanguageFromPath(pathname).code;
    if (code !== siteLocale && code in dictionaries) setLocale(code as Locale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const updateDraft = useCallback((patch: Partial<EnquiryDraft>) => setDraft((current) => ({ ...current, ...patch })), []);
  const closeDialog = useCallback(() => setDialog(null), []);

  const goToEnquiry = useCallback((patch?: Partial<EnquiryDraft>) => {
    if (patch) updateDraft(patch);
    setDialog(null);
    // wait for the dialog to close so the page can take focus again
    window.setTimeout(() => {
      const form = document.getElementById("enquiry");
      // pages without the form send the visitor to the main page, keeping what was filled in
      if (!form) {
        router.push(`${mtPath(mtLanguageFromPath(window.location.pathname).code)}#enquiry`);
        return;
      }
      form.scrollIntoView();
      document.getElementById("country-field")?.focus({ preventScroll: true });
    }, 0);
  }, [updateDraft, router]);

  const value = useMemo(
    () => ({ draft, updateDraft, dialog, openDialog, closeDialog, goToEnquiry, resetDraft, attribution, language }),
    [draft, updateDraft, dialog, openDialog, closeDialog, goToEnquiry, resetDraft, attribution, language],
  );

  return <MtContext.Provider value={value}>{children}</MtContext.Provider>;
}
