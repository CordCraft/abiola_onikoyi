import "server-only";
import { ask, noDash, parseJson } from "@/lib/jarvis/songs/claude";
import { sendPushToAll } from "@/lib/jarvis/push";
import { sendWhatsAppSelf } from "@/lib/jarvis/wa-inbox";
import { COACH_FACTS, HUNT_ANGLES, ICP, PROSPECTING, RUBRIC, VOICE } from "@/content/prospecting";
import {
  addProspect,
  cleanLinkedIn,
  expireQuiet,
  listDrafting,
  listDue,
  listByStatus,
  newProspectId,
  recentKeys,
  saveDrafts,
  trackedLink,
  type Prospect,
} from "./prospects";

// The lead engine for the paid AI coaching. Once a day (Netlify schedule ->
// /api/cron/coach-prospects) it runs a short chain, one step per invocation
// so none hits Netlify's time limit:
//   hunt (web search for real people who fit, scored against the ICP)
//   -> draft (connection note + two follow-ups in Abiola's voice)
//   -> next hunt round ... -> report (push + WhatsApp: "12 new, 3 due").
// It never touches LinkedIn: Abiola sends every message himself from
// /dashboard/coaching/prospects, which keeps his account safe.

/** brief: a one-off search brief from the dashboard ("Hunt now"); runs a single round. */
export type Step = { step: "hunt" | "draft" | "report"; round: number; brief?: string };

type Found = {
  name?: string;
  headline?: string;
  company?: string;
  location?: string;
  linkedinUrl?: string;
  sourceUrl?: string;
  signal?: string;
  score?: number;
  reason?: string;
};

const str = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = noDash(v).trim().slice(0, max);
  return t || null;
};

/** Today's angle for a round: rotates through HUNT_ANGLES day by day. */
export function angleFor(round: number, day = Math.floor(Date.now() / 86_400_000)): string {
  return HUNT_ANGLES[(day * PROSPECTING.roundsPerDay + round) % HUNT_ANGLES.length];
}

/** One hunt pass: web search for people who fit, keep the ones that score well. */
export async function hunt(angle: string, extra = ""): Promise<{ added: number; seen: number }> {
  const avoid = await recentKeys();
  const system = `You find and qualify sales leads for Abiola Onikoyi's paid AI coaching. You only report real, named people you actually found in web search results in this conversation. Never invent a person, a URL or a quote.

${ICP}

${RUBRIC}`;
  const user = `Search brief for this round: ${angle}
${extra ? `\nExtra instructions: ${extra}\n` : ""}
Use web_search (LinkedIn posts and profiles, company sites, local news, podcasts, event speaker lists, directories) to find up to ${PROSPECTING.perRound} named individuals who fit. Prefer people whose public LinkedIn profile or post appears in the results.

Skip anyone already on this list:
${avoid.length ? avoid.join("; ") : "(none yet)"}

Reply with ONLY this JSON, no prose:
{"prospects":[{"name":"Full Name","headline":"their role and company as written","company":"Company","location":"City, Country or empty","linkedinUrl":"https://www.linkedin.com/in/... only if it appeared in your search results, else empty","sourceUrl":"the search result URL that shows the signal","signal":"one sentence: what they said or did that shows they need this, with the month if known","score":0,"reason":"one line: why they fit and can pay"}]}`;

  const { text, sources } = await ask({ system, user, effort: "low", maxTokens: 12000, webSearches: 5 });
  const norm = (u: string) => u.trim().replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
  const seen = new Set(sources.map((s) => norm(s.url)));
  const found = parseJson<{ prospects?: Found[] }>(text).prospects ?? [];

  let added = 0;
  for (const f of found) {
    const name = str(f.name, 120);
    const score = Math.max(0, Math.min(100, Math.round(Number(f.score) || 0)));
    const sourceUrl = str(f.sourceUrl, 500);
    // Anti-invention guard: the evidence must be a page search actually returned.
    if (!name || score < PROSPECTING.minScore || !sourceUrl || !seen.has(norm(sourceUrl))) continue;
    const li = cleanLinkedIn(f.linkedinUrl);
    const linkedinUrl = li && sources.some((x) => cleanLinkedIn(x.url) === li) ? li : cleanLinkedIn(sourceUrl);
    const ok = await addProspect({
      id: newProspectId(),
      name,
      headline: str(f.headline, 200),
      company: str(f.company, 120),
      location: str(f.location, 120),
      linkedinUrl,
      sourceUrl,
      signal: str(f.signal, 400),
      angle: angle.slice(0, 200),
      score,
      reason: str(f.reason, 300),
    });
    if (ok) added++;
  }
  return { added, seen: found.length };
}

