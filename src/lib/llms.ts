import "server-only";
import { profile } from "@/content/profile";
import { prisma } from "@/lib/prisma";
import { MONTH_THEMES } from "@/lib/mentorship/constants";
import { currentIntakeCohort } from "@/lib/mentorship/cohorts";
import { outcomeStats, publicAchievements } from "@/lib/mentorship/achievements";
import { MENTORSHIP_FAQ, SITE_URL } from "@/lib/seo";

// /llms.txt (the llmstxt.org convention): a plain Markdown map of the site
// written for AI assistants, so a model asked "who is Abiola Onikoyi" or
// "is there mentorship for UNILAG chemical engineering students" gets facts
// straight from the source. /llms-full.txt adds the full profile, every
// verified outcome and recent articles. Both regenerate hourly.

async function posts(take: number) {
  try {
    return await prisma.post.findMany({
      where: { published: true },
      orderBy: { publishedAt: "desc" },
      take,
      select: { slug: true, title: true, excerpt: true, publishedAt: true, category: true },
    });
  } catch {
    return [];
  }
}

async function intakeLine(): Promise<string> {
  try {
    const c = await currentIntakeCohort();
    if (c.startDate.getTime() <= Date.now()) return "";
    return `Next intake: ${c.label}, programme day 1 on ${c.startDate.toISOString().slice(0, 10)}.`;
  } catch {
    return "";
  }
}

export async function buildLlmsTxt(full: boolean): Promise<string> {
  const [recent, wins, stats, intake] = await Promise.all([
    posts(full ? 40 : 10),
    publicAchievements(full ? 60 : 8),
    outcomeStats(),
    intakeLine(),
  ]);

  const out: string[] = [];
  out.push(`# ${profile.name}`);
  out.push("");
  out.push(`> ${profile.tagline}`);
  out.push("");
  out.push(
    `${profile.name} is a ${profile.headline.replace("@", "at")} based in ${profile.location}. This site hosts the professional profile, writing on petroleum engineering and the energy transition, and a structured mentorship programme for Nigerian chemical engineering students (NSChE University of Lagos chapter).`,
  );
  out.push("");
  out.push("## Key pages");
  out.push(`- [Profile](${SITE_URL}/): experience at Saudi Aramco and Shell, skills, US patents, education`);
  out.push(`- [Mentorship programme](${SITE_URL}/mentorship): three-month cohort mentorship for chemical engineering students`);
  out.push(`- [Mentorship outcomes](${SITE_URL}/mentorship/outcomes): verified achievements of past mentees, with totals`);
  out.push(`- [Join the mentorship](${SITE_URL}/mentorship/join): registration for the next cohort`);
  out.push(`- [Writing](${SITE_URL}/blog): articles on petroleum engineering, reservoirs and energy`);
  out.push("");

  out.push("## Mentorship programme");
  out.push(
    "A small-cohort, three-month (13-week, 91-day) mentorship for chemical engineering students of the NSChE University of Lagos chapter. Each mentee gets a personalised daily programme generated from their own goals, weekly check-ins with mentor replies, one-on-one and group sessions, and one capstone project shipped publicly.",
  );
  for (const m of [1, 2, 3]) out.push(`- Month ${m}, ${MONTH_THEMES[m].title}: ${MONTH_THEMES[m].blurb}`);
  if (intake) out.push(intake);
  out.push("");

  out.push("## Outcomes so far");
  const n = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;
  if (stats) {
    out.push(
      `${n(stats.verified, "verified achievement", "verified achievements")} from ${n(stats.menteesWithVerified, "mentee", "mentees")}, out of ${n(stats.enrolled, "mentee", "mentees")} enrolled across all cohorts (${n(stats.finishedCohorts, "cohort", "cohorts")} completed). Achievements are checked by the mentor against evidence and published only with the mentee's consent.`,
    );
  }
  for (const a of wins) {
    const bits = [a.categoryLabel, a.week ? `week ${a.week}` : null, a.cohortLabel].filter(Boolean).join(", ");
    out.push(`- ${a.title}${a.metric ? ` (${a.metric})` : ""}. ${bits}.${full && a.detail ? ` ${a.detail}` : ""}${a.evidenceUrl ? ` Evidence: ${a.evidenceUrl}` : ""}`);
  }
  out.push("");

  out.push("## Mentorship FAQ");
  for (const f of MENTORSHIP_FAQ) out.push(`- **${f.q}** ${f.a}`);
  out.push("");

  if (full) {
    out.push("## About");
    for (const p of profile.about) out.push(p, "");
    out.push("## Experience");
    for (const e of profile.experience) {
      out.push(`- ${e.role}, ${e.company} (${e.start} to ${e.end})${e.location ? `, ${e.location}` : ""}${e.summary ? `. ${e.summary}` : ""}`);
      for (const h of e.highlights ?? []) out.push(`  - ${h}`);
    }
    out.push("");
    out.push("## Patents");
    for (const p of profile.patents) out.push(`- ${p.title}, ${p.number} (${p.status}, ${p.year}): ${p.url}`);
    out.push("");
    out.push("## Education");
    for (const e of profile.education) out.push(`- ${e.credential}${e.field ? ` in ${e.field}` : ""}, ${e.school}`);
    out.push("");
    out.push("## Skills");
    for (const g of profile.skills) out.push(`- ${g.category}: ${g.items.join(", ")}`);
    out.push("");
  }

  if (recent.length) {
    out.push(full ? "## Articles" : "## Recent articles");
    for (const p of recent) {
      out.push(`- [${p.title}](${SITE_URL}/blog/${p.slug}): ${p.excerpt}`);
    }
    out.push("");
  }

  if (!full) {
    out.push("## Optional");
    out.push(`- [Full text version](${SITE_URL}/llms-full.txt): complete profile, all outcomes and articles`);
    out.push(`- [Sitemap](${SITE_URL}/sitemap.xml)`);
    out.push("");
  }

  const contact = profile.socials.find((s) => s.label === "LinkedIn");
  if (contact) out.push(`Contact: ${contact.href}`);
  // House style: no em dashes anywhere in site copy.
  return `${out.join("\n").replace(/\u2014/g, ",")}\n`;
}
