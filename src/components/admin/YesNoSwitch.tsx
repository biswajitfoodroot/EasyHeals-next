"use client";

/** A plain Yes / No switch for admin tables. The tap target is at least 44 px high. */
export function YesNoSwitch({ on, busy, label, onToggle }: {
  on: boolean; busy?: boolean; label: string; onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy}
      onClick={onToggle}
      className="inline-flex items-center gap-2 min-h-[44px] pr-2 disabled:opacity-50"
    >
      <span className={`relative inline-block w-10 h-6 rounded-full transition-colors ${on ? "bg-sky-600" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`} />
      </span>
      <span className="text-sm font-semibold text-slate-700">{on ? "Yes" : "No"}</span>
    </button>
  );
}
