import type { Config } from "@netlify/functions";

// Daily lead engine for the paid AI coaching: finds and qualifies new leads,
// drafts LinkedIn messages in Abiola's voice, then sends the morning alert.
// The work runs in /api/cron/coach-prospects, one step per invocation.
export default async () => {
  const base = process.env.URL || process.env.DEPLOY_PRIME_URL;
  if (!base) return new Response("Site URL not available", { status: 500 });
  if (!process.env.CRON_SECRET) {
    console.error("CRON_SECRET is not set in the Netlify environment; skipping run");
    return new Response("CRON_SECRET not configured", { status: 500 });
  }
  const res = await fetch(`${base}/api/cron/coach-prospects`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-cron-secret": process.env.CRON_SECRET },
    body: "{}",
  });
  return new Response(await res.text(), { status: res.status });
};

export const config: Config = {
  // Every day at 03:15 UTC (06:15 in Riyadh), so the queue is ready by breakfast.
  schedule: "15 3 * * *",
};
