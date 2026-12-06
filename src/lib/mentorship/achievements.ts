import "server-only";
import { prisma } from "@/lib/prisma";
import type { MentorshipAchievement, MentorshipMentee } from "@prisma/client";
import { ensureMentorshipTables } from "@/lib/mentorship/setup";
import { listCohorts, clockFor } from "@/lib/mentorship/cohorts";
import { PROGRAM_WEEKS } from "@/lib/mentorship/constants";

// Achievements: what mentees reached in or after the programme.
//
// Three consumers, three rules:
// 1. Public showcase (/mentorship/outcomes, /mentorship, llms.txt): only
//    status "verified" AND visibility other than "private", shown at the
//    mentee's chosen level (anonymous, first name, or full name).
// 2. Plan generation (goal-draft.ts, program-gen.ts): only verified rows the
//    mentee opted in to with useForBenchmark, always anonymised, as proof of
//    what is achievable. Never names.
// 3. Honest numbers: every public claim carries its denominator (mentees
//    enrolled, cohorts finished) so a small programme never overstates.

export const ACHIEVEMENT_CATEGORIES = [
  "capstone",
  "internship",
  "job",
  "certification",
  "publication",
  "award",
  "skill",
  "other",
] as const;
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];

export const ACHIEVEMENT_CATEGORY_LABELS: Record<AchievementCategory, string> = {
  capstone: "Capstone shipped",
  internship: "Internship",
  job: "Job offer",
  certification: "Certification",
  publication: "Publication",
  award: "Award or competition",
  skill: "New skill proven",
  other: "Milestone",
};

