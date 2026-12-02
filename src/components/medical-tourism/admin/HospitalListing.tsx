"use client";

/** Medical tourism Yes / No switch shown in the main admin Hospitals tab. */
import { useCallback, useEffect, useState } from "react";

import { YesNoSwitch } from "@/components/admin/YesNoSwitch";

import type { Profile } from "./Hospitals";
import { apiRequest } from "./shared";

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

type RowHospital = { id: string; name: string; city: string; isActive: boolean; isPrivate?: boolean | null };

/** Why a hospital set to Yes would still stay hidden from patients. */
function hiddenReasons(hospital: RowHospital): string[] {
  const reasons: string[] = [];
  if (!hospital.isActive) reasons.push("inactive");
  if (hospital.isPrivate === false) reasons.push("not private");
  return reasons;
}

/**
 * Yes / No: is the hospital shown on the medical tourism page? Saving keeps whatever
 * else is stored for the hospital (languages, accreditation, optional desk contact).
 */
export function MtListingToggle({ hospital, listing, onSaved, onError }: {
  hospital: RowHospital; listing?: Listing; onSaved: () => void; onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const on = Boolean(listing?.ready);
  const reasons = on ? hiddenReasons(hospital) : [];

  async function toggle() {
    setBusy(true);
    onError("");
    try {
      await apiRequest("/hospitals", "PUT", {
        hospitalId: hospital.id,
        ready: !on,
        deskPhone: listing?.deskPhone ?? "",
        deskEmail: listing?.deskEmail ?? "",
        languages: listing?.languages ?? [],
        services: listing?.services ?? [],
        accreditations: listing?.accreditations ?? [],
      });
      onSaved();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <YesNoSwitch on={on} busy={busy} label={`Show ${hospital.name} in Medical Tourism`} onToggle={() => void toggle()} />
      {reasons.length > 0 && <p className="text-[11px] text-amber-600">Not showing: {reasons.join(", ")}</p>}
    </div>
  );
}
