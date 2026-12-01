"use client";

/** Medical tourism controls shown inside the main admin Hospitals tab. */
import { useCallback, useEffect, useState } from "react";

import { launchCity } from "@/lib/medical-tourism/options";

import { type Profile, ProfileForm } from "./Hospitals";
import { apiRequest, ghostClass, Notice } from "./shared";

export type Listing = Profile & { hospitalId: string; shown: boolean };

/** Saved profiles by hospital id. `listings` stays null until they have loaded. */
export function useMtListings(enabled: boolean) {
  const [listings, setListings] = useState<Map<string, Listing> | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    apiRequest<{ data: Listing[] }>("/hospitals?profiles=all")
      .then(({ data }) => {
        if (cancelled) return;
        setListings(new Map(data.map((item) => [item.hospitalId, item])));
        setError("");
      })
      .catch((reason: Error) => {
        if (!cancelled) setError(reason.message);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { listings, error, reload };
}

export function MtListingBadge({ listing }: { listing?: Listing }) {
  if (!listing?.ready) return null;
  return (
    <span className={`inline-block mt-1 mr-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${listing.shown ? "border-sky-200 bg-sky-50 text-sky-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
      {listing.shown ? "Medical Tourism" : "Medical Tourism: not showing"}
    </span>
  );
}

type RowHospital = { id: string; name: string; city: string; isActive: boolean; isPrivate?: boolean | null };

/** Reasons a hospital would stay hidden even when its profile is saved. */
function blockers(hospital: RowHospital): string[] {
  const reasons: string[] = [];
  if (!launchCity(hospital.city)) reasons.push(`${hospital.city} is not one of the six cities (Delhi, Mumbai, Chennai, Bangalore, Hyderabad, Kolkata), so it cannot be shown.`);
  if (!hospital.isActive) reasons.push("The hospital is inactive. Activate it to show it.");
  if (hospital.isPrivate === false) reasons.push("Only private hospitals are shown.");
  return reasons;
}

export function MtListingPanel({ hospital, listing, onSaved, onClose }: {
  hospital: RowHospital; listing?: Listing; onSaved: () => void; onClose: () => void;
}) {
  return (
    <div className="space-y-3">
      {blockers(hospital).map((reason) => <Notice key={reason} message={{ ok: false, text: reason }} />)}
      <ProfileForm key={hospital.id} hospital={{ ...hospital, profile: listing ?? null }} onSaved={onSaved} />
      <button type="button" className={ghostClass} onClick={onClose}>Close</button>
    </div>
  );
}
