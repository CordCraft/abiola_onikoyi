"use client";

import { useState } from "react";
import type { Build, BuildStatus } from "@/content/builds";

const STATUS: Record<BuildStatus, { label: string; cls: string; dot: string }> = {
  earning: { label: "Making money", cls: "bg-amber-300/15 text-amber-200", dot: "bg-amber-300" },
  live: { label: "Live", cls: "bg-emerald-400/15 text-emerald-300", dot: "bg-emerald-400" },
  building: { label: "In build", cls: "bg-sky-400/15 text-sky-300", dot: "bg-sky-400" },
};

const FILTERS: { key: "all" | BuildStatus; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "earning", label: "Making money" },
  { key: "live", label: "Live" },
  { key: "building", label: "In build" },
];

function monthLabel(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

function host(url: string) {
  return url.startsWith("/") ? `abiolaonikoyi.com${url}` : url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

export function BuildWall({ builds }: { builds: Build[] }) {
  const [filter, setFilter] = useState<"all" | BuildStatus>("all");
  const shown = filter === "all" ? builds : builds.filter((b) => b.status === filter);

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter builds">
        {FILTERS.map((f) => {
          const n = f.key === "all" ? builds.length : builds.filter((b) => b.status === f.key).length;
          const on = filter === f.key;
          return (
            <button
              key={f.key}
              role="tab"
              aria-selected={on}
              onClick={() => setFilter(f.key)}
              className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                on ? "border-white bg-white text-zinc-950" : "border-white/15 text-zinc-300 hover:border-white/40"
              }`}
            >
              {f.label} <span className={on ? "text-zinc-500" : "text-zinc-500"}>{n}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((b) => {
          const st = STATUS[b.status];
          const external = b.url && !b.url.startsWith("/");
          const Card = b.url ? "a" : "div";
          return (
            <Card
              key={b.name}
              {...(b.url
                ? { href: b.url, target: external ? "_blank" : undefined, rel: external ? "noopener noreferrer" : undefined }
                : {})}
              className="build-card glass glow-card group relative flex flex-col overflow-hidden rounded-3xl p-6"
              style={{ ["--hue" as string]: b.hue }}
            >
              <div aria-hidden className="build-card-glow" />
              <div className="relative flex items-center justify-between gap-3">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${st.cls}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${st.dot} ${b.status !== "building" ? "pulse-ring" : ""}`} />
                  {st.label}
                </span>
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{b.category}</span>
              </div>

              <h3 className="relative mt-5 text-xl font-semibold tracking-tight text-white">{b.name}</h3>
              <p className="relative mt-1 text-sm font-medium build-hue">{b.tagline}</p>
              <p className="relative mt-3 text-sm leading-relaxed text-zinc-400">{b.what}</p>

              <ul className="relative mt-4 space-y-1.5">
                {b.proof.map((p) => (
                  <li key={p} className="flex items-start gap-2 text-[13px] text-zinc-200">
                    <span className="mt-1.5 h-1 w-3 shrink-0 rounded-full build-hue-bg" />
                    {p}
                  </li>
                ))}
              </ul>

              <div className="relative mt-auto pt-5">
                <div className="flex flex-wrap gap-1.5">
                  {b.stack.map((t) => (
                    <span key={t} className="rounded-md bg-white/5 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                      {t}
                    </span>
                  ))}
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-zinc-500">
                  <span>
                    Since {monthLabel(b.started)}
                    {b.commits ? ` · ${b.commits} commits` : ""}
                  </span>
                  {b.url ? (
                    <span className="font-semibold text-white transition group-hover:translate-x-0.5">
                      {b.linkLabel ?? host(b.url)} ↗
                    </span>
                  ) : (
                    <span className="text-zinc-400">Private system</span>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
