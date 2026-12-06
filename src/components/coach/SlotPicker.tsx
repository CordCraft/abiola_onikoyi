"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { COACHING, SLOT_STORAGE_KEY } from "@/content/coaching";

// Office hours are fixed in Riyadh time (UTC+3 all year, no daylight saving),
// so every slot maps to a fixed UTC hour. The server renders Riyadh times; once
// mounted, the picker re-labels every slot in the visitor's own time zone and
// lists the next real dates, so nobody has to do time-zone maths to book.

const RIYADH_OFFSET = 3;
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type Slot = { utc: Date; riyadhLabel: string };

function nextSlots(from: Date, count: number): Slot[] {
  const out: Slot[] = [];
  // Walk forward day by day in Riyadh time.
  const riyadhNow = new Date(from.getTime() + RIYADH_OFFSET * 3600_000);
  for (let d = 0; out.length < count && d < 60; d++) {
    const day = new Date(Date.UTC(riyadhNow.getUTCFullYear(), riyadhNow.getUTCMonth(), riyadhNow.getUTCDate() + d));
    if (!COACHING.availability.days.includes(day.getUTCDay())) continue;
    for (const h of COACHING.availability.startHours) {
      const utc = new Date(day.getTime() + (h - RIYADH_OFFSET) * 3600_000);
      if (utc.getTime() - from.getTime() < 12 * 3600_000) continue; // 12h notice
      out.push({ utc, riyadhLabel: `${DAY_NAMES[day.getUTCDay()]} ${h}:00`, });
      if (out.length >= count) break;
    }
  }
  return out;
}

function fmt(d: Date, tz: string, opts: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, ...opts }).format(d);
}

// Minute clock and time zone as external stores: the server snapshot (0 and
// Riyadh) renders the static fallback, the client fills in real values.
function subscribeMinute(cb: () => void) {
  const t = setInterval(cb, 15_000);
  return () => clearInterval(t);
}
const noSubscribe = () => () => {};
function visitorTz() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Riyadh";
  } catch {
    return "Asia/Riyadh";
  }
}

export function SlotPicker() {
  const minute = useSyncExternalStore(subscribeMinute, () => Math.floor(Date.now() / 60_000), () => 0);
  const tz = useSyncExternalStore(noSubscribe, visitorTz, () => "Asia/Riyadh");
  const now = useMemo(() => (minute ? new Date(minute * 60_000) : null), [minute]);
  const [picked, setPicked] = useState<number | null>(null);

  const slots = useMemo(() => (now ? nextSlots(now, 15) : []), [now]);

  // Is the office open right now (a session hour in Riyadh)?
  const status = useMemo(() => {
    if (!now) return null;
    const r = new Date(now.getTime() + RIYADH_OFFSET * 3600_000);
    const open =
      COACHING.availability.days.includes(r.getUTCDay()) &&
      r.getUTCHours() >= COACHING.availability.startHours[0] &&
      r.getUTCHours() < COACHING.availability.endHour;
    const riyadhClock = `${String(r.getUTCHours()).padStart(2, "0")}:${String(r.getUTCMinutes()).padStart(2, "0")}`;
    return { open, riyadhClock };
  }, [now]);

  // "Etc/GMT-3" style ids read backwards to humans; show "GMT+3" for those.
  const tzLabel = useMemo(() => {
    if (!tz.startsWith("Etc/") && tz !== "UTC") return tz.replace(/_/g, " ");
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "shortOffset" })
        .formatToParts(now ?? new Date(0))
        .find((p) => p.type === "timeZoneName")?.value ?? tz;
    } catch {
      return tz;
    }
  }, [tz, now]);

  const chosen = picked !== null ? slots[picked] : null;
  const chosenText = chosen
    ? `${fmt(chosen.utc, tz, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} (${tzLabel}), which is ${chosen.riyadhLabel} Riyadh time`
    : "";

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b ed-rule pb-4">
        <p className="ed-label">
          {now ? <>Times shown in your zone · {tzLabel}</> : "Sunday to Wednesday and Saturday, 7pm to 10pm Riyadh (UTC+3)"}
        </p>
        {status && (
          <p className="ed-label flex items-center gap-2">
            <span className={`h-1.5 w-1.5 rounded-full ${status.open ? "ed-bg-signal" : "bg-[var(--ed-dim)]"}`} />
            {status.open ? "In session now" : "Off the clock"} · Riyadh {status.riyadhClock}
          </p>
        )}
      </div>

      {now ? (
        <div className="grid grid-cols-2 border-l ed-rule sm:grid-cols-3 lg:grid-cols-5">
          {slots.map((s, i) => {
            const active = picked === i;
            return (
              <button
                key={s.utc.toISOString()}
                type="button"
                onClick={() => setPicked(active ? null : i)}
                aria-pressed={active}
                className={`border-b border-r ed-rule px-4 py-4 text-left transition-colors ${
                  active ? "bg-[var(--ed-ink)] text-[var(--ed-bg)]" : "hover:bg-[rgb(237_234_227/0.04)]"
                }`}
              >
                <span className={`block font-mono text-[11px] uppercase tracking-wider ${active ? "opacity-60" : "ed-mute"}`}>
                  {fmt(s.utc, tz, { weekday: "short", day: "numeric", month: "short" })}
                </span>
                <span className="ed-serif mt-1 block text-3xl leading-none">
                  {fmt(s.utc, tz, { hour: "2-digit", minute: "2-digit" })}
                </span>
                <span className={`mt-1.5 block font-mono text-[10px] ${active ? "opacity-60" : "ed-dim"}`}>
                  {s.riyadhLabel.split(" ")[1]} Riyadh
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <ul className="grid border-l ed-rule sm:grid-cols-3">
          {["19:00", "20:00", "21:00"].map((t) => (
            <li key={t} className="border-b border-r ed-rule px-4 py-4">
              <span className="ed-serif text-3xl">{t}</span> <span className="ed-label">Riyadh</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-md text-sm ed-mute">
          {chosen ? (
            <>
              You picked <span className="text-[var(--ed-ink)]">{chosenText}</span>.
            </>
          ) : (
            "Pick a slot, pay, then send your proof. Thursdays and Fridays are off."
          )}
        </p>
        <a
          href="#pay"
          onClick={() => {
            if (chosen) sessionStorage.setItem(SLOT_STORAGE_KEY, chosenText);
            else sessionStorage.removeItem(SLOT_STORAGE_KEY);
            window.dispatchEvent(new Event("coach-slot"));
          }}
          className="ed-btn shrink-0 justify-center"
        >
          {chosen ? "Pay for this slot" : "Pay to book"} <span className="ed-arrow">→</span>
        </a>
      </div>
    </div>
  );
}
