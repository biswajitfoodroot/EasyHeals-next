"use client";

import Link from "next/link";

import { dictionaries, getTranslation } from "@/i18n/translations";
import { trackSiteEvent } from "@/lib/analytics-events";

import { useMt } from "./MtProvider";
import { DialogButton } from "./MtSections";

const card = "flex min-h-[72px] flex-1 flex-col justify-center rounded-xl border border-emerald-200 bg-white px-4 py-3 text-left shadow-sm";

/**
 * Three things a patient from abroad can ask for with one tap, above the enquiry form:
 * the free visa letter (its own page), a free report review and a cost estimate in rupees.
 */
export function MtOffers() {
  // the page language comes from the URL, not from the site language cookie
  const { language } = useMt();
  const dict = (dictionaries as Record<string, (typeof dictionaries)["en"]>)[language] ?? dictionaries.en;
  const t = (path: string) => getTranslation(dict, path);
  return (
    <ul className="my-4 grid gap-3 sm:grid-cols-3" aria-label={t("offers.label")} style={{ listStyle: "none", padding: 0 }}>
      <li className="flex">
        <Link href="/visa-letter" onClick={() => trackSiteEvent("mt_cta_click", { button: "offer_visa" })} className={`${card} border-2 border-emerald-600`}>
          <strong className="text-base text-slate-900">{t("offers.visaTitle")}</strong>
          <small className="text-sm text-slate-600">{t("offers.visaText")}</small>
        </Link>
      </li>
      <li className="flex">
        <DialogButton dialog={{ type: "enquiry" }} className={card}>
          <strong className="text-base text-slate-900">{t("offers.reportTitle")}</strong>
          <small className="text-sm text-slate-600">{t("offers.reportText")}</small>
        </DialogButton>
      </li>
      <li className="flex">
        <DialogButton dialog={{ type: "enquiry" }} className={card}>
          <strong className="text-base text-slate-900">{t("offers.costTitle")}</strong>
          <small className="text-sm text-slate-600">{t("offers.costText")}</small>
        </DialogButton>
      </li>
    </ul>
  );
}
