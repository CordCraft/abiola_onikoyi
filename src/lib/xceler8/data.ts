import "server-only";
import { prisma } from "@/lib/prisma";

// Reads for the Xceler8 dashboard. The WhatsApp service (Nik Clean on Railway) writes the
// rows; nothing here calls Claude or WhatsApp.

export const TIMEZONE = "Africa/Lagos";
export const SLOTS = [
  { key: "morning", label: "Morning plan", at: "08:00" },
  { key: "midday", label: "Midday progress", at: "13:00" },
  { key: "evening", label: "End of day", at: "19:00" },
] as const;
export type SlotKey = (typeof SLOTS)[number]["key"];
export const SLOT_LABEL: Record<string, string> = {
  morning: "Morning plan",
  midday: "Midday progress",
  evening: "End of day",
  off: "Off-schedule",
};
export const ROLES = ["mentee", "mentor", "staff", "ignore", "unassigned"] as const;

const CHECKIN_DAYS = [1, 2, 3, 4, 5];
const SKIP = new Set(["2026-12-25", "2027-01-01"]);

export function lagosDay(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
export function lagosTime(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(d);
}
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const weekday = (day: string) => {
  const w = new Date(`${day}T12:00:00Z`).getUTCDay();
  return w === 0 ? 7 : w;
};
export const isCheckinDay = (day: string) => CHECKIN_DAYS.includes(weekday(day)) && !SKIP.has(day);
export function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export function parseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export type Item = { id: string; kind: string; text: string; evidence_id: string; quote: string };
export type PlanStatus = { plan_item_id: string; status: string; evidence_id: string; quote: string };
export type Fact = { claim: string; evidence_id: string; quote: string };

export async function serviceStatus() {
  const rows = await prisma.xceler8Kv.findMany({ where: { key: { in: ["heartbeat", "group_jid", "group_subject"] } } });
  const kv = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const hb = parseJson<{ at?: string; whatsapp?: string; bound?: boolean; model?: string | null } | null>(kv.heartbeat, null);
  const at = hb?.at ? new Date(hb.at) : null;
  const ageMin = at ? Math.round((Date.now() - at.getTime()) / 60_000) : null;
  return {
    alive: ageMin !== null && ageMin <= 3,
    ageMin,
    whatsapp: hb?.whatsapp ?? null,
    reviews: !!hb?.model,
    groupBound: !!kv.group_jid,
    groupName: kv.group_subject || null,
  };
}

export async function people() {
  return prisma.xceler8Person.findMany({ orderBy: [{ role: "asc" }, { name: "asc" }] });
}

export async function pendingDrafts() {
  const drafts = await prisma.xceler8Draft.findMany({
    where: { status: { in: ["pending", "blocked"] } },
    orderBy: { createdAt: "desc" },
  });
  const jids = [...new Set(drafts.map((d) => d.jid))];
  const msgIds = drafts.map((d) => d.quoteMsgId).filter((x): x is number => x != null);
  const [persons, msgs] = await Promise.all([
    prisma.xceler8Person.findMany({ where: { jid: { in: jids } } }),
    prisma.xceler8Message.findMany({ where: { id: { in: msgIds } } }),
  ]);
  const pBy = new Map(persons.map((p) => [p.jid, p]));
  const mBy = new Map(msgs.map((m) => [m.id, m]));
  return drafts.map((d) => ({
    ...d,
    person: pBy.get(d.jid) ?? null,
    quoted: d.quoteMsgId != null ? (mBy.get(d.quoteMsgId) ?? null) : null,
    factList: parseJson<Fact[]>(d.facts, []),
    problemList: parseJson<string[]>(d.problems, []),
  }));
}

export async function recentPosted(limit = 8) {
  const rows = await prisma.xceler8Draft.findMany({
    where: { status: { in: ["queued", "posted", "failed"] } },
    orderBy: { id: "desc" },
    take: limit,
  });
  const persons = await prisma.xceler8Person.findMany({ where: { jid: { in: [...new Set(rows.map((r) => r.jid))] } } });
  const pBy = new Map(persons.map((p) => [p.jid, p]));
  return rows.map((r) => ({ ...r, person: pBy.get(r.jid) ?? null }));
}

async function latestReviews(jids: string[], days: string[]) {
  const reviews = await prisma.xceler8Review.findMany({
    where: { jid: { in: jids }, day: { in: days }, error: null },
    orderBy: { id: "asc" },
  });
  const latest = new Map<string, (typeof reviews)[number]>();
  for (const r of reviews) latest.set(`${r.jid}|${r.day}|${r.slot}`, r); // ascending, so the last one wins
  return latest;
}

// Everything the board shows for one day, per mentee and check-in.
export async function board(day: string) {
  const mentees = await prisma.xceler8Person.findMany({ where: { role: "mentee" }, orderBy: { name: "asc" } });
  const jids = mentees.map((m) => m.jid);
  const [msgs, latest] = await Promise.all([
    prisma.xceler8Message.findMany({ where: { jid: { in: jids }, day }, orderBy: [{ at: "asc" }, { id: "asc" }] }),
    latestReviews(jids, [day]),
  ]);
  return mentees.map((p) => {
    const plans: Item[] = [];
    const slots = SLOTS.map((s) => {
      const review = latest.get(`${p.jid}|${day}|${s.key}`) ?? null;
      const items = parseJson<Item[]>(review?.items, []);
      if (s.key === "morning") plans.push(...items.filter((i) => i.kind === "plan"));
      return {
        key: s.key,
        msgs: msgs.filter((m) => m.jid === p.jid && m.slot === s.key),
        status: review?.status ?? null,
        items,
        planStatus: parseJson<PlanStatus[]>(review?.planStatus, []),
        dropped: parseJson<unknown[]>(review?.dropped, []).length,
      };
    });
    // The latest known status of each morning plan item (evening wins over midday).
    const final = new Map<string, string>();
    for (const s of slots) for (const ps of s.planStatus) if (ps.status !== "unknown") final.set(ps.plan_item_id, ps.status);
    return { person: p, slots, plans: plans.map((i) => ({ ...i, status: final.get(i.id) ?? "unknown" })) };
  });
}

// Per mentee over the last `days` days: check-ins answered and plan items done.
export async function scorecard(toDay: string, days = 7) {
  const range: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(toDay, -i);
    if (isCheckinDay(d)) range.push(d);
  }
  const mentees = await prisma.xceler8Person.findMany({ where: { role: "mentee" }, orderBy: { name: "asc" } });
  const jids = mentees.map((m) => m.jid);
  const [prompts, msgs, latest] = await Promise.all([
    prisma.xceler8Prompt.findMany({ where: { day: { in: range } } }),
    prisma.xceler8Message.findMany({ where: { jid: { in: jids }, day: { in: range } }, select: { jid: true, day: true, slot: true } }),
    latestReviews(jids, range),
  ]);
  const asked = new Set(prompts.filter((p) => p.status !== "skipped").map((p) => `${p.day}|${p.slot}`));
  const replied = new Set(msgs.map((m) => `${m.jid}|${m.day}|${m.slot}`));
  return {
    range,
    rows: mentees.map((p) => {
      let answered = 0;
      let askedN = 0;
      let planned = 0;
      let done = 0;
      let partial = 0;
      const perDay = range.map((d) => {
        const cells = SLOTS.map((s) => {
          const wasAsked = asked.has(`${d}|${s.key}`);
          const didReply = replied.has(`${p.jid}|${d}|${s.key}`);
          if (wasAsked) {
            askedN++;
            if (didReply) answered++;
          }
          return { slot: s.key, asked: wasAsked, replied: didReply };
        });
        const morning = latest.get(`${p.jid}|${d}|morning`);
        const plans = parseJson<Item[]>(morning?.items, []).filter((i) => i.kind === "plan");
        planned += plans.length;
        const final = new Map<string, string>();
        for (const s of ["midday", "evening"]) {
          for (const ps of parseJson<PlanStatus[]>(latest.get(`${p.jid}|${d}|${s}`)?.planStatus, [])) {
            if (ps.status !== "unknown") final.set(ps.plan_item_id, ps.status);
          }
        }
        for (const st of final.values()) {
          if (st === "done") done++;
          else if (st === "partial") partial++;
        }
        return { day: d, cells };
      });
      return { person: p, perDay, answered, asked: askedN, planned, done, partial };
    }),
  };
}

