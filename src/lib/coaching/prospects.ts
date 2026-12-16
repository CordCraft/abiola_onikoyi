import "server-only";
import { prisma } from "@/lib/prisma";
import { PROSPECTING } from "@/content/prospecting";

// Prospects found by the lead engine (src/lib/coaching/prospector.ts) for the
// paid AI coaching. Abiola sends every LinkedIn message himself (bots get
// accounts banned); this table is the queue and the pipeline. Raw SQL with
// lazy DDL like store.ts, so no `prisma db push` is needed; RLS on.
//
// Pipeline:
//   drafting -> new (queued for today) -> sent (connection request sent)
//   -> connected (accepted: follow-up 1 is due) -> followed (follow-up 1 sent,
//   follow-up 2 due after a gap) -> replied -> booked (paid via /ai-coach)
//   side exits: not_fit, quiet (no answer after the last touch)

export const PROSPECT_STATUSES = [
  "drafting",
  "new",
  "sent",
  "connected",
  "followed",
  "replied",
  "booked",
  "not_fit",
  "quiet",
] as const;
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];

export type Prospect = {
  id: string;
  name: string;
  headline: string | null;
  company: string | null;
  location: string | null;
  linkedinUrl: string | null;
  sourceUrl: string | null;
  signal: string | null;
  angle: string | null;
  score: number;
  reason: string | null;
  connectNote: string | null;
  followUp1: string | null;
  followUp2: string | null;
  status: ProspectStatus;
  touches: number;
  clicks: number;
  notes: string | null;
  nextActionAt: Date | null;
  lastTouchAt: Date | null;
  lastClickAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const DDL = [
  `CREATE TABLE IF NOT EXISTS "CoachingProspect" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "headline" TEXT,
    "company" TEXT,
    "location" TEXT,
    "linkedinUrl" TEXT,
    "sourceUrl" TEXT,
    "signal" TEXT,
    "angle" TEXT,
    "score" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT,
    "connectNote" TEXT,
    "followUp1" TEXT,
    "followUp2" TEXT,
    "status" TEXT NOT NULL DEFAULT 'drafting',
    "touches" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "nextActionAt" TIMESTAMP(3),
    "lastTouchAt" TIMESTAMP(3),
    "lastClickAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CoachingProspect_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "CoachingProspect_nameKey_key" ON "CoachingProspect"("nameKey")`,
  `CREATE INDEX IF NOT EXISTS "CoachingProspect_status_score_idx" ON "CoachingProspect"("status", "score")`,
];

let ready: Promise<void> | null = null;

export function ensureProspectTables(): Promise<void> {
  ready ??= (async () => {
    for (const sql of DDL) await prisma.$executeRawUnsafe(sql);
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE "CoachingProspect" ENABLE ROW LEVEL SECURITY`);
    } catch {
      /* SQLite in local dev has no RLS */
    }
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/** Lower-case ids only: /ai-coach attribution lower-cases utm_campaign. */
export function newProspectId(): string {
  return `p_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

/** Valid prospect id as it comes back in a utm_campaign. */
export const PROSPECT_ID = /^p_[a-f0-9]{12}$/;

/** A public LinkedIn profile URL, normalised; null for anything else. */
export function cleanLinkedIn(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url.trim());
    if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return null;
    const m = /^\/in\/([^/?#]+)/i.exec(u.pathname);
    return m ? `https://www.linkedin.com/in/${decodeURIComponent(m[1]).toLowerCase()}` : null;
  } catch {
    return null;
  }
}

/** Dedupe key: the LinkedIn handle when known, else name + company. */
export function nameKey(name: string, company: string | null, linkedinUrl: string | null): string {
  if (linkedinUrl) return `li:${linkedinUrl.split("/in/")[1]}`;
  const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
  return `nc:${norm(name)}|${norm(company ?? "")}`;
}

/** The booking link that goes in a message: attribution ties a visit or payment back to the lead. */
export function trackedLink(id: string): string {
  return `${PROSPECTING.bookingUrl}?utm_source=linkedin&utm_campaign=${id}`;
}

/** Inserts a new prospect; returns false if it is already known. */
export async function addProspect(p: {
  id: string;
  name: string;
  headline: string | null;
  company: string | null;
  location: string | null;
  linkedinUrl: string | null;
  sourceUrl: string | null;
  signal: string | null;
  angle: string | null;
  score: number;
  reason: string | null;
  notes?: string | null;
}): Promise<boolean> {
  await ensureProspectTables();
  const key = nameKey(p.name, p.company, p.linkedinUrl);
  const n = await prisma.$executeRaw`
    INSERT INTO "CoachingProspect" ("id","name","nameKey","headline","company","location","linkedinUrl","sourceUrl","signal","angle","score","reason","notes","status")
    VALUES (${p.id}, ${p.name}, ${key}, ${p.headline}, ${p.company}, ${p.location}, ${p.linkedinUrl}, ${p.sourceUrl}, ${p.signal}, ${p.angle}, ${p.score}, ${p.reason}, ${p.notes ?? null}, 'drafting')
    ON CONFLICT ("nameKey") DO NOTHING`;
  return n > 0;
}

export async function saveDrafts(id: string, d: { connectNote: string; followUp1: string; followUp2: string }) {
  await prisma.$executeRaw`
    UPDATE "CoachingProspect"
    SET "connectNote" = ${d.connectNote}, "followUp1" = ${d.followUp1}, "followUp2" = ${d.followUp2},
        "status" = CASE WHEN "status" = 'drafting' THEN 'new' ELSE "status" END, "updatedAt" = now()
    WHERE "id" = ${id}`;
}

export async function listByStatus(status: ProspectStatus, limit = 50): Promise<Prospect[]> {
  await ensureProspectTables();
  return prisma.$queryRawUnsafe<Prospect[]>(
    `SELECT * FROM "CoachingProspect" WHERE "status" = $1 ORDER BY "score" DESC, "createdAt" DESC LIMIT $2`,
    status,
    limit,
  );
}

export async function getProspect(id: string): Promise<Prospect | null> {
  await ensureProspectTables();
  const rows = await prisma.$queryRawUnsafe<Prospect[]>(`SELECT * FROM "CoachingProspect" WHERE "id" = $1 LIMIT 1`, id);
  return rows[0] ?? null;
}

/** Leads whose next step is due now: follow-ups after acceptance, or a gap that ran out. */
export async function listDue(limit = 50): Promise<Prospect[]> {
  await ensureProspectTables();
  return prisma.$queryRawUnsafe<Prospect[]>(
    `SELECT * FROM "CoachingProspect"
     WHERE "status" IN ('connected','followed') AND "nextActionAt" IS NOT NULL AND "nextActionAt" <= $1
     ORDER BY "nextActionAt" ASC LIMIT $2`,
    new Date(),
    limit,
  );
}

/** Everything in motion (sent, connected, followed, replied), most recent first. */
export async function listActive(limit = 200): Promise<Prospect[]> {
  await ensureProspectTables();
  return prisma.$queryRawUnsafe<Prospect[]>(
    `SELECT * FROM "CoachingProspect" WHERE "status" IN ('sent','connected','followed','replied','booked')
     ORDER BY "updatedAt" DESC LIMIT $1`,
    limit,
  );
}

export async function statusCounts(): Promise<Record<string, number>> {
  await ensureProspectTables();
  const rows = await prisma.$queryRawUnsafe<{ status: string; n: bigint | number }[]>(
    `SELECT "status", COUNT(*) AS n FROM "CoachingProspect" GROUP BY "status"`,
  );
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
}

/** Names and handles seen lately, so the hunter does not bring the same people back. */
export async function recentKeys(days = 120, limit = 200): Promise<string[]> {
  await ensureProspectTables();
  const rows = await prisma.$queryRawUnsafe<{ name: string; company: string | null }[]>(
    `SELECT "name","company" FROM "CoachingProspect" WHERE "createdAt" > $1 ORDER BY "createdAt" DESC LIMIT $2`,
    new Date(Date.now() - days * 86_400_000),
    limit,
  );
  return rows.map((r) => (r.company ? `${r.name} (${r.company})` : r.name));
}

export async function listDrafting(limit = 10): Promise<Prospect[]> {
  return listByStatus("drafting", limit);
}

/** Moves a lead along the pipeline and schedules its next step. */
export async function setStatus(id: string, status: ProspectStatus, opts: { touch?: boolean; nextActionAt?: Date | null } = {}) {
  await ensureProspectTables();
  const touch = opts.touch ? 1 : 0;
  const next = opts.nextActionAt === undefined ? null : opts.nextActionAt;
  await prisma.$executeRaw`
    UPDATE "CoachingProspect"
    SET "status" = ${status},
        "touches" = "touches" + ${touch},
        "lastTouchAt" = CASE WHEN ${touch} = 1 THEN now() ELSE "lastTouchAt" END,
        "nextActionAt" = ${next},
        "updatedAt" = now()
    WHERE "id" = ${id}`;
}

export async function setNotes(id: string, notes: string | null) {
  await prisma.$executeRaw`UPDATE "CoachingProspect" SET "notes" = ${notes}, "updatedAt" = now() WHERE "id" = ${id}`;
}

export async function deleteProspect(id: string) {
  await ensureProspectTables();
  await prisma.$executeRaw`DELETE FROM "CoachingProspect" WHERE "id" = ${id}`;
}

/** A visit to /ai-coach from a tracked link. Best effort; ignores unknown ids. */
export async function recordClick(id: string) {
  if (!PROSPECT_ID.test(id)) return;
  await ensureProspectTables();
  await prisma.$executeRaw`
    UPDATE "CoachingProspect" SET "clicks" = "clicks" + 1, "lastClickAt" = now(), "updatedAt" = now() WHERE "id" = ${id}`;
}

/** A receipt uploaded from a tracked link: the lead is booked. */
export async function recordBooked(id: string) {
  if (!PROSPECT_ID.test(id)) return;
  await ensureProspectTables();
  await prisma.$executeRaw`
    UPDATE "CoachingProspect" SET "status" = 'booked', "nextActionAt" = NULL, "updatedAt" = now() WHERE "id" = ${id}`;
}

/** Leads nobody answered after the last touch go quiet, so the due list stays short. */
export async function expireQuiet(): Promise<number> {
  await ensureProspectTables();
  const cutoff = new Date(Date.now() - PROSPECTING.quietAfterDays * 86_400_000);
  return prisma.$executeRaw`
    UPDATE "CoachingProspect" SET "status" = 'quiet', "nextActionAt" = NULL, "updatedAt" = now()
    WHERE "status" IN ('sent','followed') AND "nextActionAt" IS NULL AND "lastTouchAt" < ${cutoff}`;
}
