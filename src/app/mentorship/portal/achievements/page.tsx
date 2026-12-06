import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { verifyMentee } from "@/lib/mentorship/dal";
import { ensureMentorshipTables } from "@/lib/mentorship/setup";
import {
  VISIBILITIES,
  VISIBILITY_LABELS,
  categoryLabel,
  publicAchievements,
} from "@/lib/mentorship/achievements";
import { setMyAchievementConsent } from "@/app/mentorship/portal/actions";
import { AchievementForm } from "@/components/mentorship/forms";
import { Card, CardTitle, EmptyState, Pill } from "@/components/mentorship/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Achievements" };

const STATUS: Record<string, { label: string; tone: "green" | "amber" | "red" }> = {
  verified: { label: "Verified", tone: "green" },
  submitted: { label: "Awaiting mentor", tone: "amber" },
  rejected: { label: "Needs more evidence", tone: "red" },
};

export default async function AchievementsPage() {
  const mentee = await verifyMentee();
  await ensureMentorshipTables();

  const [mine, alumni] = await Promise.all([
    prisma.mentorshipAchievement.findMany({
      where: { menteeId: mentee.id },
      orderBy: { createdAt: "desc" },
    }),
    publicAchievements(12),
  ]);
  const others = alumni.filter((a) => !mine.some((m) => m.id === a.id)).slice(0, 6);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          Achievements
        </h1>
        <p className="mt-1 text-zinc-400">
          Log every win with evidence: a shipped capstone, a certificate, an
          internship, a published article. Your mentor verifies each one. With
          your consent, verified wins appear on the{" "}
          <Link href="/mentorship/outcomes" className="text-white underline">
            public outcomes page
          </Link>{" "}
          and help set realistic targets for the next cohort.
        </p>
      </div>

      <Card>
        <CardTitle kicker="New" title="Log an achievement" />
        <AchievementForm />
      </Card>

      <Card>
        <CardTitle kicker="Yours" title="Your achievements" />
        {mine.length === 0 ? (
          <EmptyState>Nothing logged yet. Your first shipped piece of work counts.</EmptyState>
        ) : (
          <ul className="space-y-4">
            {mine.map((a) => {
              const st = STATUS[a.status] ?? STATUS.submitted;
              return (
                <li key={a.id} className="rounded-xl border border-white/10 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={st.tone}>{st.label}</Pill>
                    <span className="text-xs text-zinc-500">
                      {categoryLabel(a.category)}
                      {a.week ? ` · week ${a.week}` : ""} · {formatDate(a.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 font-medium text-white">{a.title}</p>
                  {a.metric ? <p className="text-sm text-accent">{a.metric}</p> : null}
                  {a.evidenceUrl ? (
                    <a
                      href={a.evidenceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-zinc-400 underline hover:text-white"
                    >
                      Evidence
                    </a>
                  ) : null}
                  <form
                    action={setMyAchievementConsent}
                    className="mt-3 flex flex-wrap items-center gap-3 text-sm"
                  >
                    <input type="hidden" name="id" value={a.id} />
                    <select
                      name="visibility"
                      defaultValue={a.visibility}
                      className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1.5 text-sm text-white"
                    >
                      {VISIBILITIES.map((v) => (
                        <option key={v} value={v}>
                          {VISIBILITY_LABELS[v]}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1.5 text-zinc-300">
                      <input
                        type="checkbox"
                        name="useForBenchmark"
                        defaultChecked={a.useForBenchmark}
                      />
                      Help future mentees (anonymised)
                    </label>
                    <SubmitButton className="rounded-full border border-white/20 px-3 py-1 text-xs font-medium text-white hover:bg-white/10">
                      Save consent
                    </SubmitButton>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {others.length ? (
        <Card>
          <CardTitle kicker="Proof it can be done" title="What past mentees achieved" />
          <ul className="grid gap-3 sm:grid-cols-2">
            {others.map((a) => (
              <li key={a.id} className="rounded-xl border border-white/10 p-4">
                <p className="text-xs text-zinc-500">
                  {a.categoryLabel}
                  {a.week ? ` · by week ${a.week}` : ""}
                </p>
                <p className="mt-1 font-medium text-white">{a.title}</p>
                {a.metric ? <p className="text-sm text-accent">{a.metric}</p> : null}
                <p className="mt-1 text-xs text-zinc-500">
                  {a.who}
                  {a.cohortLabel ? `, ${a.cohortLabel}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
