"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { COACHING, bookingHref } from "@/content/coaching";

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
      out.push({ utc, riyadhLabel: `${DAY_NAMES[day.getUTCDay()]} ${h}:00` });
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
    <div className="glass rounded-3xl p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-zinc-400">
            Office hours, shown in your time
          </p>
          <p className="mt-1 text-sm text-zinc-400">
            {now ? (
              <>
                Your zone: <span className="font-medium text-white">{tzLabel}</span>
              </>
            ) : (
              "Sunday to Wednesday and Saturday, 7pm to 10pm Riyadh time (UTC+3)"
            )}
          </p>
        </div>
        {status && (
          <span
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${
              status.open ? "bg-emerald-400/15 text-emerald-300" : "bg-white/5 text-zinc-300"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${status.open ? "pulse-ring bg-emerald-400" : "bg-zinc-500"}`} />
            {status.open ? "Sessions running now" : "Off the clock"} · Riyadh {status.riyadhClock}
          </span>
        )}
      </div>

      {now ? (
        <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {slots.map((s, i) => {
            const active = picked === i;
            return (
              <button
                key={s.utc.toISOString()}
                type="button"
                onClick={() => setPicked(active ? null : i)}
                aria-pressed={active}
                className={`rounded-2xl border px-3 py-3 text-left transition-all ${
                  active
                    ? "border-accent bg-accent/15 shadow-[0_0_0_1px] shadow-accent/40"
                    : "border-white/10 bg-white/[0.03] hover:border-white/30 hover:bg-white/[0.06]"
                }`}
              >
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {fmt(s.utc, tz, { weekday: "short", day: "numeric", month: "short" })}
                </span>
                <span className="mt-0.5 block text-lg font-semibold text-white">
                  {fmt(s.utc, tz, { hour: "2-digit", minute: "2-digit" })}
                </span>
                <span className="block text-[11px] text-zinc-500">{s.riyadhLabel.split(" ")[1]} Riyadh</span>
              </button>
            );
          })}
        </div>
      ) : (
        <ul className="mt-6 grid gap-2 text-sm text-zinc-300 sm:grid-cols-3">
          {["7:00 pm", "8:00 pm", "9:00 pm"].map((t) => (
            <li key={t} className="rounded-2xl border border-white/10 px-4 py-3">
              {t} Riyadh
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex flex-col gap-3 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-zinc-400">
          {chosen ? (
            <>
              Selected: <span className="text-white">{chosenText}</span>
            </>
          ) : (
            "Tap a slot to hold it, then book it below. Thursdays and Fridays are off."
          )}
        </p>
        <a
          href={bookingHref(chosen ? chosenText : null)}
          target={COACHING.booking.primary ? "_blank" : undefined}
          rel="noopener noreferrer"
          className="shrink-0 rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-3 text-center text-sm font-semibold text-zinc-950 transition hover:brightness-110"
        >
          {chosen ? "Book this slot" : "Book a session"}
        </a>
      </div>
    </div>
  );
}
