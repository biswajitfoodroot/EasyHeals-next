"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";

import { useTranslations } from "@/i18n/LocaleContext";
import AuthBookingModal, { type BookingDoctor } from "@/components/AuthBookingModal";
import { InternationalPanel } from "@/components/InternationalPanel";
import { isAbroad, useVisitorCountry } from "@/hooks/useVisitorCountry";
import { ContributeModal } from "@/components/contribute/ContributeModal";
import EasyHealsNetworkBadge from "@/components/profiles/EasyHealsNetworkBadge";
import RevealPhone from "@/components/common/RevealPhone";
import NetworkMatchBlock from "@/components/profiles/NetworkMatchBlock";
import type { NetworkMatchCard } from "@/lib/network-match";
import { ReferencesEditsPanel } from "@/components/profiles/ReferencesEditsPanel";
import styles from "@/components/profiles/profiles.module.css";
import type { SearchResult } from "@/components/phase1/types";

type AffiliatedDoctor = {
  id: string;
  slug: string;
  name: string;
  specialization: string | null;
  specialties: string[];
  qualifications: string[];
  avatarUrl: string | null;
  yearsOfExperience: number | null;
  rating: number;
  reviewCount: number;
  verified: boolean;
  role: string;
  schedule: Record<string, unknown> | null;
  feeMin: number | null;
  feeMax: number | null;
  isPrimary: boolean;
  profileUrl: string;
};

type NearbyHospital = {
  id: string;
  name: string;
  slug: string;
  city: string;
  state: string | null;
  rating: number;
  specialties: string[];
  addressLine1: string | null;
  latitude: number | null;
  longitude: number | null;
  profileUrl: string;
  mapUrl: string;
};

type HospitalPackage = {
  id: string;
  packageName: string;
  procedureName: string | null;
  department: string | null;
  priceMin: number | null;
  priceMax: number | null;
  currency: string;
  lengthOfStay: string | null;
  inclusions: string[];
};

type HospitalPayload = {
  id: string;
  slug: string;
  name: string;
  city: string;
  state: string | null;
  addressLine1: string | null;
  addressLabel: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  description: string | null;
  rating: number;
  reviewCount: number;
  specialties: string[];
  facilities: string[];
  photos: string[];
  accreditations: string[];
  workingHours: Record<string, unknown> | null;
  feesRange: Record<string, unknown> | null;
  map: {
    embedUrl: string;
    directionsUrl: string;
  };
};

type PatientReview = {
  id: string;
  patientName: string;
  rating: number;
  title: string | null;
  body: string | null;
  visitDate: string | null;
  createdAt: string | null;
};

type HospitalProfileClientProps = {
  data: {
    hospital: HospitalPayload;
    packages: HospitalPackage[];
    doctors: AffiliatedDoctor[];
    nearbyHospitals: NearbyHospital[];
    reviews: PatientReview[];
    networkTierCode?: string | null;
    /** EasyHeals network hospitals with the same departments (replaces the old nearby list) */
    networkMatches?: NetworkMatchCard[];
  };
};

const TABS = ["overview", "doctors", "packages", "reviews"] as const;
type TabKey = (typeof TABS)[number];

function ratingText(rating: number, count: number) {
  // When no real reviews yet, show 4.0 (New) per Bayesian prior
  if (count === 0) return "4.0 (New)";
  return `${rating.toFixed(1)} (${count.toLocaleString("en-IN")})`;
}

// ── Working-hours helpers (handles both legacy flat strings and new structured format) ──

const WH_DAY_ORDER: [string, string][] = [
  ["monday","Mon"],["tuesday","Tue"],["wednesday","Wed"],
  ["thursday","Thu"],["friday","Fri"],["saturday","Sat"],["sunday","Sun"],
];

function whFormatSlot(val: unknown): string {
  if (!val) return "—";
  if (typeof val === "string") {
    const norm = val.toLowerCase();
    if (norm === "closed") return "Closed";
    if (norm === "open24h" || norm === "24h" || norm === "24/7") return "Open 24 hrs";
    return val;
  }
  if (typeof val === "object" && !Array.isArray(val)) {
    const v = val as { open?: string; close?: string; closed?: boolean; open24h?: boolean };
    if (v.open24h === true || (v.open === "00:00" && v.close === "00:00")) return "Open 24 hrs";
    if (v.closed) return "Closed";
    if (v.open && v.close) return `${v.open} – ${v.close}`;
  }
  return String(val);
}

