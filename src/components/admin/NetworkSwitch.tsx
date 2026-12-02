"use client";

/** Network hospital Yes / No in the admin Hospitals tab, backed by the provider agreements. */
import { useState } from "react";

import { buildNetworkRequest } from "./network-request";
import { YesNoSwitch } from "./YesNoSwitch";

type NetworkHospital = { id: string; name: string; networkTierCode?: string | null; networkAgreementId?: string | null };

export function NetworkSwitch({ hospital, onChanged, onMessage }: {
  hospital: NetworkHospital;
  /** the new state once saved: the tier and agreement, or null when removed */
  onChanged: (next: { networkTierCode: string; networkAgreementId: string } | null) => void;
  onMessage: (message: { type: "success" | "error"; text: string }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const member = Boolean(hospital.networkTierCode);

  async function toggle() {
    const join = !member;
    const question = join
      ? `Add "${hospital.name}" to the EasyHeals Network as a Network Partner? It will also be marked verified, as on the Providers page.`
      : `Remove "${hospital.name}" from the EasyHeals Network?`;
    if (!globalThis.confirm(question)) return;
    const request = buildNetworkRequest(hospital, join);
    if (!request) {
      onMessage({ type: "error", text: "This hospital's network agreement was not found. Open the Providers page to change it." });
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/admin/providers/network", {
        method: request.method,
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request.body),
      });
      const result = (await response.json().catch(() => ({}))) as { agreementId?: string; message?: string; error?: string };
      if (!response.ok) {
        onMessage({ type: "error", text: result.error ?? "Could not change the network status." });
        return;
      }
      onChanged(join && result.agreementId ? { networkTierCode: "basic", networkAgreementId: result.agreementId } : null);
      onMessage({ type: "success", text: result.message ?? (join ? "Added to the EasyHeals Network." : "Removed from the EasyHeals Network.") });
    } catch {
      onMessage({ type: "error", text: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return <YesNoSwitch on={member} busy={busy} label={`${hospital.name} is in the EasyHeals Network`} onToggle={() => void toggle()} />;
}
