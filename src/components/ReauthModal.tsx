"use client";

/**
 * ReauthModal — Session expiry re-authentication overlay
 *
 * Mobile-first bottom sheet (no page redirect). Offers the same ways back in as the login page:
 * Google, or a 6-digit code sent on WhatsApp. All text is translated (signIn.* and reauth.*).
 * On success: calls onSuccess() so the page resumes without losing state.
 * When the session has expired the sheet cannot be dismissed; as a warning it can.
 *
 * Used by: SessionHealthProvider (in dashboard layout)
 */

import { useEffect, useRef, useState } from "react";

import { useTranslations } from "@/i18n/LocaleContext";

interface ReauthModalProps {
  isExpired: boolean;          // true = session dead, must re-auth; false = just a warning
  minutesRemaining: number | null;
  onSuccess: () => void;
  onDismiss?: () => void;      // only available when isExpired=false (warning mode)
  /** a WhatsApp code channel is live (same switch as the login page); without it only Google is offered */
  phoneSignIn?: boolean;
}

const fill = (text: string, n: number) => text.replace("{n}", String(n));
const errorText = (json: unknown, fallback: string): string => {
  const e = (json as { error?: unknown } | null)?.error;
  if (typeof e === "string") return e;
  return (e as { message?: string } | undefined)?.message ?? fallback;
};

