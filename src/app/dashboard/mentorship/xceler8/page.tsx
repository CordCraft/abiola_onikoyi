import Link from "next/link";
import { verifySession } from "@/lib/dal";
import { ensureXceler8Tables } from "@/lib/xceler8/setup";
import { STARTUPS, SHEET_URL, startupById } from "@/lib/xceler8/startups";
import {
  ROLES,
  SLOTS,
  SLOT_LABEL,
  addDays,
  board,
  dayLabel,
  evidenceLog,
  goals as listGoals,
  lastWeekly,
  weekCommitments,
  isCheckinDay,
  lagosDay,
  lagosTime,
  outboxProblems,
  pendingDrafts,
  people as listPeople,
  recentPosted,
  scorecard,
  serviceStatus,
} from "@/lib/xceler8/data";
import { SubmitButton } from "@/components/SubmitButton";
import { addGoal, discardDraft, postDraft, savePerson, toggleGoal } from "./actions";

export const metadata = { title: "NASENI Xceler8 mentoring" };
export const dynamic = "force-dynamic";

const STATUS_CHIP: Record<string, string> = {
  on_track: "bg-emerald-100 text-emerald-800",
  at_risk: "bg-amber-100 text-amber-800",
  blocked: "bg-red-100 text-red-700",
  no_update: "bg-zinc-100 text-zinc-600",
};
const PLAN_CHIP: Record<string, string> = {
  done: "bg-emerald-100 text-emerald-800",
  partial: "bg-amber-100 text-amber-800",
  not_done: "bg-red-100 text-red-700",
  unknown: "bg-zinc-100 text-zinc-500",
};
const COMMIT_CHIP: Record<string, { cls: string; text: string }> = {
  kept: { cls: "bg-emerald-100 text-emerald-800", text: "kept" },
  partial: { cls: "bg-amber-100 text-amber-800", text: "partly" },
  not_kept: { cls: "bg-red-100 text-red-700", text: "not kept" },
  open: { cls: "bg-zinc-100 text-zinc-500", text: "not reported" },
};
const SIGNAL_LABEL: Record<string, string> = { conversation: "Talked", trial: "Trial", order: "Order", payment: "Paid", loi: "LOI" };
const card = "rounded-2xl border border-zinc-200 bg-white p-5";
const label = (s: string) => s.replace(/_/g, " ");
const firstName = (n: string | null | undefined) => (n || "Mentee").split(/\s+/)[0];

