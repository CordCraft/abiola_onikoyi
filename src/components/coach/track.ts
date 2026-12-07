"use client";

// Browser side of the /ai-coach counter. The first landing remembers where the
// visitor came from (utm_source / utm_campaign / ref, else the referrer's
// host) for the rest of the tab session, so leads and receipts carry it too.

const KEY = "coach-src";

export type Attribution = { source: string; campaign: string };

export function attribution(): Attribution {
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved) return JSON.parse(saved) as Attribution;
    const q = new URLSearchParams(window.location.search);
    let source = q.get("utm_source") || q.get("ref") || "";
    if (!source && document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, "");
      if (host && host !== window.location.hostname) source = host;
    }
    const a = { source: source || "direct", campaign: q.get("utm_campaign") || "" };
    sessionStorage.setItem(KEY, JSON.stringify(a));
    return a;
  } catch {
    return { source: "direct", campaign: "" };
  }
}

export function track(event: string, detail = "") {
  try {
    const body = JSON.stringify({ event, detail, ...attribution() });
    if (!navigator.sendBeacon?.("/api/coaching/hit", body)) {
      void fetch("/api/coaching/hit", { method: "POST", body, keepalive: true });
    }
  } catch {
    /* never let tracking break the page */
  }
}
