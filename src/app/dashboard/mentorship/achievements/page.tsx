import Link from "next/link";
import { verifySession } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { ensureMentorshipTables } from "@/lib/mentorship/setup";
import { listCohorts } from "@/lib/mentorship/cohorts";
import {
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_CATEGORY_LABELS,
  VISIBILITIES,
  VISIBILITY_LABELS,
  categoryLabel,
  isVisibility,
  outcomeStats,
} from "@/lib/mentorship/achievements";
import { addAchievement, promoteEvidence, reviewAchievement } from "./actions";
import { SubmitButton } from "@/components/SubmitButton";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Achievements" };

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-indigo-500";
const btn =
  "rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100";

const STATUS_STYLE: Record<string, string> = {
  verified: "bg-emerald-100 text-emerald-700",
  submitted: "bg-amber-100 text-amber-800",
  rejected: "bg-red-100 text-red-700",
};

function ReviewButtons({ id, status, featured }: { id: string; status: string; featured: boolean }) {
  const ops: [string, string][] = [];
  if (status !== "verified") ops.push(["verify", "Verify"]);
  if (status !== "rejected") ops.push(["reject", "Needs evidence"]);
  if (status === "verified") ops.push(featured ? ["unfeature", "Unfeature"] : ["feature", "Feature"]);
  ops.push(["delete", "Delete"]);
  return (
    <div className="flex flex-wrap gap-2">
      {ops.map(([op, label]) => (
        <form key={op} action={reviewAchievement}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="op" value={op} />
          <SubmitButton className={op === "verify" ? "rounded-full bg-zinc-900 px-3 py-1 text-xs font-semibold text-white hover:bg-zinc-700" : btn}>
            {label}
          </SubmitButton>
        </form>
      ))}
    </div>
  );
}