export default async function Xceler8Page({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; day?: string }>;
}) {
  await verifySession();
  await ensureXceler8Tables();
  const sp = await searchParams;
  const today = lagosDay();
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : today;

  const [status, drafts, posted, rows, score, people, goals, problems, week, evidence, weekly] = await Promise.all([
    serviceStatus(),
    pendingDrafts(),
    recentPosted(),
    board(day),
    scorecard(today),
    listPeople(),
    listGoals(),
    outboxProblems(),
    weekCommitments(today),
    evidenceLog(),
    lastWeekly(),
  ]);
  const unassigned = people.filter((p) => p.role === "unassigned").length;
  const menteeCount = people.filter((p) => p.role === "mentee").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-500">
            <Link href="/dashboard/mentorship" className="hover:text-zinc-900">Mentorship</Link> / Xceler8
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">NASENI Xceler8 mentoring</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {STARTUPS.length} startups · {menteeCount} mentee{menteeCount === 1 ? "" : "s"} in the WhatsApp group · Check-ins Monday to Friday at 8:00, 13:00 and 19:00 WAT · Fridays 4 to 5 PM on Zoom
          </p>
        </div>
        <a href={SHEET_URL} target="_blank" rel="noreferrer" className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
          NASENI cohort sheet
        </a>
      </div>

      {sp.notice && <div className="rounded-2xl border border-sky-200 bg-sky-50 px-5 py-3 text-sm text-sky-900">{sp.notice}</div>}

      {/* Service status */}
      <div className={`${card} flex flex-wrap gap-x-6 gap-y-2 text-sm`}>
        <span className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${status.alive ? "bg-emerald-500" : "bg-red-500"}`} />
          {status.alive
            ? "WhatsApp service running"
            : status.ageMin === null
              ? "WhatsApp service not connected yet (set MENTOR_DATABASE_URL on Nik Clean's Railway service)"
              : `WhatsApp service silent for ${status.ageMin} min`}
        </span>
        {status.whatsapp && <span className="text-zinc-500">WhatsApp: {status.whatsapp}</span>}
        <span className="text-zinc-500">
          Group: {status.groupBound ? status.groupName || "bound" : "not bound yet (add +973 3313 4464 to Abiola Mentor Group)"}
        </span>
        <span className="text-zinc-500">Reviews: {status.reviews ? "on" : "off (no Anthropic key)"}</span>
        {unassigned > 0 && (
          <a href="#people" className="font-medium text-amber-700 underline">
            {unassigned} {unassigned === 1 ? "person needs" : "people need"} a role
          </a>
        )}
      </div>
      {problems.length > 0 && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          <p className="font-semibold">Messages that could not be sent</p>
          {problems.map((p) => (
            <p key={p.id} className="mt-1">
              {p.text.slice(0, 80)}{p.text.length > 80 ? "..." : ""} ({p.attempts} tries): {p.lastError}
            </p>
          ))}
        </div>
      )}

      {/* Drafts */}
      <section id="drafts" className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-900">
          Drafts waiting for you {drafts.length > 0 && <span className="text-zinc-500">({drafts.length})</span>}
        </h2>
        {drafts.length === 0 && (
          <p className={`${card} text-sm text-zinc-500`}>
            Nothing to post. A draft appears about 10 minutes after a mentee replies to a check-in and goes quiet.
          </p>
        )}
        {drafts.map((d) => {
          const startup = startupById(d.person?.startupId);
          const blocked = d.status === "blocked";
          return (
            <div key={d.id} className={`rounded-2xl border p-5 ${blocked ? "border-red-200 bg-red-50/40" : "border-zinc-200 bg-white"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="font-semibold text-zinc-900">
                  {d.person?.name || d.jid.split("@")[0]}
                  {startup && <span className="font-normal text-zinc-500"> · S/N {startup.sn} {startup.name}</span>}
                </p>
                <p className="text-zinc-500">
                  {SLOT_LABEL[d.slot]} · {dayLabel(d.day)} · drafted {lagosTime(d.createdAt)}
                </p>
              </div>
              {d.quoted && (
                <blockquote className="mt-3 whitespace-pre-wrap border-l-4 border-zinc-200 pl-3 text-sm text-zinc-600">
                  {d.quoted.text}
                </blockquote>
              )}
              <form action={postDraft} className="mt-3 space-y-3">
                <input type="hidden" name="id" value={d.id} />
                <textarea
                  name="text"
                  defaultValue={d.text}
                  rows={Math.min(10, Math.max(3, d.text.split("\n").length + 1))}
                  className="w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none"
                />
                {blocked ? (
                  <div className="text-sm text-red-700">
                    <p className="font-semibold">Failed the evidence check. Edit it before posting:</p>
                    <ul className="ml-5 list-disc">
                      {d.problemList.map((p, i) => <li key={i}>{p}</li>)}
                    </ul>
                  </div>
                ) : (
                  <p className="text-sm text-emerald-700">✓ Every claim checked against its source.</p>
                )}
                {d.factList.length > 0 && (
                  <details className="text-sm text-zinc-600">
                    <summary className="cursor-pointer">Evidence ({d.factList.length})</summary>
                    <ul className="mt-2 space-y-1">
                      {d.factList.map((f, i) => (
                        <li key={i}>
                          {f.claim} <span className="text-zinc-400">[{f.evidence_id}]</span> “{f.quote}”
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <div className="flex gap-3">
                  <SubmitButton className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700" pendingLabel="Posting">
                    Post to group
                  </SubmitButton>
                  <SubmitButton formAction={discardDraft} className="rounded-full border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100">
                    Discard
                  </SubmitButton>
                </div>
              </form>
            </div>
          );
        })}
        {posted.length > 0 && (
          <details className={`${card} text-sm`}>
            <summary className="cursor-pointer font-medium text-zinc-700">Recently posted ({posted.length})</summary>
            <ul className="mt-3 space-y-2">
              {posted.map((p) => (
                <li key={p.id} className="text-zinc-600">
                  <span className="font-medium text-zinc-900">{firstName(p.person?.name)}</span> · {p.status}
                  {p.postedAt ? ` ${lagosTime(p.postedAt)}` : ""}: {(p.finalText || p.text).slice(0, 140)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {/* Board */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-zinc-900">
            {day === today ? "Today" : dayLabel(day)}
            {!isCheckinDay(day) && <span className="ml-2 text-sm font-normal text-zinc-500">(no check-ins)</span>}
          </h2>
          <div className="flex gap-2 text-sm">
            <Link href={`?day=${addDays(day, -1)}`} className="rounded-full border border-zinc-300 px-3 py-1 hover:bg-zinc-100">Previous day</Link>
            {day !== today && <Link href="?" className="rounded-full border border-zinc-300 px-3 py-1 hover:bg-zinc-100">Today</Link>}
            {day < today && <Link href={`?day=${addDays(day, 1)}`} className="rounded-full border border-zinc-300 px-3 py-1 hover:bg-zinc-100">Next day</Link>}
          </div>
        </div>
        {rows.length === 0 && (
          <p className={`${card} text-sm text-zinc-500`}>No mentees yet. Mark the founders as mentees under People below.</p>
        )}
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((r) => {
            const startup = startupById(r.person.startupId);
            return (
              <div key={r.person.jid} className={card}>
                <p className="font-semibold text-zinc-900">
                  {r.person.name || r.person.jid.split("@")[0]}
                  {startup && <span className="font-normal text-zinc-500"> · {startup.name}</span>}
                </p>
                {r.plans.length > 0 && (
                  <div className="mt-2 space-y-1 text-sm">
                    <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Plan</p>
                    {r.plans.map((p) => (
                      <p key={p.id} className="flex items-start gap-2">
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${PLAN_CHIP[p.status] || PLAN_CHIP.unknown}`}>{label(p.status)}</span>
                        <span className="text-zinc-700">{p.text}</span>
                      </p>
                    ))}
                  </div>
                )}
                <div className="mt-3 space-y-2 text-sm">
                  {r.slots.map((s) => (
                    <div key={s.key}>
                      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
                        {SLOT_LABEL[s.key]}
                        {s.status && <span className={`rounded-full px-2 py-0.5 normal-case ${STATUS_CHIP[s.status] || ""}`}>{label(s.status)}</span>}
                      </p>
                      {s.msgs.length === 0 ? (
                        <p className="text-zinc-400">No reply</p>
                      ) : (
                        s.items
                          .filter((i) => i.kind !== "plan")
                          .map((i) => (
                            <p key={i.id} className="text-zinc-700">
                              <span className="text-zinc-400">{i.kind}:</span> {i.text}
                            </p>
                          ))
                      )}
                      {s.msgs.length > 0 && s.items.length === 0 && <p className="text-zinc-500">{s.msgs.length} message{s.msgs.length === 1 ? "" : "s"}, review pending</p>}
                      {s.dropped > 0 && <p className="text-xs text-amber-700">{s.dropped} unsupported item{s.dropped === 1 ? "" : "s"} dropped</p>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Scorecard */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-900">Last 7 days</h2>
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-zinc-400">
                <th className="py-2 pr-4">Mentee</th>
                {score.range.map((d) => <th key={d} className="px-1 py-2 text-center">{dayLabel(d).split(" ")[0]}</th>)}
                <th className="px-2 py-2 text-right">Answered</th>
                <th className="px-2 py-2 text-right">Plan items done</th>
              </tr>
            </thead>
            <tbody>
              {score.rows.map((r) => (
                <tr key={r.person.jid} className="border-t border-zinc-100">
                  <td className="py-2 pr-4 font-medium text-zinc-900">{r.person.name || r.person.jid.split("@")[0]}</td>
                  {r.perDay.map((d) => (
                    <td key={d.day} className="px-1 py-2 text-center tracking-widest">
                      {d.cells.map((c) => (
                        <span key={c.slot} title={`${SLOT_LABEL[c.slot]}: ${c.asked ? (c.replied ? "answered" : "no reply") : "not asked"}`} className={c.replied ? "text-emerald-600" : c.asked ? "text-red-400" : "text-zinc-300"}>
                          ●
                        </span>
                      ))}
                    </td>
                  ))}
                  <td className="px-2 py-2 text-right">{r.asked ? `${r.answered}/${r.asked}` : "-"}</td>
                  <td className="px-2 py-2 text-right">
                    {r.planned ? `${r.done}/${r.planned}` : "-"}
                    {r.partial > 0 && <span className="text-zinc-400"> (+{r.partial} partly)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-zinc-400">Dots per day: morning, midday, evening. Green answered, red asked and no reply, grey not asked.</p>
        </div>
      </section>

      {/* Commitments */}
      <section id="commitments" className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-900">
          This week&apos;s commitments <span className="text-sm font-normal text-zinc-500">(week of {dayLabel(week.week)})</span>
        </h2>
        <p className="text-sm text-zinc-500">
          Named in Monday&apos;s 8:00 check-in, checked in Friday&apos;s 19:00 one. Saturday at 10:00 the group gets the league table of kept commitments.
        </p>
        <div className="grid gap-3 lg:grid-cols-2">
          {week.rows.length === 0 && <p className={`${card} text-sm text-zinc-500`}>No mentees yet.</p>}
          {week.rows.map((r) => {
            const startup = startupById(r.person.startupId);
            return (
              <div key={r.person.jid} className={card}>
                <p className="flex items-center justify-between gap-2 font-semibold text-zinc-900">
                  <span>
                    {r.person.name || r.person.jid.split("@")[0]}
                    {startup && <span className="font-normal text-zinc-500"> · {startup.name}</span>}
                  </span>
                  {r.commitments.length > 0 && (
                    <span className="text-sm font-normal text-zinc-500">
                      {r.kept} of {r.commitments.length} kept{r.partial ? `, ${r.partial} partly` : ""}
                    </span>
                  )}
                </p>
                {r.commitments.length === 0 ? (
                  <p className="mt-2 text-sm text-zinc-400">None named yet this week</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {r.commitments.map((c) => {
                      const chip = COMMIT_CHIP[c.status] ?? COMMIT_CHIP.open;
                      return (
                        <li key={c.id} className="flex items-start gap-2" title={c.statusQuote ? `“${c.statusQuote}”` : `“${c.quote}”`}>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${chip.cls}`}>{chip.text}</span>
                          <span className="text-zinc-700">{c.text}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Customer evidence */}
      <section id="customers" className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-900">Customer evidence</h2>
        <p className="text-sm text-zinc-500">
          Every customer conversation, trial, order, payment or letter of intent a mentee reported, in their own words. This is the traction slide for Demo Day.
        </p>
        <div className="grid gap-3 lg:grid-cols-2">
          {STARTUPS.map((s) => {
            const mine = evidence.filter((e) => e.startupId === s.id);
            const counts = Object.entries(SIGNAL_LABEL)
              .map(([k, v]) => [v, mine.filter((e) => e.signal === k).length] as const)
              .filter(([, n]) => n > 0);
            return (
              <div key={s.id} className={card}>
                <p className="font-semibold text-zinc-900">S/N {s.sn} · {s.name}</p>
                <p className="text-xs text-zinc-500">
                  {mine.length === 0 ? "Nothing reported yet" : counts.map(([v, n]) => `${v} ${n}`).join(" · ")}
                </p>
                <ul className="mt-2 space-y-2 text-sm">
                  {mine.slice(0, 6).map((e) => (
                    <li key={e.id}>
                      <span className="mr-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">{SIGNAL_LABEL[e.signal] ?? e.signal}</span>
                      <span className="text-zinc-700">“{e.quote}”</span>
                      <span className="text-zinc-400"> · {firstName(e.person?.name)}, {dayLabel(e.day)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        {evidence.some((e) => !e.startupId) && (
          <p className="text-xs text-amber-700">Some evidence came from mentees with no startup set. Pick their startup under People.</p>
        )}
      </section>

      {/* Friday brief */}
      <section id="brief" className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-900">Friday brief</h2>
        <p className="text-sm text-zinc-500">
          Sent to your WhatsApp on Thursday at 21:00 (each startup&apos;s week) and Friday at 15:00 (the one decision each team wants from you at 4 PM).
        </p>
        {!weekly.brief && !weekly.decisions && <p className={`${card} text-sm text-zinc-500`}>The first brief goes out on Thursday at 21:00.</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {[weekly.brief, weekly.decisions].map((w) =>
            w ? (
              <div key={w.at} className={card}>
                <p className="text-xs text-zinc-400">Sent {dayLabel(w.day)} {lagosTime(new Date(w.at))}</p>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-zinc-700">{w.text.replace(/\*/g, "")}</pre>
              </div>
            ) : null,
          )}
        </div>
      </section>

      {/* Goals */}
      <section id="goals" className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-900">Goals per startup</h2>
        <p className="text-sm text-zinc-500">What you agreed with each team. Reviews and drafts hold them to these, and may quote them.</p>
        <div className="grid gap-3 lg:grid-cols-2">
          {STARTUPS.map((s) => {
            const mine = goals.filter((g) => g.startupId === s.id);
            return (
              <div key={s.id} className={card}>
                <p className="font-semibold text-zinc-900">S/N {s.sn} · {s.name}</p>
                <p className="text-xs text-zinc-500">{s.product} · {s.sector}</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {mine.length === 0 && <li className="text-zinc-400">No goals yet</li>}
                  {mine.map((g) => (
                    <li key={g.id} className={`flex items-start justify-between gap-3 ${g.active ? "text-zinc-800" : "text-zinc-400 line-through"}`}>
                      <span>
                        {g.text}
                        {g.due && <span className="text-zinc-500"> (due {g.due})</span>}
                        <span className="text-zinc-400"> · {g.source}</span>
                      </span>
                      <form action={toggleGoal}>
                        <input type="hidden" name="id" value={g.id} />
                        <SubmitButton className="text-xs text-zinc-500 underline">{g.active ? "Close" : "Reopen"}</SubmitButton>
                      </form>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <form action={addGoal} className={`${card} grid gap-3 text-sm sm:grid-cols-[1fr_2fr_auto_1fr_auto] sm:items-end`}>
          <label className="space-y-1">
            <span className="text-zinc-500">Startup</span>
            <select name="startupId" className="w-full rounded-lg border border-zinc-300 px-2 py-2">
              {STARTUPS.map((s) => <option key={s.id} value={s.id}>S/N {s.sn} {s.name}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-zinc-500">Goal</span>
            <input name="text" required maxLength={500} placeholder="Working prototype demo on Zoom" className="w-full rounded-lg border border-zinc-300 px-2 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-500">Due</span>
            <input type="date" name="due" className="w-full rounded-lg border border-zinc-300 px-2 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-500">Agreed where</span>
            <input name="source" required maxLength={200} placeholder="Session 4 Dec" className="w-full rounded-lg border border-zinc-300 px-2 py-2" />
          </label>
          <SubmitButton className="rounded-full bg-zinc-900 px-4 py-2 font-semibold text-white hover:bg-zinc-700">Add goal</SubmitButton>
        </form>
      </section>

      {/* People */}
      <section id="people" className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-900">People in the group</h2>
        <p className="text-sm text-zinc-500">
          Mark each founder as a mentee and pick their startup. Only mentees are reviewed and chased. NASENI staff are staff. Your number is recognised as the mentor.
        </p>
        <div className={`${card} space-y-2`}>
          {people.length === 0 && <p className="text-sm text-zinc-400">Nobody yet. The list fills once the number is in the group.</p>}
          {people.map((p) => (
            <form key={p.jid} action={savePerson} className="flex flex-wrap items-center gap-2 border-b border-zinc-100 pb-2 text-sm last:border-0">
              <input type="hidden" name="jid" value={p.jid} />
              <input name="name" defaultValue={p.name ?? ""} placeholder="Name" className="w-44 rounded-lg border border-zinc-300 px-2 py-1.5" />
              <span className="w-36 truncate text-zinc-500">{p.phone ? `+${p.phone}` : p.jid.split("@")[0]}</span>
              <select name="role" defaultValue={p.role} className={`rounded-lg border px-2 py-1.5 ${p.role === "unassigned" ? "border-amber-400 bg-amber-50" : "border-zinc-300"}`}>
                {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <select name="startupId" defaultValue={p.startupId ?? ""} className="rounded-lg border border-zinc-300 px-2 py-1.5">
                <option value="">No startup</option>
                {STARTUPS.map((s) => <option key={s.id} value={s.id}>S/N {s.sn} {s.name}</option>)}
              </select>
              <SubmitButton className="rounded-full border border-zinc-300 px-3 py-1.5 text-zinc-700 hover:bg-zinc-100">Save</SubmitButton>
            </form>
          ))}
        </div>
      </section>

      <section className={`${card} text-sm text-zinc-600`}>
        <h2 className="font-semibold text-zinc-900">How it works</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {SLOTS.map((s) => (
            <li key={s.key}>
              {s.at} WAT, {s.label.toLowerCase()}: a fixed message posts by itself from Nik&apos;s number{s.key !== "morning" ? " and tags mentees who have not answered" : ""}.
            </li>
          ))}
          <li>About 10 minutes after a mentee goes quiet, Claude reads their replies. Every extracted item and every fact in your draft must quote its source word for word, numbers included; code checks it. A draft that fails is shown in red and posts only after you edit it.</li>
          <li>Nothing you see here posts until you press Post. It goes out within about 30 seconds as a reply to the mentee&apos;s message. You get a WhatsApp note when drafts are waiting, at most every 30 minutes.</li>
          <li>Monday&apos;s morning check-in also asks for 3 commitments for the week; Friday evening&apos;s asks which were kept. Every evening asks about customers. Friday morning asks for the one decision each team wants from you.</li>
          <li>Thursday 21:00 and Friday 15:00 you get the brief and the decisions on WhatsApp. Saturday 10:00 the league table of kept commitments posts to the group by itself (built in code from quoted replies, no AI wording).</li>
          <li>Voice notes are not transcribed; photos and documents are read by their caption only.</li>
        </ul>
      </section>
    </div>
  );
}
