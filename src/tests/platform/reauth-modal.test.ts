/** The session-expired window offers the same sign-in as the login page, in every language. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ReauthModal } from "@/components/ReauthModal";
import { LocaleProvider } from "@/i18n/LocaleContext";
import { dictionaries, LOCALES } from "@/i18n/translations";

const codes = LOCALES.map((locale) => locale.code);
const render = (code: string, props: { isExpired: boolean; phoneSignIn?: boolean; minutesRemaining?: number | null }) =>
  renderToStaticMarkup(createElement(LocaleProvider, { initialLocale: code as never }, createElement(ReauthModal, { minutesRemaining: null, onSuccess: () => {}, ...props })));

describe("session-expired window", () => {
  it("has its text in all 10 languages, with the same placeholders as English", () => {
    const english = dictionaries.en.reauth!;
    const ph = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const code of codes) {
      const section = (dictionaries as Record<string, { reauth?: Record<string, string> }>)[code].reauth;
      expect(section, code).toBeDefined();
      for (const [key, value] of Object.entries(english)) {
        expect(section![key], `${code}.${key}`).toBeTruthy();
        expect(ph(section![key]), `${code}.${key}`).toEqual(ph(value));
      }
    }
  });

  it("says the code comes on WhatsApp, never 'Send OTP', in every language", () => {
    for (const code of codes) {
      const html = render(code, { isExpired: true });
      const d = (dictionaries as Record<string, { signIn: { send: string }; reauth?: { expiredTitle: string } }>)[code];
      expect(html, code).toContain(d.reauth!.expiredTitle);
      expect(html, code).toContain(d.signIn.send);
      expect(html, code).not.toContain("Send OTP");
      expect(html, code).not.toMatch(/reauth\.|signIn\./); // no raw keys
    }
  });

  it("offers only Google when no WhatsApp channel is live, and a later button only as a warning", () => {
    const googleOnly = render("en", { isExpired: true, phoneSignIn: false });
    expect(googleOnly).not.toContain("reauth-phone");
    expect(googleOnly).toContain(dictionaries.en.signIn.phoneUnavailable);
    expect(render("en", { isExpired: true })).not.toContain(dictionaries.en.reauth!.later);
    const warning = renderToStaticMarkup(createElement(LocaleProvider, { initialLocale: "en" }, createElement(ReauthModal, { isExpired: false, minutesRemaining: 7, onSuccess: () => {}, onDismiss: () => {} })));
    expect(warning).toContain(dictionaries.en.reauth!.later);
    expect(warning).toContain("7 min");
  });
});
