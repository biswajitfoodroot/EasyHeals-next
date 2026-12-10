"use client";

import { useState } from "react";

import { ghostClass } from "@/components/medical-tourism/admin/shared";
import { CrmMatching } from "./CrmMatching";
import { Funnel } from "./Funnel";
import { HospitalList } from "./HospitalList";
import { HospitalPanel } from "./HospitalPanel";

type Tab = "list" | "mine" | "crm" | "funnel";

/** Hospital onboarding: who is talking to which hospital, what was agreed, and what the CRM knows. */
export function OnboardingAdmin({ role }: { role: string }) {
  const [tab, setTab] = useState<Tab>(role === "advisor" ? "mine" : "list");
  const [openId, setOpenId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "list", label: "All hospitals", show: role !== "advisor" },
    { id: "mine", label: "My hospitals", show: true },
    { id: "crm", label: "CRM matching", show: role === "owner" || role === "admin" },
    { id: "funnel", label: "Funnel and gaps", show: role !== "advisor" },
  ];

  return (
    <main className="mx-auto max-w-7xl p-4 sm:p-6 space-y-4">
      <header>
        <h1 className="text-xl font-bold text-slate-900">Hospital onboarding</h1>
        <p className="text-sm text-slate-600">From listed to signed. A hospital joins the network when the agreement is complete and the hospital accepts it online.</p>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Onboarding views">
        {tabs.filter((t) => t.show).map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}
            className={tab === t.id ? "min-h-[44px] px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold" : ghostClass}>
            {t.label}
          </button>
        ))}
      </nav>

      {(tab === "list" || tab === "mine") && <HospitalList key={tab} view={tab} version={version} onOpen={setOpenId} />}
      {tab === "crm" && <CrmMatching />}
      {tab === "funnel" && <Funnel onOpen={setOpenId} />}

      {openId && <HospitalPanel key={openId} hospitalId={openId} onClose={() => setOpenId(null)} onChanged={() => setVersion((v) => v + 1)} />}
    </main>
  );
}
