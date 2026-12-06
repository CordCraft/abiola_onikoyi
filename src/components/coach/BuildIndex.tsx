"use client";

import { useState } from "react";
import type { Build, BuildStatus } from "@/content/builds";

// A typographic index in place of a card grid: one row per build, ruled,
// numbered. Pointing at a row brings it forward and opens its details;
// touch screens show the details open.

const FILTERS: { key: "all" | BuildStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "earning", label: "Earning" },
  { key: "live", label: "Live" },
  { key: "building", label: "In build" },
];

const STATUS_LABEL: Record<BuildStatus, string> = {
  earning: "Earning",
  live: "Live",
  building: "In build",
};

function year(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
}

function host(url: string) {
  return url.startsWith("/") ? `abiolaonikoyi.com${url}` : url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

export function BuildIndex({ builds }: { builds: Build[] }) {
  const [filter, setFilter] = useState<"all" | BuildStatus>("all");
  const shown = filter === "all" ? builds : builds.filter((b) => b.status === filter);

  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2" role="tablist" aria-label="Filter builds">
        {FILTERS.map((f) => {
          const n = f.key === "all" ? builds.length : builds.filter((b) => b.status === f.key).length;
          const on = filter === f.key;
          return (
            <button
              key={f.key}
              role="tab"
              aria-selected={on}
              onClick={() => setFilter(f.key)}
              className={`text-sm transition-colors ${on ? "text-[var(--ed-ink)]" : "ed-mute hover:text-[var(--ed-ink)]"}`}
            >
              <span className={on ? "underline decoration-[var(--ed-signal)] decoration-2 underline-offset-[6px]" : ""}>{f.label}</span>
              <sup className="ml-0.5 font-mono text-[10px] ed-dim">{n}</sup>
            </button>
          );
        })}
      </div>

      <div className="mt-8 hidden grid-cols-[3rem_1.4fr_2fr_7rem_4.5rem] gap-6 border-b ed-rule pb-3 md:grid">
        <span className="ed-label">No.</span>
        <span className="ed-label">Project</span>
        <span className="ed-label">What it is</span>
        <span className="ed-label">Status</span>
        <span className="ed-label text-right">Since</span>
      </div>

      <ol className="ed-index mt-4 md:mt-0">
        {shown.map((b) => {
          const n = builds.indexOf(b) + 1;
          const external = b.url && !b.url.startsWith("/");
          return (
            <li key={b.name} className="ed-row border-b ed-rule">
              <div className="grid grid-cols-[2.25rem_1fr] gap-x-4 py-5 md:grid-cols-[3rem_1.4fr_2fr_7rem_4.5rem] md:gap-6">
                <span className="pt-1 font-mono text-xs ed-dim">{String(n).padStart(2, "0")}</span>

                <div>
                  {b.url ? (
                    <a
                      href={b.url}
                      target={external ? "_blank" : undefined}
                      rel={external ? "noopener noreferrer" : undefined}
                      className="ed-serif text-2xl leading-tight text-[var(--ed-ink)] sm:text-[1.75rem]"
                    >
                      <span className="ed-link">{b.name}</span>
                      <span className="ml-1.5 align-top font-sans text-sm ed-dim">↗</span>
                    </a>
                  ) : (
                    <span className="ed-serif text-2xl leading-tight sm:text-[1.75rem]">{b.name}</span>
                  )}
                  <p className="mt-1 text-[13px] ed-mute md:hidden">
                    {STATUS_LABEL[b.status]} · since {year(b.started)}
                  </p>
                </div>

                <div className="col-start-2 mt-2 md:col-start-auto md:mt-0">
                  <p className="text-[15px] leading-snug text-[var(--ed-ink)]">{b.tagline}</p>
                  <div className="ed-row-more">
                    <div className="overflow-hidden">
                      <p className="pt-3 text-sm leading-relaxed ed-mute">{b.what}</p>
                      <p className="pt-3 font-mono text-[11px] leading-relaxed ed-mute">
                        {b.proof.join("  ·  ")}
                      </p>
                      <p className="pt-2 font-mono text-[11px] ed-dim">
                        {b.stack.join(" / ")}
                        {b.commits ? `  ·  ${b.commits} commits` : ""}
                        {b.url ? `  ·  ${host(b.url)}` : "  ·  private system"}
                      </p>
                    </div>
                  </div>
                </div>

                <span className="hidden items-start gap-2 pt-1 text-sm md:flex">
                  {b.status === "earning" && <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ed-bg-signal" />}
                  <span className={b.status === "earning" ? "ed-signal" : b.status === "live" ? "text-[var(--ed-ink)]" : "ed-mute"}>
                    {STATUS_LABEL[b.status]}
                  </span>
                </span>
                <span className="hidden pt-1 text-right font-mono text-xs ed-mute md:block">{year(b.started)}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