export async function goals() {
  return prisma.xceler8Goal.findMany({ orderBy: [{ active: "desc" }, { id: "asc" }] });
}

// The Monday of the week a day belongs to (weeks are named by it).
export function weekOf(day: string): string {
  return addDays(day, 1 - weekday(day));
}

// This week's commitments per mentee, with their latest status.
export async function weekCommitments(day: string) {
  const week = weekOf(day);
  const [rows, mentees] = await Promise.all([
    prisma.xceler8Commitment.findMany({ where: { week }, orderBy: { id: "asc" } }),
    prisma.xceler8Person.findMany({ where: { role: "mentee" }, orderBy: { name: "asc" } }),
  ]);
  return {
    week,
    rows: mentees.map((p) => {
      const mine = rows.filter((c) => c.jid === p.jid);
      return {
        person: p,
        commitments: mine,
        kept: mine.filter((c) => c.status === "kept").length,
        partial: mine.filter((c) => c.status === "partial").length,
      };
    }),
  };
}

// Customer evidence, newest first, with who reported it.
export async function evidenceLog(limit = 60) {
  const rows = await prisma.xceler8Evidence.findMany({ orderBy: [{ day: "desc" }, { id: "desc" }], take: limit });
  const persons = await prisma.xceler8Person.findMany({ where: { jid: { in: [...new Set(rows.map((r) => r.jid))] } } });
  const pBy = new Map(persons.map((p) => [p.jid, p]));
  return rows.map((r) => ({ ...r, person: pBy.get(r.jid) ?? null }));
}

// The last Thursday brief and Friday decisions note the service sent to Abiola.
export async function lastWeekly() {
  const rows = await prisma.xceler8Kv.findMany({ where: { key: { in: ["weekly:brief:last", "weekly:decisions:last", "weekly:league:last"] } } });
  const get = (k: string) => parseJson<{ day: string; at: string; text: string } | null>(rows.find((r) => r.key === k)?.value, null);
  return { brief: get("weekly:brief:last"), decisions: get("weekly:decisions:last"), league: get("weekly:league:last") };
}

export async function outboxProblems() {
  return prisma.xceler8Outbox.findMany({ where: { lastError: { not: null } }, orderBy: { id: "desc" }, take: 5 });
}