/** Writes the connection note and two follow-ups for every lead still drafting. */
export async function draft(limit = 10): Promise<number> {
  const leads = await listDrafting(limit);
  if (!leads.length) return 0;
  const system = `You write LinkedIn outreach for Abiola Onikoyi, who coaches business owners to use AI, one paid hour at a time.

${COACH_FACTS}

${VOICE}`;
  const brief = leads.map((l) => ({
    id: l.id,
    name: l.name,
    headline: l.headline,
    company: l.company,
    location: l.location,
    signal: l.signal,
    notes: l.notes,
    link: trackedLink(l.id),
  }));
  const user = `For each person below, write three messages:
1. connectNote: a LinkedIn connection request note, at most 280 characters. Greet by first name, mention their specific signal, say why you would like to connect. No link, no price, no pitch.
2. followUp1: the first message once they accept, 350 to 650 characters. Thank them for connecting, give ONE concrete idea of what AI could take off their plate given their business, then offer a one-hour hands-on session (USD 100, we work on their real task, money back within 7 days if not worth it) and include their link exactly as given.
3. followUp2: a short nudge 4 days later if they have not replied, at most 300 characters, friendly, gives an easy out, includes the same link.

People:
${JSON.stringify(brief, null, 1)}

Reply with ONLY this JSON:
{"drafts":[{"id":"p_...","connectNote":"...","followUp1":"...","followUp2":"..."}]}`;

  const { text } = await ask({ system, user, effort: "low", maxTokens: 12000 });
  const drafts = parseJson<{ drafts?: { id?: string; connectNote?: string; followUp1?: string; followUp2?: string }[] }>(text).drafts ?? [];
  const byId = new Map(leads.map((l) => [l.id, l]));
  let n = 0;
  for (const d of drafts) {
    const lead = d.id ? byId.get(d.id) : undefined;
    const connectNote = str(d.connectNote, 300);
    const followUp1 = str(d.followUp1, 900);
    const followUp2 = str(d.followUp2, 450);
    if (!lead || !connectNote || !followUp1 || !followUp2) continue;
    // The link must be the lead's own tracked one, whatever the model wrote.
    const link = trackedLink(lead.id);
    const withLink = (s: string) => {
      if (s.includes(link)) return s;
      const site = /https?:\/\/(?:www\.)?abiolaonikoyi\.com[^\s)]*/g;
      // Swap any untracked link for the tracked one, in place; append it if there was none.
      return site.test(s) ? s.replace(site, link) : `${s.trim()}\n${link}`;
    };
    await saveDrafts(lead.id, {
      connectNote: connectNote.slice(0, 300),
      followUp1: withLink(followUp1),
      followUp2: withLink(followUp2),
    });
    n++;
  }
  return n;
}

/** Morning message to Abiola: how many are queued and how many follow-ups are due. */
export async function report(): Promise<{ queued: number; due: number }> {
  await expireQuiet();
  const [queued, due] = await Promise.all([listByStatus("new", 100), listDue(100)]);
  if (!queued.length && !due.length) return { queued: 0, due: 0 };
  const top = queued
    .slice(0, 3)
    .map((p: Prospect) => `${p.name}${p.company ? `, ${p.company}` : ""} (${p.score})`)
    .join("; ");
  const title = "AI coaching leads ready";
  const body =
    `${queued.length} to contact${due.length ? `, ${due.length} follow-up${due.length === 1 ? "" : "s"} due` : ""}. About 10 minutes on LinkedIn.` +
    (top ? ` Top: ${top}.` : "");
  const path = "/dashboard/coaching/prospects";
  const results = await Promise.allSettled([
    sendPushToAll({ title, body, url: path, tag: `coach-leads-${new Date().toISOString().slice(0, 10)}`, kind: "other" }),
    sendWhatsAppSelf(`${title}\n${body}\nhttps://abiolaonikoyi.com${path}`),
  ]);
  for (const r of results) if (r.status === "rejected") console.error("coach leads notify failed", r.reason);
  return { queued: queued.length, due: due.length };
}

/** The step after this one: hunt and draft alternate per round, then the report. */
function nextStep(s: Step): Step | null {
  if (s.step === "hunt") return { step: "draft", round: s.round };
  if (s.step === "draft")
    return s.round + 1 < PROSPECTING.roundsPerDay ? { step: "hunt", round: s.round + 1 } : { step: "report", round: s.round };
  return null;
}

/** Runs one step, then hands the next to a fresh invocation. Never throws. */
export async function runStep(s: Step): Promise<void> {
  try {
    if (s.step === "hunt") {
      const r = await hunt(s.brief || angleFor(s.round));
      console.log(`coach leads: round ${s.round} found ${r.seen}, kept ${r.added}`);
    } else if (s.step === "draft") {
      console.log(`coach leads: drafted ${await draft()}`);
    } else {
      const r = await report();
      console.log(`coach leads: report ${r.queued} queued, ${r.due} due`);
    }
  } catch (e) {
    // One failed round should not stop the rest of the chain or the report.
    console.error(`coach leads ${s.step} ${s.round} failed`, e);
  }
  const next = nextStep(s);
  if (next) await kick(next).catch((e) => console.error("coach leads hand-off failed", e));
}

// Starts the next step in its own invocation (its own time budget). Runs it
// here when not on Netlify (local dev) or the hand-off fails.
async function kick(s: Step): Promise<void> {
  const base = process.env.URL || process.env.DEPLOY_PRIME_URL;
  const secret = process.env.CRON_SECRET;
  if (base && secret) {
    try {
      const res = await fetch(`${base}/api/cron/coach-prospects`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-cron-secret": secret },
        body: JSON.stringify(s),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return;
    } catch {
      // fall through and do it here
    }
  }
  await runStep(s);
}
