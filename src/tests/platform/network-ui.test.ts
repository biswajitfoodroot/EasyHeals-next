/** Network match, benefits, badges and "Get appointment help" (plan items 6, 7, 8, 11): rendered in every language. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/components/toast/ToastContext", () => ({ useToast: () => ({ toast: () => {} }) }));

import AuthBookingModal from "@/components/AuthBookingModal";
import RevealPhone from "@/components/common/RevealPhone";
import NetworkBenefits from "@/components/common/NetworkBenefits";
import EasyHealsNetworkBadge from "@/components/profiles/EasyHealsNetworkBadge";
import NetworkMatchBlock from "@/components/profiles/NetworkMatchBlock";
import { LocaleProvider } from "@/i18n/LocaleContext";
import { dictionaries, LOCALES } from "@/i18n/translations";
import type { NetworkMatchCard } from "@/lib/network-match";

const codes = LOCALES.map((locale) => locale.code);
const inLocale = (code: string, child: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(LocaleProvider, { initialLocale: code as never }, child));

const hospital: NetworkMatchCard = {
  kind: "hospital", id: "h1", name: "Manipal Hospitals Baner", url: "/hospitals/manipal-baner", city: "Pune", speciality: "Orthopaedics",
  yearsOfExperience: null, rating: 4.6, reviewCount: 120, tier: "partner", hospitalName: null, languages: [], procedures: ["Knee Replacement", "Hip Replacement"],
  reason: { kind: "treatment", treatment: "Knee Replacement", city: "Pune" },
};
const doctor: NetworkMatchCard = {
  kind: "doctor", id: "d1", name: "Dr Asha Rao", url: "/doctors/asha-rao", city: "Kolkata", speciality: "Cardiology",
  yearsOfExperience: 18, rating: null, reviewCount: 2, tier: "basic", hospitalName: "Desun Hospital", languages: ["English", "Bengali"], procedures: [],
  reason: { kind: "speciality-near", speciality: "Cardiology", city: "Kolkata", km: 42 },
};

describe("the new interface text", () => {
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  const english = dictionaries.en.networkMatch!;

  it("is complete in all 10 languages, and keeps the same placeholders as English", () => {
    expect(codes).toHaveLength(10);
    for (const code of codes) {
      const section = (dictionaries as Record<string, { networkMatch?: Record<string, string> }>)[code].networkMatch;
      expect(section, code).toBeDefined();
      for (const [key, value] of Object.entries(english)) {
        expect(section![key], `${code}.${key}`).toBeTruthy();
        expect(placeholders(section![key]), `${code}.${key}`).toEqual(placeholders(value));
      }
    }
  });
});

describe("network match block", () => {
  it.each(codes)("renders cleanly in %s: no missing text, no unfilled placeholders, no phone or email", (code) => {
    const html = inLocale(code, createElement("div", null,
      createElement(NetworkMatchBlock, { kind: "treatment", items: [hospital] }),
      createElement(NetworkMatchBlock, { kind: "doctors", items: [doctor] }),
      createElement(NetworkMatchBlock, { kind: "hospitals", items: [{ ...hospital, reason: { kind: "speciality-city", speciality: "Orthopaedics", city: "Pune" } }] }),
    ));
    expect(html).not.toContain("networkMatch.");
    expect(html).not.toMatch(/\{\w+\}/);
    expect(html).toContain("Manipal Hospitals Baner");
    expect(html).toContain("Dr Asha Rao");
    expect(html).toContain("Pune");
    expect(html).toContain("Kolkata");
    expect(html).toContain('href="/hospitals/manipal-baner?book=1"');
    expect(html).toContain('href="/doctors/asha-rao?book=1"');
    expect(html).not.toMatch(/tel:|mailto:|@/);
  });

  it("shows the reason, experience, languages and benefit in English", () => {
    const html = inLocale("en", createElement(NetworkMatchBlock, { kind: "doctors", items: [doctor] }));
    expect(html).toContain("Cardiology, about 42 km away (Kolkata)");
    expect(html).toContain("18 years of experience");
    expect(html).toContain("Speaks English, Bengali");
    expect(html).toContain("at Desun Hospital");
    expect(html).toContain("Appointment booking");
    expect(html).not.toContain("★"); // too few reviews: no rating shown
    expect(html).toContain("EasyHeals Network");
  });

  it("names a treatment only for a hospital that lists it, and shows a rating with reviews", () => {
    const html = inLocale("en", createElement(NetworkMatchBlock, { kind: "treatment", items: [hospital] }));
    expect(html).toContain("Offers Knee Replacement in Pune");
    expect(html).toContain("★ 4.6 (120 reviews)");
    expect(html).toContain("Knee Replacement");
    expect(html).toContain("Hospitalization support");
  });

  it("renders nothing when there is no match", () => {
    expect(inLocale("en", createElement(NetworkMatchBlock, { kind: "hospitals", items: [] }))).toBe("");
  });
});

describe("benefits and badge", () => {
  it("lists the four approved benefits", () => {
    const html = inLocale("en", createElement(NetworkBenefits));
    for (const text of ["Appointment booking", "Hospitalization support", "Help with prices", "Other options if needed"]) expect(html).toContain(text);
  });
  it.each(codes)("the network badge reads the same for every tier in %s", (code) => {
    const labels = ["premium", "partner", "basic", null].map((tier) => inLocale(code, createElement(EasyHealsNetworkBadge, { tierCode: tier, compact: true })).replace(/<[^>]+>/g, "").replace(/[^\p{L}\p{N} ]/gu, "").trim());
    expect(new Set(labels).size).toBe(1);
    expect(labels[0]).toContain("EasyHeals");
  });
});

describe("phone behind a tap and the help step", () => {
  const phone = "+91 98765 43210";

  it("does not put the number on the page until it is tapped", () => {
    const html = inLocale("en", createElement(RevealPhone, { phone }));
    expect(html).toContain("Show phone number");
    expect(html).not.toContain("98765");
    expect(html).not.toContain("tel:");
  });

  it("outside the network the booking modal offers help first, with the number behind a tap", () => {
    const html = inLocale("en", createElement(AuthBookingModal, { isOpen: true, onClose: () => {}, hospitalId: "h", hospitalName: "Plain Hospital", isNetworkPartner: false, hospitalPhone: phone }));
    expect(html).toContain("Get appointment help");
    expect(html).toContain("Continue");
    for (const text of ["Appointment booking", "Hospitalization support", "Help with prices", "Other options if needed"]) expect(html).toContain(text);
    expect(html).toContain("Show phone number");
    expect(html).not.toContain("98765");
    expect(html).not.toContain("contact this hospital directly");
  });

  it("inside the network the modal goes straight to booking", () => {
    const html = inLocale("en", createElement(AuthBookingModal, { isOpen: true, onClose: () => {}, hospitalId: "h", hospitalName: "Network Hospital", isNetworkPartner: true }));
    expect(html).not.toContain("Get appointment help");
    expect(html).toContain("Book Appointment");
  });

  it.each(codes)("the help step renders cleanly in %s", (code) => {
    const html = inLocale(code, createElement(AuthBookingModal, { isOpen: true, onClose: () => {}, hospitalId: "h", hospitalName: "Plain Hospital", isNetworkPartner: false, hospitalPhone: phone }));
    expect(html).not.toContain("networkMatch.");
    expect(html).not.toContain("98765");
  });
});
