"use client";

import { useState } from "react";

import { useTranslations } from "@/i18n/LocaleContext";

/**
 * Shown in the booking screen when the signed-in patient has no valid phone number (for example,
 * they signed in with Google). Explains why the booking cannot go ahead, and lets them add and
 * confirm a number right there with a WhatsApp code. Calls onSaved once the number is saved.
 */
export default function PhoneRequiredPanel({ onSaved }: { onSaved: () => void }) {
  const { t } = useTranslations();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function call(body: Record<string, string>) {
    const response = await fetch("/api/v1/patients/add-phone", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string | { message?: string }; ok?: boolean };
    if (!response.ok) {
      const message = typeof data.error === "string" ? data.error : data.error?.message;
      throw new Error(message ?? `Request failed (${response.status})`);
    }
    return data;
  }

  async function send() {
    setBusy(true);
    setError("");
    try {
      const data = await call({ step: "send", phone });
      if ((data as { alreadySet?: boolean }).alreadySet) { onSaved(); return; }
      setSent(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError("");
    try {
      await call({ step: "verify", phone, code });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const input = "w-full min-h-[44px] px-3 py-2.5 border border-amber-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 outline-none bg-white";
  const button = "w-full min-h-[44px] py-2.5 text-white font-bold rounded-xl transition disabled:opacity-60";

  return (
    <div role="group" aria-label={t("bookingPhone.required")} className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3 text-start">
      <p className="text-sm text-amber-900 font-medium">📞 {t("bookingPhone.required")}</p>

      {!sent ? (
        <>
          <div>
            <label htmlFor="booking-phone" className="text-xs font-semibold text-slate-600 block mb-1">{t("bookingPhone.phoneLabel")}</label>
            <input
              id="booking-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+91 98765 43210"
              className={`${input} font-mono`}
            />
          </div>
          <button type="button" onClick={() => void send()} disabled={busy || phone.trim().length < 6} className={button} style={{ background: "#1B8A4A" }}>
            {busy ? t("bookingPhone.working") : t("bookingPhone.sendCode")}
          </button>
        </>
      ) : (
        <>
          <p className="text-xs text-slate-700" aria-live="polite">{t("bookingPhone.codeSent")} <span dir="ltr" className="font-mono">{phone}</span></p>
          <div>
            <label htmlFor="booking-phone-code" className="text-xs font-semibold text-slate-600 block mb-1">{t("bookingPhone.codeLabel")}</label>
            <input
              id="booking-phone-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              dir="ltr"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              placeholder="······"
              className={`${input} font-mono tracking-[0.4em] text-center text-lg`}
            />
          </div>
          <button type="button" onClick={() => void verify()} disabled={busy || code.length !== 6} className={button} style={{ background: "#1B8A4A" }}>
            {busy ? t("bookingPhone.working") : t("bookingPhone.verify")}
          </button>
          <button type="button" onClick={() => { setSent(false); setCode(""); setError(""); }} className="text-xs underline text-slate-600 min-h-[44px]">
            {t("bookingPhone.change")}
          </button>
        </>
      )}

      {error && <p role="alert" className="text-xs rounded-lg px-3 py-2 bg-red-50 text-red-700 border border-red-200">{error}</p>}
    </div>
  );
}
