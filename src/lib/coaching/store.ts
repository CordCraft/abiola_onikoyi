import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

// Paid-coaching booking requests. A client pays, uploads proof, and gets a
// private status page at /ai-coach/booking/<token>. The booking links only
// appear there after the owner approves the proof on /dashboard/coaching.
// Raw SQL with lazy DDL (same pattern as the mentorship tables) so no Prisma
// model or `prisma db push` is needed; RLS on like every public table.

export type CoachingStatus = "pending" | "approved" | "declined";

export type CoachingRequest = {
  id: string;
  token: string;
  name: string;
  email: string;
  channel: string;
  reference: string | null;
  preferredSlot: string | null;
  goal: string | null;
  /** Qualifying answers: what they do, and how big their team is. */
  role: string | null;
  companySize: string | null;
  proofName: string | null;
  proofType: string | null;
  status: CoachingStatus;
  decisionNote: string | null;
  emailedAt: Date | null;
  createdAt: Date;
  decidedAt: Date | null;
};

const COLS = `"id","token","name","email","channel","reference","preferredSlot","goal","role","companySize","proofName","proofType","status","decisionNote","emailedAt","createdAt","decidedAt"`;

const DDL = [
  `CREATE TABLE IF NOT EXISTS "CoachingRequest" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "reference" TEXT,
    "preferredSlot" TEXT,
    "goal" TEXT,
    "proofData" TEXT NOT NULL,
    "proofName" TEXT,
    "proofType" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "decisionNote" TEXT,
    "emailedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    CONSTRAINT "CoachingRequest_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "CoachingRequest_token_key" ON "CoachingRequest"("token")`,
  `CREATE INDEX IF NOT EXISTS "CoachingRequest_status_createdAt_idx" ON "CoachingRequest"("status", "createdAt")`,
];

let ready: Promise<void> | null = null;

export function ensureCoachingTables(): Promise<void> {
  ready ??= (async () => {
    for (const sql of DDL) await prisma.$executeRawUnsafe(sql);
    // Columns added after launch (qualifying questions, Dec 2026).
    for (const col of ["role", "companySize"]) {
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE "CoachingRequest" ADD COLUMN IF NOT EXISTS "${col}" TEXT`);
      } catch {
        /* SQLite has no IF NOT EXISTS for columns */
      }
    }
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE "CoachingRequest" ENABLE ROW LEVEL SECURITY`);
    } catch {
      /* SQLite in local dev has no RLS */
    }
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

export async function createRequest(input: {
  name: string;
  email: string;
  channel: string;
  reference: string | null;
  preferredSlot: string | null;
  goal: string | null;
  role: string | null;
  companySize: string | null;
  proofData: string;
  proofName: string | null;
  proofType: string | null;
}): Promise<{ id: string; token: string }> {
  await ensureCoachingTables();
  const id = `cr_${randomBytes(9).toString("base64url")}`;
  const token = randomBytes(24).toString("base64url");
  await prisma.$executeRaw`
    INSERT INTO "CoachingRequest" ("id","token","name","email","channel","reference","preferredSlot","goal","role","companySize","proofData","proofName","proofType")
    VALUES (${id}, ${token}, ${input.name}, ${input.email}, ${input.channel}, ${input.reference}, ${input.preferredSlot}, ${input.goal}, ${input.role}, ${input.companySize}, ${input.proofData}, ${input.proofName}, ${input.proofType})`;
  return { id, token };
}

export async function getByToken(token: string): Promise<CoachingRequest | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  await ensureCoachingTables();
  const rows = await prisma.$queryRawUnsafe<CoachingRequest[]>(
    `SELECT ${COLS} FROM "CoachingRequest" WHERE "token" = $1 LIMIT 1`,
    token,
  );
  return rows[0] ?? null;
}

export async function getById(id: string): Promise<CoachingRequest | null> {
  await ensureCoachingTables();
  const rows = await prisma.$queryRawUnsafe<CoachingRequest[]>(
    `SELECT ${COLS} FROM "CoachingRequest" WHERE "id" = $1 LIMIT 1`,
    id,
  );
  return rows[0] ?? null;
}

export async function getProof(id: string): Promise<{ data: string; name: string | null; type: string | null } | null> {
  await ensureCoachingTables();
  const rows = await prisma.$queryRawUnsafe<{ proofData: string; proofName: string | null; proofType: string | null }[]>(
    `SELECT "proofData","proofName","proofType" FROM "CoachingRequest" WHERE "id" = $1 LIMIT 1`,
    id,
  );
  const r = rows[0];
  return r ? { data: r.proofData, name: r.proofName, type: r.proofType } : null;
}

export async function listRequests(limit = 100): Promise<CoachingRequest[]> {
  await ensureCoachingTables();
  return prisma.$queryRawUnsafe<CoachingRequest[]>(
    `SELECT ${COLS} FROM "CoachingRequest"
     ORDER BY CASE WHEN "status" = 'pending' THEN 0 ELSE 1 END, "createdAt" DESC
     LIMIT $1`,
    limit,
  );
}

/** Counts recent submissions from one e-mail (or from everyone when null), to stop a form being flooded. */
export async function recentCount(email: string | null, minutes: number): Promise<number> {
  await ensureCoachingTables();
  const since = new Date(Date.now() - minutes * 60_000);
  const rows = email
    ? await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(
        `SELECT COUNT(*) AS n FROM "CoachingRequest" WHERE lower("email") = lower($1) AND "createdAt" > $2`,
        email,
        since,
      )
    : await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(
        `SELECT COUNT(*) AS n FROM "CoachingRequest" WHERE "createdAt" > $1`,
        since,
      );
  return Number(rows[0]?.n ?? 0);
}

export async function decide(id: string, status: "approved" | "declined", note: string | null): Promise<void> {
  await ensureCoachingTables();
  await prisma.$executeRaw`
    UPDATE "CoachingRequest"
    SET "status" = ${status}, "decisionNote" = ${note}, "decidedAt" = now(), "updatedAt" = now()
    WHERE "id" = ${id}`;
}

export async function markEmailed(id: string): Promise<void> {
  await prisma.$executeRaw`UPDATE "CoachingRequest" SET "emailedAt" = now(), "updatedAt" = now() WHERE "id" = ${id}`;
}

export async function deleteRequest(id: string): Promise<void> {
  await ensureCoachingTables();
  await prisma.$executeRaw`DELETE FROM "CoachingRequest" WHERE "id" = ${id}`;
}
