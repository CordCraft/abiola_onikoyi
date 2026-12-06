import Link from "next/link";
import type { Metadata } from "next";
import { Nav } from "@/components/site/Nav";
import { Footer } from "@/components/site/Footer";
import { Reveal } from "@/components/anim/Reveal";
import { outcomeStats, publicAchievements } from "@/lib/mentorship/achievements";
import { JsonLd, PERSON_ID, PROGRAM_ID, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Mentorship outcomes",
  description:
    "Verified achievements of chemical engineering students in Abiola Onikoyi's NSChE UNILAG mentorship programme: shipped capstone projects, certifications, internships and more, with honest totals.",
  alternates: { canonical: "/mentorship/outcomes" },
  openGraph: {
    title: "What mentees achieved · NSChE UNILAG mentorship",
    description:
      "Shipped capstones, certifications and internships from a three-month mentorship for Nigerian chemical engineering students. Every result checked against evidence.",
    url: `${SITE_URL}/mentorship/outcomes`,
    images: [{ url: "/mentorship/hero.jpg" }],
  },
};

export const revalidate = 3600;

export default async function OutcomesPage() {
  const [items, stats] = await Promise.all([publicAchievements(60), outcomeStats()]);
  const featured = items.filter((a) => a.featured);
  const rest = items.filter((a) => !a.featured);

  const ld = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${SITE_URL}/mentorship/outcomes#page`,
    url: `${SITE_URL}/mentorship/outcomes`,
    name: "Mentorship outcomes",
    about: { "@id": PROGRAM_ID },
    author: { "@id": PERSON_ID },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: items.length,
      itemListElement: items.slice(0, 30).map((a, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "CreativeWork",
          name: a.title,
          description: [a.metric, a.detail].filter(Boolean).join(". ") || undefined,
          genre: a.categoryLabel,
          url: a.evidenceUrl ?? undefined,
          dateCreated: a.achievedAt?.toISOString(),
        },
      })),
    },
  };

  return (
    <>
      <JsonLd data={ld} />
      <Nav />
      <main className="flex-1 pt-28">
        <section className="mx-auto max-w-5xl px-6 py-16">
          <Reveal>
            <Link href="/mentorship" className="text-sm text-zinc-400 hover:text-white">
              ← The programme
            </Link>
            <p className="mt-6 text-sm font-semibold uppercase tracking-[0.25em] gradient-text">
              Outcomes
            </p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
              What mentees have achieved
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-zinc-400">
              Every result below was checked by the mentor against evidence and is shown with the
              mentee&apos;s consent, at the level of detail they chose. Totals include everyone who
              enrolled, not just the success stories.
            </p>
          </Reveal>

          {stats ? (
            <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                [stats.enrolled, "mentees enrolled"],
                [stats.verified, "verified achievements"],
                [stats.menteesWithVerified, "mentees with a verified win"],
                [stats.finishedCohorts, stats.finishedCohorts === 1 ? "cohort completed" : "cohorts completed"],
              ].map(([v, l]) => (
                <div key={String(l)} className="glass rounded-2xl px-4 py-3">
                  <p className="text-2xl font-semibold tracking-tight text-white">{v}</p>
                  <p className="mt-0.5 text-xs text-zinc-400">{l}</p>
                </div>
              ))}
            </div>
          ) : null}
          {stats && stats.enrolled > 0 && stats.enrolled < 10 ? (
            <p className="mt-3 text-xs text-zinc-500">
              Small sample: cohorts are deliberately small, so read percentages with care.
            </p>
          ) : null}

          {items.length === 0 ? (
            <div className="glass mt-12 rounded-3xl p-8 text-zinc-300">
              <h2 className="text-xl font-semibold text-white">Results are being verified</h2>
              <p className="mt-2 max-w-2xl text-zinc-400">
                Achievements appear here once the mentor has checked the evidence and the mentee
                has agreed to share them, so this page grows with every cohort.
              </p>
              <Link
                href="/mentorship/join"
                className="mt-6 inline-block rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-semibold text-zinc-950"
              >
                Join the next cohort
              </Link>
            </div>
          ) : (
            <>
              {featured.length ? (
                <div className="mt-12 grid gap-5 md:grid-cols-2">
                  {featured.map((a) => (
                    <article key={a.id} className="glass glow-card rounded-3xl p-7">
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
                        {a.categoryLabel}
                        {a.week ? ` · week ${a.week} of 13` : ""}
                      </p>
                      <h2 className="mt-3 text-xl font-semibold text-white">{a.title}</h2>
                      {a.metric ? <p className="mt-1 font-medium text-accent">{a.metric}</p> : null}
                      {a.detail ? (
                        <p className="mt-3 text-sm leading-relaxed text-zinc-400">{a.detail}</p>
                      ) : null}
                      <p className="mt-4 text-sm text-zinc-500">
                        {a.who}
                        {a.cohortLabel ? `, ${a.cohortLabel}` : ""}
                        {a.track ? ` · ${a.track}` : ""}
                      </p>
                      {a.evidenceUrl ? (
                        <a
                          href={a.evidenceUrl}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="mt-3 inline-block text-sm font-semibold text-accent hover:underline"
                        >
                          See the evidence →
                        </a>
                      ) : null}
                    </article>
                  ))}
                </div>
              ) : null}

              {rest.length ? (
                <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {rest.map((a) => (
                    <li key={a.id} className="glass rounded-2xl p-5">
                      <p className="text-xs text-zinc-500">
                        {a.categoryLabel}
                        {a.week ? ` · week ${a.week}` : ""}
                      </p>
                      <p className="mt-1 font-medium text-white">{a.title}</p>
                      {a.metric ? <p className="text-sm text-accent">{a.metric}</p> : null}
                      <p className="mt-2 text-xs text-zinc-500">
                        {a.who}
                        {a.cohortLabel ? `, ${a.cohortLabel}` : ""}
                      </p>
                      {a.evidenceUrl ? (
                        <a
                          href={a.evidenceUrl}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="mt-2 inline-block text-xs text-zinc-400 underline hover:text-white"
                        >
                          Evidence
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}

          <p className="mt-12 max-w-2xl text-xs leading-relaxed text-zinc-500">
            How to read this page: results are reported as achieved during or after the programme,
            not caused by it. Week numbers show when in the 13 weeks a result landed. Mentees can
            withdraw their consent at any time and their entry is removed.
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}