export default async function AchievementsAdminPage() {
  await verifySession();
  await ensureMentorshipTables();

  const [rows, mentees, cohorts, stats, candidates] = await Promise.all([
    prisma.mentorshipAchievement.findMany({ orderBy: { createdAt: "desc" }, take: 300 }),
    prisma.mentorshipMentee.findMany({
      where: { onboardedAt: { not: null }, approval: "approved" },
      select: { id: true, name: true, cohort: true },
      orderBy: { name: "asc" },
    }),
    listCohorts(),
    outcomeStats(),
    prisma.mentorshipPlanTask.findMany({
      where: {
        status: "done",
        evidence: { contains: "http" },
        kind: { in: ["project", "checkpoint", "career"] },
      },
      orderBy: { completedAt: "desc" },
      take: 40,
      select: { id: true, title: true, evidence: true, menteeId: true, completedAt: true, kind: true },
    }),
  ]);
  const promoted = new Set(rows.map((r) => r.sourceTaskId).filter(Boolean));
  const nameOf = new Map(mentees.map((m) => [m.id, m.name]));
  const freshCandidates = candidates.filter((c) => !promoted.has(c.id)).slice(0, 12);
  const queue = rows.filter((r) => r.status === "submitted");
  const verified = rows.filter((r) => r.status === "verified");

  // Playbook: when in the 13 weeks verified wins land, and per-cohort rates.
  const byWeek = Array.from({ length: 13 }, (_, i) => verified.filter((r) => r.week === i + 1).length);
  const maxWeek = Math.max(1, ...byWeek);
  const perCohort = cohorts.map((c) => {
    const members = mentees.filter((m) => m.cohort === c.id);
    const withWin = new Set(verified.filter((r) => r.cohort === c.id && r.menteeId).map((r) => r.menteeId));
    return { label: c.label, enrolled: members.length, withWin: withWin.size, wins: verified.filter((r) => r.cohort === c.id).length };
  });

  return (
    <div className="space-y-8">
      <div>
        <Link href="/dashboard/mentorship" className="text-sm text-zinc-500 hover:text-zinc-900">
          ← Mentorship
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900">Achievements</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Verify what mentees log, promote strong evidence, and record alumni outcomes. Verified
          wins appear on{" "}
          <Link href="/mentorship/outcomes" className="underline">
            /mentorship/outcomes
          </Link>{" "}
          at each mentee&apos;s chosen visibility, and (when they opt in) calibrate the goals,
          capstone and weekly tasks generated for new sign-ups, with names removed.
        </p>
      </div>

      {stats ? (
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            ["Enrolled", stats.enrolled],
            ["Verified wins", stats.verified],
            ["Mentees with a win", stats.menteesWithVerified],
            ["Feeding new plans", verified.filter((r) => r.useForBenchmark).length],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-2xl border border-zinc-200 bg-white p-4">
              <p className="text-xs text-zinc-500">{label}</p>
              <p className="mt-1 text-2xl font-semibold text-zinc-900">{value}</p>
            </div>
          ))}
        </div>
      ) : null}

      <section className="rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-zinc-900">To verify ({queue.length})</h2>
        {queue.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">Nothing waiting.</p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-100">
            {queue.map((r) => (
              <li key={r.id} className="space-y-2 py-4">
                <p className="text-xs text-zinc-500">
                  {r.menteeId ? nameOf.get(r.menteeId) ?? r.personName : r.personName} ·{" "}
                  {categoryLabel(r.category)}
                  {r.week ? ` · week ${r.week}` : ""} · wants:{" "}
                  {isVisibility(r.visibility) ? VISIBILITY_LABELS[r.visibility] : r.visibility}
                  {r.useForBenchmark ? " · benchmark OK" : ""}
                </p>
                <p className="font-medium text-zinc-900">{r.title}</p>
                {r.metric ? <p className="text-sm text-indigo-700">{r.metric}</p> : null}
                {r.detail ? <p className="text-sm text-zinc-600">{r.detail}</p> : null}
                {r.evidenceUrl ? (
                  <a href={r.evidenceUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-indigo-700 underline">
                    Check evidence
                  </a>
                ) : (
                  <p className="text-xs text-amber-700">No evidence link: verify only if you witnessed it.</p>
                )}
                <ReviewButtons id={r.id} status={r.status} featured={r.featured} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {freshCandidates.length ? (
        <section className="rounded-2xl border border-zinc-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-zinc-900">Evidence worth promoting</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Completed project, checkpoint and career tasks with a link in the evidence. Promoting
            records a verified win that stays private until the mentee shares it.
          </p>
          <ul className="mt-4 divide-y divide-zinc-100">
            {freshCandidates.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-zinc-500">
                    {nameOf.get(c.menteeId) ?? "Mentee"} · {c.kind}
                    {c.completedAt ? ` · ${formatDate(c.completedAt)}` : ""}
                  </p>
                  <p className="font-medium text-zinc-900">{c.title}</p>
                  <p className="line-clamp-2 break-words text-sm text-zinc-600">{c.evidence}</p>
                </div>
                <form action={promoteEvidence}>
                  <input type="hidden" name="taskId" value={c.id} />
                  <SubmitButton className={btn}>Promote</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-zinc-900">Record an outcome</h2>
        <p className="mt-1 text-sm text-zinc-500">
          For a current mentee it starts private; they choose to share it from their portal. For
          an alumnus outside the portal, set the visibility you agreed with them.
        </p>
        <form action={addAchievement} className="mt-4 grid gap-3 sm:grid-cols-2">
          <input name="title" required maxLength={160} placeholder="Headline, e.g. Landed a process engineering internship" className={`${input} sm:col-span-2`} />
          <select name="menteeId" defaultValue="" className={input}>
            <option value="">Alumnus (not in the portal)</option>
            {mentees.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} · {m.cohort}
              </option>
            ))}
          </select>
          <input name="personName" placeholder="Alumnus name (if not in the portal)" className={input} />
          <select name="category" defaultValue="capstone" className={input}>
            {ACHIEVEMENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {ACHIEVEMENT_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <input name="metric" maxLength={160} placeholder="Result or number" className={input} />
          <input name="evidenceUrl" placeholder="Evidence link" className={input} />
          <input name="track" placeholder="Track, e.g. ChemE x AI" className={input} />
          <input name="week" type="number" min={1} max={13} placeholder="Programme week (blank = after)" className={input} />
          <input name="achievedAt" type="date" className={input} />
          <select name="cohort" defaultValue="" className={input}>
            <option value="">Cohort (alumni only)</option>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <select name="visibility" defaultValue="private" className={input}>
            {VISIBILITIES.map((v) => (
              <option key={v} value={v}>
                {VISIBILITY_LABELS[v]}
              </option>
            ))}
          </select>
          <textarea name="detail" rows={3} placeholder="Before and after: where they started, what they did, where they are now" className={`${input} sm:col-span-2`} />
          <label className="flex items-center gap-2 text-sm text-zinc-700 sm:col-span-2">
            <input type="checkbox" name="useForBenchmark" /> Alumnus agreed: use anonymised to calibrate new plans
          </label>
          <div className="sm:col-span-2">
            <SubmitButton className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700">
              Save verified outcome
            </SubmitButton>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-zinc-900">Playbook</h2>
        <p className="mt-1 text-sm text-zinc-500">
          When verified wins land across the 13 weeks, and how each cohort converts. Use it to
          tune week themes for the next cohort.
        </p>
        <div className="mt-4 flex h-28 items-end gap-1.5">
          {byWeek.map((n, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[10px] text-zinc-500">{n || ""}</span>
              <div className="w-full rounded-t bg-indigo-500" style={{ height: `${(n / maxWeek) * 80}px`, minHeight: n ? 4 : 1 }} />
              <span className="text-[10px] text-zinc-400">{i + 1}</span>
            </div>
          ))}
        </div>
        <table className="mt-6 w-full text-left text-sm">
          <thead className="text-xs text-zinc-500">
            <tr>
              <th className="py-1 font-medium">Cohort</th>
              <th className="py-1 font-medium">Enrolled</th>
              <th className="py-1 font-medium">With a verified win</th>
              <th className="py-1 font-medium">Wins</th>
            </tr>
          </thead>
          <tbody className="text-zinc-800">
            {perCohort.map((c) => (
              <tr key={c.label} className="border-t border-zinc-100">
                <td className="py-1.5">{c.label}</td>
                <td>{c.enrolled}</td>
                <td>
                  {c.withWin}
                  {c.enrolled ? ` (${Math.round((c.withWin / c.enrolled) * 100)}%)` : ""}
                </td>
                <td>{c.wins}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-zinc-900">All achievements ({rows.length})</h2>
        <ul className="mt-4 divide-y divide-zinc-100">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS_STYLE[r.status] ?? ""}`}>{r.status}</span>
                  {r.featured ? <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-700">featured</span> : null}
                  <span className="text-zinc-500">
                    {r.menteeId ? nameOf.get(r.menteeId) ?? r.personName : r.personName ?? "Alumnus"} · {categoryLabel(r.category)} · {r.visibility}
                    {r.useForBenchmark ? " · benchmark" : ""}
                  </span>
                </div>
                <p className="mt-1 font-medium text-zinc-900">{r.title}</p>
              </div>
              <ReviewButtons id={r.id} status={r.status} featured={r.featured} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