// One-line summary shown in the hero strip (today's status or first available day).
function whHeroLine(wh: Record<string, unknown>): string {
  const dayKeys = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
  const todayKey = dayKeys[new Date().getDay()] ?? "monday";
  const todayVal = wh[todayKey];
  if (todayVal !== undefined) {
    const slot = whFormatSlot(todayVal);
    if (slot === "Closed") return "Closed today";
    if (slot === "Open 24 hrs") return "Open 24/7";
    return `Open today · ${slot}`;
  }
  // Fallback: first entry that looks like a schedule string
  const first = Object.entries(wh)[0];
  if (first) return `${first[0]}: ${whFormatSlot(first[1])}`;
  return "Open";
}

// Full table rendered in the sidebar.
function WorkingHoursTable({ wh }: { wh: Record<string, unknown> }) {
  // Detect whether this is the new structured format (keys are full day names)
  // or legacy flat format (arbitrary keys like "Mon-Fri", "Weekends" etc.)
  const isStructured = WH_DAY_ORDER.some(([key]) => key in wh);

  if (isStructured) {
    return (
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
        <tbody>
          {WH_DAY_ORDER.map(([key, label]) => {
            const slot = whFormatSlot(wh[key]);
            const closed = slot === "Closed" || !wh[key];
            const is24h = slot === "Open 24 hrs";
            return (
              <tr key={key} style={{ borderBottom: "1px solid #f1f5f3" }}>
                <td style={{ padding: "4px 0", fontWeight: 600, color: "#374151", width: "40px" }}>{label}</td>
                <td style={{ padding: "4px 0", textAlign: "right" }}>
                  {closed ? (
                    <span style={{ color: "#9ca3af" }}>Closed</span>
                  ) : is24h ? (
                    <span style={{ color: "#059669", fontWeight: 600, fontSize: "12px", background: "#ecfdf5", padding: "1px 7px", borderRadius: "10px", border: "1px solid #a7f3d0" }}>24h</span>
                  ) : (
                    <span style={{ color: "#111827" }}>{slot}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  // Legacy flat format — render as simple key: value lines
  return (
    <>{Object.entries(wh).map(([k, v]) => (
      <p key={k} style={{ margin: "2px 0", fontSize: "13px" }}>
        <span style={{ fontWeight: 600 }}>{k}:</span> {whFormatSlot(v)}
      </p>
    ))}</>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const HOSPITAL_STOP_WORDS = new Set(["hospital", "care", "clinic", "centre", "center", "medical", "multi", "speciality", "specialty", "and", "the", "a"]);

function hospitalEmblemText(name: string): string {
  const words = name.trim().split(/\s+/).filter(w => !HOSPITAL_STOP_WORDS.has(w.toLowerCase()) && w.length > 1);
  if (words.length === 0) return name.slice(0, 2).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function docAvatarColor(name: string): string {
  return String(name.charCodeAt(0) % 8);
}

const facilityIcons: Record<string, string> = {
  emergency: "🚑",
  "24x7 emergency": "🚑",
  icu: "🛏️",
  pharmacy: "💊",
  "blood bank": "🩸",
  parking: "🅿️",
  wifi: "📶",
  ambulance: "🚑",
  cafeteria: "☕",
  canteen: "☕",
  atm: "🏧",
  laboratory: "🔬",
  lab: "🔬",
  "x-ray": "🩻",
  mri: "🧲",
  wheelchair: "♿",
  lift: "🛗",
};

const accreditationIcons: Record<string, string> = {
  nabh: "🥇",
  nabl: "🔬",
  jci: "🌎",
  iso: "🎖️",
};

function PictorialListItem({ text, type }: { text: string; type: "facility" | "accreditation" }) {
  const lower = text.toLowerCase();
  const map = type === "facility" ? facilityIcons : accreditationIcons;
  // Match key by substring if exact match fails
  const iconKey = Object.keys(map).find(k => lower.includes(k));
  const icon = iconKey ? map[iconKey] : "✔️";

  return (
    <div className={styles.pictorialItem}>
      <div className={styles.pictorialIcon}>{icon}</div>
      <span className={styles.pictorialText}>{text}</span>
    </div>
  );
}

export function HospitalProfileClient({ data }: HospitalProfileClientProps) {
  const { t } = useTranslations();
  const [tab, setTab] = useState<TabKey>("overview");
  const [modalOpen, setModalOpen] = useState(false);
  const abroad = isAbroad(useVisitorCountry().country);
  const [contributeOpen, setContributeOpen] = useState(false);
  const [showAllSpecialties, setShowAllSpecialties] = useState(false);

  // Review submission form state
  const [reviewName, setReviewName] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Auto-open booking modal when ?book=1 or ?contact=1 is in URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("book") || params.has("contact")) setModalOpen(true);
  }, []);
  const [doctorSearch, setDoctorSearch] = useState("");
  const [packageSearch, setPackageSearch] = useState("");

  const visibleDoctors = useMemo(() => {
    const q = doctorSearch.trim().toLowerCase();
    if (!q) return data.doctors;
    return data.doctors.filter((d) =>
      d.name.toLowerCase().includes(q) ||
      (d.specialization ?? "").toLowerCase().includes(q) ||
      d.specialties.some((s) => s.toLowerCase().includes(q))
    );
  }, [data.doctors, doctorSearch]);

  const visiblePackages = useMemo(() => {
    const q = packageSearch.trim().toLowerCase();
    if (!q) return data.packages;
    return data.packages.filter((p) =>
      p.packageName.toLowerCase().includes(q) ||
      (p.procedureName ?? "").toLowerCase().includes(q) ||
      (p.department ?? "").toLowerCase().includes(q)
    );
  }, [data.packages, packageSearch]);

  const titleMeta = useMemo(
    () =>
      [
        data.hospital.city,
        data.hospital.state,
        `★ ${ratingText(data.hospital.rating, data.hospital.reviewCount)}`,
      ]
        .filter(Boolean)
        .join(" · "),
    [data.hospital.city, data.hospital.reviewCount, data.hospital.rating, data.hospital.state],
  );

  const contributeTarget: SearchResult = {
    id: data.hospital.id,
    type: "hospital",
    name: data.hospital.name,
    slug: data.hospital.slug,
    city: data.hospital.city,
    state: data.hospital.state,
    rating: data.hospital.rating,
    verified: true,
    communityVerified: true,
    specialties: data.hospital.specialties,
    source: "db",
    score: data.hospital.rating,
    description: data.hospital.description,
    profileUrl: `/hospitals/${data.hospital.slug}`,
    phone: data.hospital.phone,
  };

  const tabLabels: Record<TabKey, string> = {
    overview: t("doctor.tabOverview"),
    doctors:  t("hospital.tabDoctors"),
    packages: t("hospital.tabPackagesShort"),
    reviews:  t("hospital.tabReviews"),
  };

  const tabIcons: Record<TabKey, string> = {
    overview: "🏥",
    doctors:  "👨‍⚕️",
    packages: "📦",
    reviews:  "⭐",
  };

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link href="/">{t("common.home")}</Link>
          <span>/</span>
          <Link href="/hospitals">{t("nav.hospitals")}</Link>
          <span>/</span>
          <span>{data.hospital.name}</span>
        </nav>

        {/* ── Photo Gallery ── */}
        {data.hospital.photos && data.hospital.photos.length > 0 && (
          <div className={styles.galleryWrap}>
            <div className={styles.galleryScroll}>
              {data.hospital.photos.map((photo, index) => (
                <div key={index} className={styles.galleryItem}>
                  <Image 
                    src={photo} 
                    alt={`${data.hospital.name} facility photo ${index + 1}`} 
                    fill 
                    className={styles.galleryImage} 
                    sizes="(max-width: 640px) 100vw, 80vw"
                    priority={index === 0}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══ HERO ══════════════════════════════════════════════════════════════ */}
        <header className={styles.hero}>
          <div className={styles.heroTop}>
            {/* Identity Column */}
            <div className={styles.heroInfo}>

              {/* Emblem + name group */}
              <div className={styles.heroProfile}>
                <div className={styles.hospitalEmblem} aria-hidden="true">
                  {hospitalEmblemText(data.hospital.name)}
                </div>
                <div className={styles.heroProfileText}>
                  <div className={styles.heroMeta}>
                    {data.networkTierCode && (
                      <EasyHealsNetworkBadge tierCode={data.networkTierCode} compact />
                    )}
                    {!data.networkTierCode && (
                      <span className={styles.heroVerifiedBadge}>{t("networkMatch.badgeListed")}</span>
                    )}
                    <span className={styles.heroRatingBadge}>
                      ★ {ratingText(data.hospital.rating, data.hospital.reviewCount)}
                    </span>
                  </div>
                  <h1 className={styles.title}>{data.hospital.name}</h1>
                  <p className={styles.subtitle}>
                    📍 {data.hospital.city}{data.hospital.state ? `, ${data.hospital.state}` : ""}
                  </p>
                </div>
              </div>

              {/* Quick facts strip */}
              <div className={styles.heroFacts}>
                {data.hospital.phone && (data.networkTierCode ? (
                  <a href={`tel:${data.hospital.phone}`} className={styles.heroFact}>
                    <span className={styles.heroFactIcon}>📞</span>
                    <span>{data.hospital.phone}</span>
                  </a>
                ) : (
                  <RevealPhone phone={data.hospital.phone} className={styles.heroFact} />
                ))}
                {data.hospital.website && (
                  <a href={data.hospital.website} target="_blank" rel="noreferrer" className={styles.heroFact}>
                    <span className={styles.heroFactIcon}>🌐</span>
                    <span>Website</span>
                  </a>
                )}
                {data.hospital.addressLine1 && (
                  <span className={styles.heroFact}>
                    <span className={styles.heroFactIcon}>📌</span>
                    <span>{data.hospital.addressLine1}</span>
                  </span>
                )}
                {data.hospital.workingHours && (
                  <span className={styles.heroFact}>
                    <span className={styles.heroFactIcon}>🕐</span>
                    <span>{whHeroLine(data.hospital.workingHours)}</span>
                  </span>
                )}
              </div>

              {/* About */}
              <p className={styles.heroDescription}>
                {data.hospital.description ?? t("hospital.descriptionPending")}
              </p>

              {/* Facilities */}
              {data.hospital.facilities.length > 0 && (
                <div className={styles.heroPillRow}>
                  <span className={styles.heroPillRowLabel}>Facilities</span>
                  {data.hospital.facilities.slice(0, 8).map((f) => (
                    <span key={f} className={styles.heroPill}>{f}</span>
                  ))}
                </div>
              )}

              {/* Accreditations */}
              {data.hospital.accreditations.length > 0 && (
                <div className={styles.heroPillRow}>
                  <span className={styles.heroPillRowLabel}>Accreditations</span>
                  {data.hospital.accreditations.map((a) => (
                    <span key={a} className={`${styles.heroPill} ${styles.heroPillAccred}`}>🏅 {a}</span>
                  ))}
                </div>
              )}
            </div>

            {/* Action Card */}
            <div className={styles.actionCard}>
              <div className={styles.actionCardRating}>
                <span className={styles.actionCardRatingVal}>
                  {ratingText(data.hospital.rating, data.hospital.reviewCount).split(" ")[0]}
                </span>
                <div className={styles.actionCardRatingMeta}>
                  <span className={styles.actionCardStars}>
                    {"★".repeat(Math.round(data.hospital.rating))}{"☆".repeat(5 - Math.round(data.hospital.rating))}
                  </span>
                  <span className={styles.actionCardRatingCount}>
                    {data.hospital.reviewCount > 0 ? `${data.hospital.reviewCount.toLocaleString("en-IN")} reviews` : "New"}
                  </span>
                </div>
              </div>
              <div className={styles.actionsMain}>
                <button type="button" className={styles.primaryAction} onClick={() => setModalOpen(true)}>
                  📅 {data.networkTierCode ? t("common.bookAppointment") : t("networkMatch.helpButton")}
                </button>
                {data.hospital.phone ? (data.networkTierCode ? (
                  <a href={`tel:${data.hospital.phone}`} className={styles.secondaryAction}>
                    📞 {t("common.callNow")}
                  </a>
                ) : (
                  <RevealPhone phone={data.hospital.phone} className={styles.secondaryAction} />
                )) : null}
              </div>
              <InternationalPanel onOpen={() => setModalOpen(true)} subject={data.hospital.name} />
              <div className={styles.actionsTertiary}>
                <a href={data.hospital.map.directionsUrl} target="_blank" rel="noreferrer">
                  📍 {t("common.getDirections")}
                </a>
                <button type="button" onClick={() => setContributeOpen(true)}>
                  ✏️ {t("common.suggestEdit")}
                </button>
              </div>
            </div>
          </div>

          {/* ── Stats + Specialties meta bar ── */}
          <div className={styles.heroBottom}>
            <div className={styles.heroStats}>
              {data.doctors.length > 0 && (
                <div className={styles.heroStat}>
                  <span className={styles.heroStatVal}>{data.doctors.length}</span>
                  <span className={styles.heroStatLab}>Doctors</span>
                </div>
              )}
              <div className={styles.heroStat}>
                <span className={styles.heroStatVal}>{data.hospital.specialties.length || "—"}</span>
                <span className={styles.heroStatLab}>Specialties</span>
              </div>
              <div className={styles.heroStat}>
                <span className={styles.heroStatVal}>{ratingText(data.hospital.rating, data.hospital.reviewCount).split(" ")[0]}</span>
                <span className={styles.heroStatLab}>★ Rating</span>
              </div>
              {data.packages.length > 0 && (
                <div className={styles.heroStat}>
                  <span className={styles.heroStatVal}>{data.packages.length}</span>
                  <span className={styles.heroStatLab}>Packages</span>
                </div>
              )}
            </div>
            {data.hospital.specialties.length > 0 && (
              <div className={styles.heroSpecialties}>
                {(showAllSpecialties ? data.hospital.specialties : data.hospital.specialties.slice(0, 6)).map((s) => (
                  <span key={s} className={styles.heroSpecialtyPill}>{s}</span>
                ))}
                {!showAllSpecialties && data.hospital.specialties.length > 6 && (
                  <button type="button" onClick={() => setShowAllSpecialties(true)} className={styles.heroSpecialtyMore}>
                    +{data.hospital.specialties.length - 6} more
                  </button>
                )}
              </div>
            )}
          </div>
        </header>
      </div>

      {/* Outside the network: EasyHeals network hospitals with the same departments, high on the page */}
      {!data.networkTierCode && (
        <div className={styles.container}>
          <NetworkMatchBlock kind="hospitals" items={data.networkMatches ?? []} />
        </div>
      )}

      {/* ── Tab Nav ── */}
      <div className={styles.container}>
        <nav className={styles.anchorNav} role="tablist" aria-label="Hospital profile sections">
          {TABS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={styles.anchorLink}
              style={tab === key
                ? { background: "#E6F5EC", color: "#1B8A4A", fontWeight: 700 }
                : undefined}
            >
              {tabIcons[key]} {tabLabels[key]}
            </button>
          ))}
        </nav>
      </div>

      {/* ── Tab Content ── */}
      <div className={styles.container} style={{ minWidth: 0, marginTop: "24px", marginBottom: "8px" }}>

        {/* ══════════════════════════════
            TAB: Overview
        ══════════════════════════════ */}
        {tab === "overview" && (
          <div className={styles.overviewMain} style={{ minWidth: 0, overflow: "hidden" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "36px 40px" }}>

              {/* Highlights */}
              <div>
                <p className={styles.sidebarCardTitle}>✦ Highlights</p>
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ fontSize: "20px" }}>⭐</span>
                    <div>
                      <p style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#1A2B23" }}>
                        {ratingText(data.hospital.rating, data.hospital.reviewCount)}
                      </p>
                      <p style={{ margin: 0, fontSize: "11px", color: "#8FA39A" }}>{t("common.rating")}</p>
                    </div>
                  </div>
                  {data.doctors.length > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span style={{ fontSize: "20px" }}>👨‍⚕️</span>
                      <div>
                        <p style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#1A2B23" }}>{data.doctors.length}</p>
                        <p style={{ margin: 0, fontSize: "11px", color: "#8FA39A" }}>{t("common.doctors")}</p>
                      </div>
                    </div>
                  )}
                  {data.hospital.specialties.length > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span style={{ fontSize: "20px" }}>🩺</span>
                      <div>
                        <p style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#1A2B23" }}>{data.hospital.specialties.length}</p>
                        <p style={{ margin: 0, fontSize: "11px", color: "#8FA39A" }}>Specialties</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Contact */}
              {(data.hospital.phone || data.hospital.email || data.hospital.website || data.hospital.addressLine1) && (
                <div>
                  <p className={styles.sidebarCardTitle}>📞 {t("common.contact")}</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {data.hospital.phone && (data.networkTierCode ? (
                      <a href={`tel:${data.hospital.phone}`} className={styles.contactValue}>{data.hospital.phone}</a>
                    ) : (
                      <RevealPhone phone={data.hospital.phone} className={styles.contactValue} icon="" />
                    ))}
                    {data.hospital.email && (
                      <a href={`mailto:${data.hospital.email}`} className={styles.contactValue}>{data.hospital.email}</a>
                    )}
                    {data.hospital.website && (
                      <a href={data.hospital.website} target="_blank" rel="noreferrer" className={styles.contactValue}>
                        {data.hospital.website.replace(/^https?:\/\//, "").split("/")[0]}
                      </a>
                    )}
                    {data.hospital.addressLine1 && (
                      <p style={{ margin: 0, fontSize: "13px", color: "#5A7367" }}>{data.hospital.addressLine1}</p>
                    )}
                  </div>
                </div>
              )}

              {/* Working Hours */}
              {data.hospital.workingHours && (
                <div>
                  <p className={styles.sidebarCardTitle}>🕐 {t("common.workingHours")}</p>
                  <div className={styles.sidebarCardBody}>
                    <WorkingHoursTable wh={data.hospital.workingHours} />
                  </div>
                </div>
              )}

              {/* Accreditations */}
              {data.hospital.accreditations.length > 0 && (
                <div>
                  <p className={styles.sidebarCardTitle}>🏅 Accreditations</p>
                  <div className={styles.tagRow}>
                    {data.hospital.accreditations.map((a) => (
                      <span key={a}><PictorialListItem text={a} type="accreditation" /></span>
                    ))}
                  </div>
                </div>
              )}

            </div>

            {/* Facilities — full pictorial grid */}
            {data.hospital.facilities.length > 0 && (
              <div style={{ marginTop: "28px" }}>
                <p className={styles.sidebarCardTitle}>🏨 Facilities</p>
                <div className={styles.pictorialGrid}>
                  {data.hospital.facilities.map((f) => (
                    <PictorialListItem key={f} text={f} type="facility" />
                  ))}
                </div>
              </div>
            )}

            {/* Specialties — full list */}
            {data.hospital.specialties.length > 0 && (
              <div style={{ marginTop: "28px" }}>
                <p className={styles.sidebarCardTitle}>🩺 All Specialties</p>
                <div className={styles.tagRow}>
                  {data.hospital.specialties.map((s) => <span key={s}>{s}</span>)}
                </div>
              </div>
            )}

            {/* Map embed */}
            {data.hospital.map.embedUrl && (
              <div style={{ marginTop: "28px" }}>
                <p className={styles.sidebarCardTitle}>🗺️ Location</p>
                <iframe
                  src={data.hospital.map.embedUrl}
                  width="100%"
                  height="260"
                  style={{ border: 0, borderRadius: "14px" }}
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  title={`Map for ${data.hospital.name}`}
                />
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════
            TAB: Doctors
        ══════════════════════════════ */}
        {tab === "doctors" && (
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div className={styles.panelHeaderIcon}>👨‍⚕️</div>
              <div>
                <h2 className={styles.panelTitle}>{t("hospital.affiliatedDoctors")}</h2>
                <p className={styles.panelHint}>{t("hospital.affiliatedDoctorsHint")}</p>
              </div>
            </div>

            <div className={styles.tabSearchControl}>
              <div className={styles.tabSearchRow}>
                <svg className={styles.tabSearchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
                </svg>
                <input
                  type="text"
                  placeholder={t("hospital.searchDoctors")}
                  className={styles.tabSearchInput}
                  value={doctorSearch}
                  onChange={(e) => setDoctorSearch(e.target.value)}
                  aria-label={t("hospital.searchDoctors")}
                />
                {doctorSearch && (
                  <button type="button" className={styles.tabSearchClear} onClick={() => setDoctorSearch("")}>✕</button>
                )}
              </div>
            </div>

            <div className={styles.sectionScrollBox}>
              <div className={styles.cardGrid}>
                {visibleDoctors.map((doctor) => (
                  <article key={doctor.id} className={styles.docCard} data-color={docAvatarColor(doctor.name)}>
                    <div className={styles.docCardHeader}>
                      <div className={styles.avatar} data-color={docAvatarColor(doctor.name)} aria-hidden="true">
                        {initials(doctor.name)}
                      </div>
                      <div className={styles.docCardIdentity}>
                        <h3 className={styles.docCardName}>{doctor.name}</h3>
                        <span className={styles.docCardRole}>{doctor.role}</span>
                      </div>
                    </div>
                    {doctor.specialization && (
                      <div className={styles.docCardSection}>
                        <span className={styles.docCardSectionLabel}>🩺 Specialization</span>
                        <span className={styles.docCardSpecValue}>{doctor.specialization}</span>
                      </div>
                    )}
                    {doctor.qualifications.length > 0 && (
                      <div className={styles.docCardSection}>
                        <span className={styles.docCardSectionLabel}>🎓 {t("doctor.qualifications")}</span>
                        <div className={styles.docCardQualPills}>
                          {doctor.qualifications.slice(0, 3).map((q) => (
                            <span key={q} className={styles.docCardQualPill}>{q}</span>
                          ))}
                          {doctor.qualifications.length > 3 && (
                            <span className={styles.docCardQualPillMore}>+{doctor.qualifications.length - 3}</span>
                          )}
                        </div>
                      </div>
                    )}
                    {doctor.specialties.length > 0 && (
                      <div className={styles.docCardSpecialties}>
                        {doctor.specialties.slice(0, 3).map((item) => (
                          <span key={`${doctor.id}-${item}`} className={styles.docCardSpecialtyTag}>{item}</span>
                        ))}
                        {doctor.specialties.length > 3 && (
                          <span className={styles.tagMore}>+{doctor.specialties.length - 3}</span>
                        )}
                      </div>
                    )}
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span className={styles.starRow}>
                        {(() => {
                          const effective = doctor.reviewCount === 0 && doctor.rating === 0 ? 4.0 : doctor.rating;
                          const full = Math.min(5, Math.round(effective));
                          return <>{"★".repeat(full)}{"☆".repeat(5 - full)}<span>{effective.toFixed(1)}{doctor.reviewCount > 0 ? ` (${doctor.reviewCount.toLocaleString("en-IN")})` : " (New)"}</span></>;
                        })()}
                      </span>
                      <span className={styles.verifiedBadge}>
                        {doctor.verified ? `✅ ${t("common.verified")}` : t("common.communityVerified")}
                      </span>
                    </div>
                    <div className={styles.docCardFooter}>
                      {doctor.yearsOfExperience ? (
                        <span className={styles.docCardExp}>
                          <span className={styles.docCardExpVal}>{doctor.yearsOfExperience}+</span> {t("common.yearsExp")}
                        </span>
                      ) : (
                        <span className={styles.docCardExpMuted}>⏳ {t("common.updating")}</span>
                      )}
                      <Link href={doctor.profileUrl} className={styles.docCardViewBtn}>{t("common.viewProfile")}</Link>
                    </div>
                  </article>
                ))}
                {visibleDoctors.length === 0 && (
                  <div className={styles.emptyStateCard}>
                    <div className={styles.emptyStateIcon}>👨‍⚕️</div>
                    <h3 className={styles.emptyStateTitle}>{t("common.noResults")}</h3>
                    <p className={styles.emptyStateBody}>Try a different search term or clear the filter.</p>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ══════════════════════════════
            TAB: Packages
        ══════════════════════════════ */}
        {tab === "packages" && (
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div className={styles.panelHeaderIcon}>📦</div>
              <div>
                <h2 className={styles.panelTitle}>{t("hospital.tabPackages")}</h2>
              </div>
            </div>
            <div className={styles.tabSearchControl}>
              <div className={styles.tabSearchRow}>
                <svg className={styles.tabSearchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
                </svg>
                <input
                  type="text"
                  placeholder={t("hospital.searchPackages")}
                  className={styles.tabSearchInput}
                  value={packageSearch}
                  onChange={(e) => setPackageSearch(e.target.value)}
                  aria-label={t("hospital.searchPackages")}
                />
                {packageSearch && (
                  <button type="button" className={styles.tabSearchClear} onClick={() => setPackageSearch("")}>✕</button>
                )}
              </div>
            </div>
            {visiblePackages.length === 0 ? (
              <div className={styles.emptyStateCard}>
                <div className={styles.emptyStateIcon}>📦</div>
                <h3 className={styles.emptyStateTitle}>{packageSearch ? t("hospital.noMatchingPackages") : t("hospital.noPackagesYet")}</h3>
                <p className={styles.emptyStateBody}>
                  {packageSearch ? t("hospital.noPackagesMatch").replace("{q}", packageSearch) : t("hospital.noPackages")}
                </p>
              </div>
            ) : (
              <div className={styles.sectionScrollBox}>
                <div className={styles.cardGrid}>
                  {visiblePackages.map((pkg) => (
                    <article key={pkg.id} className={styles.packageCard}>
                      <h3 className={styles.packageName}>{pkg.packageName}</h3>
                      {pkg.procedureName && <p className={styles.packageProcedure}>{pkg.procedureName}</p>}
                      {pkg.department && <span className={styles.packageDept}>{pkg.department}</span>}
                      <p className={styles.packagePrice}>
                        {pkg.priceMin || pkg.priceMax
                          ? `₹${pkg.priceMin?.toLocaleString("en-IN") ?? "–"} – ₹${pkg.priceMax?.toLocaleString("en-IN") ?? "–"}${pkg.currency !== "INR" ? ` ${pkg.currency}` : ""}`
                          : t("common.priceOnRequest")}
                      </p>
                      {pkg.lengthOfStay && <p className={styles.packageStay}>🛏 {t("common.stay")}: {pkg.lengthOfStay}</p>}
                      {pkg.inclusions.length > 0 && (
                        <ul className={styles.packageInclusions}>
                          {pkg.inclusions.slice(0, 4).map((inc) => (
                            <li key={inc} className={styles.packageInclusionItem}>{inc}</li>
                          ))}
                        </ul>
                      )}
                      <div className={styles.profileCardFooter}>
                        <button type="button" onClick={() => setModalOpen(true)} className={styles.directoryCardBook}>
                          {t("common.bookPackage")}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ══════════════════════════════
            TAB: Reviews
        ══════════════════════════════ */}
        {tab === "reviews" && (
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div className={styles.panelHeaderIcon}>⭐</div>
              <div>
                <h2 className={styles.panelTitle}>{t("hospital.ratingsTitle")}</h2>
                <p className={styles.panelHint}>
                  {t("common.currentScore")}: <strong>{ratingText(data.hospital.rating, data.hospital.reviewCount)}</strong>
                </p>
              </div>
            </div>

            {data.reviews.length > 0 && (
              <div className={styles.reviewList}>
                {data.reviews.map((review) => (
                  <article key={review.id} className={styles.reviewCard}
                    itemScope itemType="https://schema.org/Review">
                    <meta itemProp="itemReviewed" content={data.hospital.name} />
                    <div className={styles.reviewCardHeader}>
                      <div className={styles.reviewAuthorRow}>
                        <div className={styles.reviewAvatar} aria-hidden="true">
                          {review.patientName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className={styles.reviewAuthorName} itemProp="author" itemScope itemType="https://schema.org/Person">
                            <span itemProp="name">{review.patientName}</span>
                          </div>
                          {review.visitDate && (
                            <div className={styles.reviewVisitDate}>
                              Visited {new Date(review.visitDate).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className={styles.reviewStars} itemProp="reviewRating" itemScope itemType="https://schema.org/Rating">
                        <meta itemProp="bestRating" content="5" />
                        <meta itemProp="worstRating" content="1" />
                        {"★".repeat(Math.round(review.rating))}{"☆".repeat(5 - Math.round(review.rating))}
                        <span className={styles.reviewStarValue} itemProp="ratingValue">{review.rating.toFixed(1)}</span>
                      </div>
                    </div>
                    {review.title && <p className={styles.reviewTitle}>{review.title}</p>}
                    {review.body && <p className={styles.reviewBodyText} itemProp="reviewBody">{review.body}</p>}
                  </article>
                ))}
              </div>
            )}

            <div className={styles.reviewForm}>
              <h3 className={styles.reviewFormTitle}>
                {data.reviews.length > 0 ? t("common.writeReview") : t("common.beFirstReview")}
              </h3>
              {reviewSubmitted ? (
                <p className={styles.reviewSuccess}>✅ {t("common.reviewThankYou")}</p>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!reviewBody.trim() || !reviewName.trim()) return;
                    setReviewSubmitting(true);
                    setReviewError(null);
                    try {
                      const res = await fetch("/api/reviews", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          entityType: "hospital",
                          entityId: data.hospital.id,
                          patientName: reviewName,
                          rating: reviewRating,
                          title: reviewTitle || undefined,
                          body: reviewBody,
                        }),
                      });
                      if (!res.ok) {
                        const err = await res.json();
                        throw new Error(err.error ?? "Submission failed");
                      }
                      setReviewSubmitted(true);
                    } catch (err: unknown) {
                      setReviewError((err as Error).message);
                    } finally {
                      setReviewSubmitting(false);
                    }
                  }}
                  className={styles.reviewFormBody}
                >
                  <div className={styles.reviewFormRow}>
                    <input
                      required
                      value={reviewName}
                      onChange={(e) => setReviewName(e.target.value)}
                      placeholder="Your name *"
                      className={styles.reviewInput}
                    />
                    <select
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                      className={styles.reviewSelect}
                    >
                      {[5, 4, 3, 2, 1].map((r) => (
                        <option key={r} value={r}>{"★".repeat(r)} {r}/5</option>
                      ))}
                    </select>
                  </div>
                  <input
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    placeholder="Review title (optional)"
                    className={styles.reviewInput}
                  />
                  <textarea
                    required
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    placeholder="Share your experience (min 10 characters) *"
                    rows={4}
                    className={styles.reviewTextarea}
                  />
                  {reviewError && <p className={styles.reviewError}>{reviewError}</p>}
                  <button type="submit" disabled={reviewSubmitting} className={styles.reviewSubmitBtn}>
                    {reviewSubmitting ? t("common.submitting") : t("common.submitReview")}
                  </button>
                </form>
              )}
            </div>
          </section>
        )}

      </div>{/* end tab content container */}

      {/* ── References & Edits (always visible below tabs) ── */}
      <div className={styles.container} style={{ minWidth: 0, marginTop: "24px" }}>
        <ReferencesEditsPanel entityType="hospital" entityId={data.hospital.id} />
      </div>

      {/* ── Related: more EasyHeals network hospitals (network pages) ── */}
      {data.networkTierCode && (
        <div className={styles.container} style={{ minWidth: 0, marginTop: "40px" }}>
          <NetworkMatchBlock kind="hospitals" items={data.networkMatches ?? []} />
        </div>
      )}

      <div className={styles.mobileBar}>
        <button type="button" className={styles.mobilePrimary} onClick={() => setModalOpen(true)}>
          {abroad ? t("intlPanel.cta") : data.networkTierCode ? t("common.bookAppointment") : t("networkMatch.helpButton")}
        </button>
        {!abroad && data.hospital.phone ? (data.networkTierCode ? (
          <a href={`tel:${data.hospital.phone}`}>{t("common.callNow")}</a>
        ) : (
          <RevealPhone phone={data.hospital.phone} icon="" />
        )) : null}
      </div>

      <AuthBookingModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        hospitalId={data.hospital.id}
        hospitalName={data.hospital.name}
        isNetworkPartner={!!data.networkTierCode}
        hospitalPhone={data.hospital.phone ?? undefined}
        hospitalDoctors={data.doctors.map((d): BookingDoctor => ({
          id: d.id,
          name: d.name,
          specialty: d.specialization,
          avatarUrl: d.avatarUrl,
        }))}
      />

      <ContributeModal
        isOpen={contributeOpen}
        target={contributeTarget}
        onClose={() => setContributeOpen(false)}
      />
    </main>
  );
}