export const VISIBILITIES = ["private", "anonymous", "first_name", "full_name"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const VISIBILITY_LABELS: Record<Visibility, string> = {
  private: "Private: only my mentor sees it",
  anonymous: "Anonymous: shown as 'a mentee'",
  first_name: "First name and cohort",
  full_name: "Full name",
};

export function isCategory(v: string): v is AchievementCategory {
  return (ACHIEVEMENT_CATEGORIES as readonly string[]).includes(v);
}
export function isVisibility(v: string): v is Visibility {
  return (VISIBILITIES as readonly string[]).includes(v);
}

export function categoryLabel(c: string): string {
  return isCategory(c) ? ACHIEVEMENT_CATEGORY_LABELS[c] : "Milestone";
}

// Validates an evidence link: http(s) only, so nothing odd is ever rendered
// as a link on the public page.
export function cleanUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

export type PublicAchievement = {
  id: string;
  who: string;
  cohortLabel: string | null;
  category: string;
  categoryLabel: string;
  title: string;
  detail: string | null;
  metric: string | null;
  evidenceUrl: string | null;
  track: string | null;
  week: number | null;
  achievedAt: Date | null;
  featured: boolean;
};

function displayName(
  a: Pick<MentorshipAchievement, "visibility" | "personName">,
  menteeName: string | null,
): string {
  const name = (menteeName ?? a.personName ?? "").trim();
  if (a.visibility === "full_name" && name) return name;
  if (a.visibility === "first_name" && name) return name.split(/\s+/)[0];
  return "A mentee";
}

// Verified, consented achievements for public pages. Never throws: a public
// page must render even if the table is missing or the database is down.
export async function publicAchievements(limit = 60): Promise<PublicAchievement[]> {
  try {
    await ensureMentorshipTables();
    const rows = await prisma.mentorshipAchievement.findMany({
      where: { status: "verified", visibility: { not: "private" } },
      orderBy: [{ featured: "desc" }, { achievedAt: "desc" }, { createdAt: "desc" }],
      take: limit,
    });
    const ids = [...new Set(rows.map((r) => r.menteeId).filter((v): v is string => !!v))];
    const [mentees, cohorts] = await Promise.all([
      ids.length
        ? prisma.mentorshipMentee.findMany({
            where: { id: { in: ids } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
      listCohorts(),
    ]);
    const nameOf = new Map(mentees.map((m) => [m.id, m.name]));
    const cohortLabel = new Map(cohorts.map((c) => [c.id, c.label]));
    return rows.map((r) => ({
      id: r.id,
      who: displayName(r, r.menteeId ? (nameOf.get(r.menteeId) ?? null) : null),
      cohortLabel: r.cohort ? (cohortLabel.get(r.cohort) ?? r.cohort) : null,
      category: r.category,
      categoryLabel: categoryLabel(r.category),
      title: r.title,
      detail: r.detail,
      metric: r.metric,
      evidenceUrl: r.evidenceUrl,
      track: r.track,
      week: r.week,
      achievedAt: r.achievedAt,
      featured: r.featured,
    }));
  } catch {
    return [];
  }
}

export type OutcomeStats = {
  enrolled: number; // approved mentees who completed signup, all cohorts
  finishedCohorts: number; // cohorts whose 13 weeks are over
  finishedMentees: number; // mentees in those cohorts
  verified: number; // verified achievements (any visibility)
  menteesWithVerified: number; // distinct mentees with at least one
  byCategory: { category: string; label: string; count: number }[];
};

// Programme-wide denominators for honest reporting. Private achievements are
// counted (as numbers only, never shown).
export async function outcomeStats(): Promise<OutcomeStats | null> {
  try {
    await ensureMentorshipTables();
    const [cohorts, mentees, verified] = await Promise.all([
      listCohorts(),
      prisma.mentorshipMentee.findMany({
        where: { onboardedAt: { not: null }, approval: "approved" },
        select: { id: true, cohort: true },
      }),
      prisma.mentorshipAchievement.findMany({
        where: { status: "verified" },
        select: { menteeId: true, personName: true, category: true },
      }),
    ]);
    const finished = cohorts.filter((c) => {
      const clock = clockFor(c);
      return c.status === "closed" || clock.week > PROGRAM_WEEKS;
    });
    const finishedIds = new Set(finished.map((c) => c.id));
    const counts = new Map<string, number>();
    for (const v of verified) counts.set(v.category, (counts.get(v.category) ?? 0) + 1);
    // Alumni recorded by the mentor outside the portal were enrolled too:
    // count them in the denominator so "mentees with a win" never exceeds it.
    const alumni = new Set(
      verified.filter((v) => !v.menteeId && v.personName).map((v) => v.personName!.trim().toLowerCase()),
    );
    return {
      enrolled: mentees.length + alumni.size,
      finishedCohorts: finished.length,
      finishedMentees: mentees.filter((m) => finishedIds.has(m.cohort)).length,
      verified: verified.length,
      menteesWithVerified: new Set(
        verified.map((v) => v.menteeId ?? `alum:${(v.personName ?? "").trim().toLowerCase()}`),
      ).size,
      byCategory: [...counts.entries()]
        .map(([category, count]) => ({ category, label: categoryLabel(category), count }))
        .sort((a, b) => b.count - a.count),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Benchmarks for plan generation
// ---------------------------------------------------------------------------

const STOP = new Set([
  "and", "the", "for", "with", "into", "from", "that", "this", "want", "work",
  "engineering", "engineer", "chemical", "company", "role", "roles", "also",
]);

function words(text: string | null | undefined): Set<string> {
  return new Set(
    (text ?? "")
      .toLowerCase()
      .split(/[^a-z0-9+#]+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

// Up to `limit` verified, benchmark-consented achievements, most relevant to
// this mentee's interests and dream roles first (simple word overlap; the
// pool is small). Returns a prompt block, or null when there is nothing yet.
// No names, ever: the model sees category, week, track and the result.
export async function benchmarkBlock(
  mentee: Pick<MentorshipMentee, "id" | "interests" | "dreamRoles" | "aspirations" | "skills" | "track">,
  limit = 6,
): Promise<string | null> {
  try {
    const rows = await prisma.mentorshipAchievement.findMany({
      where: {
        status: "verified",
        useForBenchmark: true,
        OR: [{ menteeId: null }, { menteeId: { not: mentee.id } }],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    if (!rows.length) return null;
    const mine = words(
      [mentee.interests, mentee.dreamRoles, mentee.aspirations, mentee.skills, mentee.track].join(" "),
    );
    const scored = rows
      .map((r) => {
        const theirs = words([r.track, r.title, r.detail, r.metric].join(" "));
        let overlap = 0;
        for (const w of theirs) if (mine.has(w)) overlap += 1;
        // Capstones are the most transferable proof point for a new plan.
        return { r, score: overlap * 2 + (r.category === "capstone" ? 1 : 0) + (r.featured ? 1 : 0) };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    const lines = scored.map(({ r }) => {
      const when = r.week ? `by week ${r.week}` : "after the programme";
      const bits = [
        `[${categoryLabel(r.category)}, ${when}${r.track ? `, track: ${r.track}` : ""}]`,
        r.title,
        r.metric ? `(${r.metric})` : null,
      ];
      return `- ${bits.filter(Boolean).join(" ")}`;
    });
    return [
      `WHAT PAST MENTEES OF THIS PROGRAMME ACHIEVED (verified by the mentor, anonymised; ${rows.length} verified outcomes on record, most relevant shown):`,
      ...lines,
      "Use these as calibration of what is realistically achievable in this programme: aim this mentee's capstone and goals at or slightly above this bar, borrow shapes that worked, and time milestones to the weeks shown. Never copy one verbatim, never name past mentees, and never promise an outcome such as a job.",
    ].join("\n");
  } catch {
    return null;
  }
}
