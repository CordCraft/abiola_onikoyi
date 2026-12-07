import "server-only";
import { prisma } from "@/lib/prisma";

// Growth data for /ai-coach: e-mail leads (the January waitlist) and a tiny
// first-party counter of page events by day, source, campaign and country.
// Counters are aggregated rows (one upsert per event), never one row per
// visit, so a traffic spike cannot blow up storage or Supabase egress.
// Raw SQL with lazy DDL like store.ts; RLS on like every public table.

export { LEAD_ROLES } from "./roles";

export const EVENTS = new Set(["view", "book_click", "pay_click", "proof_sent", "lead"]);

export type CoachingLead = {
  id: string;
  email: string;
  name: string | null;
  role: string | null;
  goal: string | null;
  source: string | null;
  campaign: string | null;
  country: string | null;
  createdAt: Date;
};

export type StatRow = { day: string; event: string; detail: string; source: string; campaign: string; country: string; n: number };

const DDL = [
  `CREATE TABLE IF NOT EXISTS "CoachingLead" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "role" TEXT,
    "goal" TEXT,
    "source" TEXT,
    "campaign" TEXT,
    "country" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CoachingLead_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "CoachingLead_email_key" ON "CoachingLead"("email")`,
  `CREATE TABLE IF NOT EXISTS "CoachingStat" (
    "day" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT '',
    "campaign" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT '',
    "n" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "CoachingStat_pkey" PRIMARY KEY ("day", "event", "detail", "source", "campaign", "country")
  )`,
];

let ready: Promise<void> | null = null;

export function ensureGrowthTables(): Promise<void> {
  ready ??= (async () => {
    for (const sql of DDL) await prisma.$executeRawUnsafe(sql);
    for (const t of ["CoachingLead", "CoachingStat"]) {
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE "${t}" ENABLE ROW LEVEL SECURITY`);
      } catch {
        /* SQLite in local dev has no RLS */
      }
    }
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/** Visitor country from Netlify's edge headers; empty when unknown. */
export function countryFrom(req: Request): string {
  const direct = req.headers.get("x-country");
  if (direct && /^[A-Za-z]{2}$/.test(direct)) return direct.toUpperCase();
  const geo = req.headers.get("x-nf-geo");
  if (geo) {
    try {
      const json = JSON.parse(Buffer.from(geo, "base64").toString("utf8")) as { country?: { code?: string } };
      const code = json.country?.code;
      if (code && /^[A-Za-z]{2}$/.test(code)) return code.toUpperCase();
    } catch {
      /* not base64 JSON */
    }
  }
  return "";
}

/** Short, safe label for a source or campaign. */
export function label(v: unknown, max = 60): string {
  if (typeof v !== "string") return "";
  return v.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max);
}

export async function bump(row: Omit<StatRow, "day" | "n">): Promise<void> {
  await ensureGrowthTables();
  const day = new Date().toISOString().slice(0, 10);
  await prisma.$executeRaw`
    INSERT INTO "CoachingStat" ("day","event","detail","source","campaign","country","n")
    VALUES (${day}, ${row.event}, ${row.detail}, ${row.source}, ${row.campaign}, ${row.country}, 1)
    ON CONFLICT ("day","event","detail","source","campaign","country") DO UPDATE SET "n" = "CoachingStat"."n" + 1`;
}

/** Inserts a lead; returns false when the e-mail is already on the list. */
export async function addLead(input: Omit<CoachingLead, "id" | "createdAt">): Promise<boolean> {
  await ensureGrowthTables();
  const id = `cl_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const n = await prisma.$executeRaw`
    INSERT INTO "CoachingLead" ("id","email","name","role","goal","source","campaign","country")
    VALUES (${id}, ${input.email}, ${input.name}, ${input.role}, ${input.goal}, ${input.source}, ${input.campaign}, ${input.country})
    ON CONFLICT ("email") DO NOTHING`;
  return n > 0;
}

/** Leads in the last N minutes, across everyone: a flood guard. */
export async function recentLeadCount(minutes: number): Promise<number> {
  await ensureGrowthTables();
  const since = new Date(Date.now() - minutes * 60_000);
  const rows = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(
    `SELECT COUNT(*) AS n FROM "CoachingLead" WHERE "createdAt" > $1`,
    since,
  );
  return Number(rows[0]?.n ?? 0);
}

export async function listLeads(limit = 300): Promise<{ total: number; rows: CoachingLead[] }> {
  await ensureGrowthTables();
  const [count, rows] = await Promise.all([
    prisma.$queryRawUnsafe<{ n: bigint | number }[]>(`SELECT COUNT(*) AS n FROM "CoachingLead"`),
    prisma.$queryRawUnsafe<CoachingLead[]>(`SELECT * FROM "CoachingLead" ORDER BY "createdAt" DESC LIMIT $1`, limit),
  ]);
  return { total: Number(count[0]?.n ?? 0), rows };
}

export async function listStats(days: number): Promise<StatRow[]> {
  await ensureGrowthTables();
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const rows = await prisma.$queryRawUnsafe<StatRow[]>(
    `SELECT "day","event","detail","source","campaign","country","n" FROM "CoachingStat" WHERE "day" >= $1`,
    since,
  );
  return rows.map((r) => ({ ...r, n: Number(r.n) }));
}
