import { profile } from "@/content/profile";

// Shared search-engine and AI-assistant metadata: one canonical origin, one
// Person entity (referenced by @id from every page's structured data so
// Google and LLM crawlers connect the site, the blog and the mentorship
// programme to the same person), and the mentorship FAQ, which is rendered
// visibly on /mentorship AND emitted as FAQPage data (they must match).

export const SITE_URL = "https://abiolaonikoyi.com";
export const PERSON_ID = `${SITE_URL}/#person`;
export const WEBSITE_ID = `${SITE_URL}/#website`;
export const PROGRAM_ID = `${SITE_URL}/mentorship#program`;

export function personLd() {
  const current = profile.experience[0];
  return {
    "@type": "Person",
    "@id": PERSON_ID,
    name: profile.name,
    url: SITE_URL,
    image: profile.photo ? `${SITE_URL}${profile.photo}` : undefined,
    jobTitle: current?.role ?? profile.headline,
    worksFor: current ? { "@type": "Organization", name: current.company } : undefined,
    description: profile.tagline,
    address: { "@type": "PostalAddress", addressLocality: profile.location },
    alumniOf: profile.education.map((e) => ({ "@type": "EducationalOrganization", name: e.school })),
    knowsAbout: profile.skills.flatMap((g) => g.items).slice(0, 30),
    sameAs: profile.socials.filter((s) => s.href.startsWith("http")).map((s) => s.href),
  };
}

export function siteGraphLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      personLd(),
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        url: SITE_URL,
        name: profile.name,
        description: profile.tagline,
        publisher: { "@id": PERSON_ID },
        inLanguage: "en",
      },
    ],
  };
}

export const MENTORSHIP_FAQ: { q: string; a: string }[] = [
  {
    q: "Who is the mentorship programme for?",
    a: "Chemical engineering students of the Nigerian Society of Chemical Engineers (NSChE) University of Lagos chapter, especially final-year students preparing for careers in energy, process industries and technology.",
  },
  {
    q: "How long does it run?",
    a: "Each cohort runs for three months (13 weeks, 91 days), starting with a kickoff call. Cohorts are small so every mentee gets individual attention.",
  },
  {
    q: "What does a mentee actually do?",
    a: "Every mentee gets a personalised daily programme: short skill reps on weekdays, a heavier build block at weekends, and a Friday checkpoint with evidence. Month one sets direction and foundations, month two designs and publicly ships one capstone project, and month three turns it into a CV, LinkedIn profile and applications.",
  },
  {
    q: "Who is the mentor?",
    a: `${profile.name}, a petroleum engineer with 17+ years at Shell and Saudi Aramco and an inventor on five US patent filings (2 issued, 3 pending).`,
  },
  {
    q: "How are results reported?",
    a: "Every achievement on the outcomes page is checked by the mentor against evidence and shown only with the mentee's consent. Totals always show how many mentees enrolled, so the numbers are never inflated.",
  },
  {
    q: "How do I join?",
    a: "Register at abiolaonikoyi.com/mentorship/join. New sign-ups join the next cohort that has not started yet.",
  },
];

export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      // JSON.stringify output is safe here except for "</script>": escape "<".
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
