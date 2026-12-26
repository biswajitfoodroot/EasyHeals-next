"use client";

import { useEffect, useState } from "react";

type Visitor = { country: string | null; whatsapp: string; ready: boolean };

let pending: Promise<{ country: string | null; whatsapp: string }> | null = null;

/** One lookup per page load, shared by everything that asks. Never throws; unknown means "not known". */
function lookup() {
  pending ??= fetch("/api/geo", { cache: "no-store" })
    .then((response) => response.json())
    .then((json: { country?: string | null; whatsapp?: string }) => ({
      country: typeof json.country === "string" && /^[A-Z]{2}$/.test(json.country) ? json.country : null,
      whatsapp: typeof json.whatsapp === "string" ? json.whatsapp : "",
    }))
    .catch(() => ({ country: null, whatsapp: "" }));
  return pending;
}

/** The visitor's country (two letters) and the EasyHeals WhatsApp number, from the hosting network. */
export function useVisitorCountry(): Visitor {
  const [visitor, setVisitor] = useState<Visitor>({ country: null, whatsapp: "", ready: false });
  useEffect(() => {
    let live = true;
    lookup().then((found) => live && setVisitor({ ...found, ready: true }));
    return () => { live = false; };
  }, []);
  return visitor;
}

/** True only when the country is known and is not India. */
export const isAbroad = (country: string | null) => Boolean(country) && country !== "IN";