export function ReauthModal({ isExpired, minutesRemaining, onSuccess, onDismiss, phoneSignIn = true }: ReauthModalProps) {
  const { t } = useTranslations();
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [googleReady, setGoogleReady] = useState(false);
  const otpInputRef = useRef<HTMLInputElement>(null);

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const googleEnabled = !!googleClientId && googleClientId !== "YOUR_GOOGLE_CLIENT_ID_HERE";

  useEffect(() => {
    if (step === "otp") otpInputRef.current?.focus();
  }, [step]);

  // countdown before a new code may be requested
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  // Google sign-in: same script and endpoint as the login page
  useEffect(() => {
    if (!googleEnabled) return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      const g = (window as unknown as { google?: { accounts: { id: { initialize: (o: object) => void } } } }).google;
      if (!g) return;
      g.accounts.id.initialize({ client_id: googleClientId, callback: handleGoogleCredential, auto_select: false });
      setGoogleReady(true);
    };
    document.head.appendChild(script);
    return () => { script.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleEnabled]);

  async function handleGoogleCredential(response: { credential: string }) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: response.credential }),
        credentials: "include",
      });
      if (!res.ok) { setError(errorText(await res.json().catch(() => null), "Google sign-in failed. Please try again.")); return; }
      onSuccess();
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function startGoogle() {
    const g = (window as unknown as { google?: { accounts: { id: { prompt: () => void } } } }).google;
    g?.accounts.id.prompt();
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (phone.replace(/\D/g, "").length < 8) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim(), lang: "en" }),
      });
      if (!res.ok) { setError(errorText(await res.json().catch(() => null), "Failed to send the code. Please try again.")); return; }
      setStep("otp");
      setCountdown(60);
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (otp.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim(), otp: otp.trim() }),
        credentials: "include",
      });
      if (!res.ok) { setError(errorText(await res.json().catch(() => null), "Incorrect code. Please try again.")); return; }
      onSuccess();
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const canDismiss = !isExpired && onDismiss;
  const title = isExpired ? t("reauth.expiredTitle") : t("reauth.warnTitle");
  const intro = isExpired
    ? t("reauth.expiredIntro")
    : minutesRemaining !== null && minutesRemaining > 0
      ? fill(t("reauth.warnIntro"), minutesRemaining)
      : t("reauth.expiredIntro");

  const primaryButton = (disabled: boolean): React.CSSProperties => ({
    width: "100%",
    padding: "14px",
    background: disabled ? "#94a3b8" : "#1B8A4A",
    color: "#fff",
    border: "none",
    borderRadius: 12,
    fontSize: 16,
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
  });
  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "12px 14px",
    border: "1.5px solid #e2e8f0",
    borderRadius: 10,
    fontSize: 16,
    outline: "none",
    color: "#0f172a",
    boxSizing: "border-box",
  };
  const linkButton: React.CSSProperties = { color: "#1B8A4A", background: "none", border: "none", cursor: "pointer", fontSize: 13, textDecoration: "underline" };

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={canDismiss ? onDismiss : undefined}
        style={{ position: "fixed", inset: 0, zIndex: 9998, background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)", WebkitBackdropFilter: "blur(4px)" }}
      />

      {/* Bottom sheet on mobile, centred card on desktop */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 9999, background: "#fff",
          borderRadius: "20px 20px 0 0", padding: "24px 20px 32px", boxShadow: "0 -8px 32px rgba(0,0,0,0.18)",
          maxWidth: 480, margin: "0 auto", animation: "slideUp 0.3s cubic-bezier(0.34,1.56,0.64,1)",
        }}
        className="reauth-sheet"
      >
        <div style={{ width: 40, height: 4, background: "#e2e8f0", borderRadius: 2, margin: "0 auto 20px" }} />

        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#0f172a", marginBottom: 4 }}>{title}</div>
          <div style={{ fontSize: 14, color: "#64748b" }}>{intro}</div>
        </div>

        {step === "phone" ? (
          <>
            {googleEnabled && (
              <>
                <button
                  type="button"
                  onClick={startGoogle}
                  disabled={!googleReady || busy}
                  style={{
                    width: "100%", marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
                    padding: "13px 16px", borderRadius: 12, border: "1.5px solid #cbd5e1", background: "#fff",
                    fontSize: 15, fontWeight: 500, color: "#334155", cursor: googleReady ? "pointer" : "default", opacity: googleReady && !busy ? 1 : 0.5,
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    <path d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4" />
                    <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853" />
                    <path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05" />
                    <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335" />
                  </svg>
                  {t("reauth.google")}
                </button>
                {phoneSignIn && (
                  <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
                    <div style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
                    <span style={{ fontSize: 12, color: "#94a3b8", fontWeight: 500 }}>{t("signIn.orPhone")}</span>
                    <div style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
                  </div>
                )}
              </>
            )}

            {!phoneSignIn && (
              <p role="status" style={{ fontSize: 13, color: "#475569", padding: "10px 12px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, marginBottom: 16 }}>
                {t("signIn.phoneUnavailable")}
              </p>
            )}

            {phoneSignIn && (
              <form onSubmit={sendCode}>
                <label htmlFor="reauth-phone" style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#374151", marginBottom: 6 }}>
                  {t("signIn.phoneLabel")}
                </label>
                <input
                  id="reauth-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => { setPhone(e.target.value); setError(null); }}
                  placeholder="+91 98765 43210"
                  style={{ ...inputStyle, marginBottom: 6 }}
                />
                <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px" }}>{t("signIn.phoneHint")}</p>
                {error && <div style={{ fontSize: 13, color: "#b91c1c", marginBottom: 12, padding: "8px 12px", background: "#fef2f2", borderRadius: 8 }}>{error}</div>}
                <button type="submit" disabled={busy || phone.replace(/\D/g, "").length < 8} style={primaryButton(busy || phone.replace(/\D/g, "").length < 8)}>
                  {busy ? t("signIn.sending") : t("signIn.send")}
                </button>
                <p style={{ fontSize: 12, color: "#64748b", textAlign: "center", margin: "10px 0 0" }}>{t("signIn.note")}</p>
              </form>
            )}

            {!phoneSignIn && error && <div style={{ fontSize: 13, color: "#b91c1c", marginTop: 12, padding: "8px 12px", background: "#fef2f2", borderRadius: 8 }}>{error}</div>}

            {canDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                style={{ width: "100%", marginTop: 12, padding: "12px", background: "transparent", color: "#64748b", border: "1px solid #e2e8f0", borderRadius: 12, fontSize: 14, cursor: "pointer" }}
              >
                {t("reauth.later")}
              </button>
            )}
          </>
        ) : (
          <form onSubmit={verifyCode}>
            <div style={{ fontSize: 13, color: "#64748b", marginBottom: 12 }}>
              {t("signIn.codeSent")} <bdi dir="ltr" style={{ fontWeight: 600, color: "#334155" }}>{phone}</bdi>
              <button type="button" onClick={() => { setStep("phone"); setOtp(""); setError(null); }} style={{ ...linkButton, marginInlineStart: 8 }}>
                {t("signIn.changeNumber")}
              </button>
            </div>
            <label htmlFor="reauth-code" style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#374151", marginBottom: 6 }}>{t("signIn.codeLabel")}</label>
            <input
              id="reauth-code"
              ref={otpInputRef}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              dir="ltr"
              maxLength={6}
              value={otp}
              onChange={(e) => { setOtp(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(null); }}
              placeholder="• • • • • •"
              style={{ ...inputStyle, padding: "14px", fontSize: 22, letterSpacing: 8, textAlign: "center", marginBottom: 16 }}
            />
            {error && <div style={{ fontSize: 13, color: "#b91c1c", marginBottom: 12, padding: "8px 12px", background: "#fef2f2", borderRadius: 8 }}>{error}</div>}
            <button type="submit" disabled={busy || otp.length !== 6} style={{ ...primaryButton(busy || otp.length !== 6), marginBottom: 12 }}>
              {busy ? t("signIn.verifying") : t("signIn.verify")}
            </button>
            <div style={{ textAlign: "center", fontSize: 13, color: "#64748b" }}>
              {countdown > 0 ? (
                <span>{fill(t("reauth.resendIn"), countdown)}</span>
              ) : (
                <button type="button" onClick={() => { setStep("phone"); setOtp(""); setError(null); }} style={linkButton}>
                  {t("reauth.resend")}
                </button>
              )}
            </div>
          </form>
        )}
      </div>

      <style>{`
        @keyframes slideUp {
          from { transform: translateY(100%); opacity: 0; }
          to   { transform: translateY(0);    opacity: 1; }
        }
        @media (min-width: 640px) {
          .reauth-sheet {
            bottom: auto !important;
            top: 50% !important;
            left: 50% !important;
            right: auto !important;
            transform: translate(-50%, -50%) !important;
            border-radius: 20px !important;
            animation: fadeIn 0.2s ease !important;
          }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translate(-50%, -48%); }
          to   { opacity: 1; transform: translate(-50%, -50%); }
        }
      `}</style>
    </>
  );
}
