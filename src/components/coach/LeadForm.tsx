"use client";

import { useRef, useState } from "react";
import { LEAD_ROLES } from "@/lib/coaching/roles";
import { attribution } from "./track";

const field =
  "mt-2 w-full border-b ed-rule bg-transparent py-2 text-[15px] text-[var(--ed-ink)] outline-none placeholder:text-[var(--ed-dim)] focus:border-[var(--ed-signal)]";

/** The list for people not ready to pay today: e-mail, role, one goal. */
export function LeadForm() {
  const opened = useRef(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/coaching/lead", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: fd.get("email"),
          role: fd.get("role"),
          goal: fd.get("goal"),
          website: fd.get("website"),
          elapsedMs: opened.current ? Date.now() - opened.current : 0,
          ...attribution(),
        }),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(out.error || "Something went wrong. Please try again.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="ed-serif text-3xl leading-tight">
        You are on the list. <em className="ed-mute">Watch your inbox.</em>
      </p>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      onFocus={() => {
        if (!opened.current) opened.current = Date.now();
      }}
      className="grid gap-x-10 gap-y-7 sm:grid-cols-2"
    >
      <label className="block">
        <span className="ed-label">Your e-mail</span>
        <input name="email" type="email" required maxLength={200} autoComplete="email" className={field} />
      </label>
      <label className="block">
        <span className="ed-label">What you do</span>
        <select name="role" defaultValue="" className={`${field} [&>option]:text-black`}>
          <option value="">Choose one (optional)</option>
          {LEAD_ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>
      <label className="block sm:col-span-2">
        <span className="ed-label">One thing you want AI to take off your plate (optional)</span>
        <input name="goal" maxLength={500} placeholder="e.g. my weekly board update, sales follow-ups, my job search" className={field} />
      </label>
      <label className="hidden" aria-hidden="true">
        Website <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <div className="flex flex-col gap-4 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-md text-xs leading-relaxed ed-dim">
          One e-mail a week at most. Unsubscribe with one reply. Your address is never shared.
        </p>
        <button type="submit" disabled={busy} className="ed-btn shrink-0 justify-center disabled:opacity-50">
          {busy ? "Adding..." : "Join the list"} <span className="ed-arrow">→</span>
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm ed-signal sm:col-span-2">
          {error}
        </p>
      )}
    </form>
  );
}
