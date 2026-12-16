import { NextResponse, after } from "next/server";
import { runStep, type Step } from "@/lib/coaching/prospector";
import { PROSPECTING } from "@/content/prospecting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Daily lead engine for the AI coaching (netlify/functions/coach-prospects.mts
// posts {} once a day) and the hand-off between its steps (the engine posts
// {step, round} to itself). Each call answers at once and works in after(),
// so every step gets its own time budget. Secret-header auth, under /api so
// the session proxy leaves it alone.

const STEPS = new Set(["hunt", "draft", "report"]);

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("x-cron-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ ok: true, skipped: "ANTHROPIC_API_KEY missing" });
  }
  const body = (await req.json().catch(() => ({}))) as Partial<Step>;
  const last = PROSPECTING.roundsPerDay - 1;
  const brief = typeof body.brief === "string" ? body.brief.trim().slice(0, 400) : "";
  // A one-off brief is a single round, so it starts as the last one.
  const round = brief ? last : Number.isInteger(body.round) ? Math.max(0, Math.min(last, Number(body.round))) : 0;
  const step: Step = { step: body.step && STEPS.has(body.step) ? body.step : "hunt", round, ...(brief ? { brief } : {}) };
  after(() => runStep(step));
  return NextResponse.json({ ok: true, started: step }, { status: 202 });
}
