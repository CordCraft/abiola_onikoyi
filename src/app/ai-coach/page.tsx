import type { Metadata } from "next";
import { Nav } from "@/components/site/Nav";
import { Footer } from "@/components/site/Footer";
import { Reveal } from "@/components/anim/Reveal";
import { HeroTerminal } from "@/components/coach/HeroTerminal";
import { BuildWall } from "@/components/coach/BuildWall";
import { SlotPicker } from "@/components/coach/SlotPicker";
import { BUILDS, BUILD_TOTALS, JOURNEY, MILLION } from "@/content/builds";
import { COACHING, COACHING_FAQ, bookingHref, bookingMailto } from "@/content/coaching";
import { JsonLd, PERSON_ID, SITE_URL } from "@/lib/seo";

const PAGE = `${SITE_URL}/ai-coach`;
const SERVICE_ID = `${PAGE}#service`;

export const metadata: Metadata = {
  title: "AI coach: learn to use Claude and ChatGPT to reach any goal",
  description:
    "One-hour, hands-on AI coaching with Abiola Onikoyi for USD 100. A Saudi Aramco engineer who has shipped 16 products with Claude in six months shows you how to use AI and chatbots to build a business, a website, a career move or a calmer week. Live video call, evenings Riyadh time.",
  keywords: [
    "AI coach",
    "AI coaching",
    "Claude coach",
    "ChatGPT coach",
    "learn to use AI",
    "AI for beginners",
    "AI for small business",
    "build a website with AI",
    "Claude Code coaching",
    "AI productivity coach",
    "AI coach Nigeria",
    "AI coach Saudi Arabia",
    "AI coach Canada",
    "Abiola Onikoyi",
  ],
  alternates: { canonical: "/ai-coach", types: { "text/plain": "/llms.txt" } },
  openGraph: {
    title: "I build companies with AI after work. One hour and I'll show you how.",
    description:
      "16 products shipped with Claude in six months, three of them making money. Book a one-hour, hands-on AI coaching session for USD 100.",
    url: PAGE,
    type: "website",
    images: [{ url: "/photo.jpg", alt: "Abiola Onikoyi, AI coach" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI coaching with Abiola Onikoyi",
    description: "16 products shipped with AI in six months. One hour, USD 100, hands-on.",
    images: ["/photo.jpg"],
  },
};

const GOALS = [
  "Launch a side business",
  "Build your website this week",
  "Write a CV that gets calls",
  "Automate your WhatsApp replies",
  "Pass IELTS",
  "Get your taxes in order",
  "Plan meals and workouts",
  "Run a rental property",
  "Write a business plan",
  "Answer customers faster",
  "Study smarter",
  "Make an app without coding",
  "Organise your week",
  "Grow on social media",
];

const LIFE_AREAS = [
  { icon: "M3 21h18M5 21V7l7-4 7 4v14M9 9h1m4 0h1M9 13h1m4 0h1M9 17h1m4 0h1", title: "Business", body: "Find the idea, build the site, take payments, answer customers, market it." },
  { icon: "M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2zM16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2", title: "Career", body: "CVs, cover letters, interview practice, a portfolio, the move you keep postponing." },
  { icon: "M12 6.25v13.5M6.75 12h10.5M3 12a9 9 0 1018 0 9 9 0 00-18 0z", title: "Money", body: "Budgets, paperwork, taxes, invoices and a clear view of where it all goes." },
  { icon: "M4.5 12.75l6 6 9-13.5", title: "Productivity", body: "An assistant that reads, drafts, plans and reminds, so your evenings come back." },
  { icon: "M12 21s-7-4.35-7-10a4 4 0 017-2.65A4 4 0 0119 11c0 5.65-7 10-7 10z", title: "Health and family", body: "Routines, meal plans, training plans, school runs and family admin." },
  { icon: "M12 14l9-5-9-5-9 5 9 5zm0 0v7m-6-4.5V12", title: "Learning", body: "Exams, languages, new skills: a tutor that adapts to you, at 2am if needed." },
];

const STEPS = [
  { t: "Before we meet", d: "You send your goal in two lines. I come with a plan for the hour." },
  { t: "Minutes 0 to 10", d: "We pin down the one outcome that would make this hour worth it." },
  { t: "Minutes 10 to 50", d: "Hands on keyboard. We build it together with Claude or ChatGPT, on your screen, with your data." },
  { t: "Minutes 50 to 60", d: "You leave with it working, plus the prompts and next steps to keep going alone." },
];

function fmtUsd(n: number) {
  return `USD ${n.toLocaleString("en-US")}`;
}

export default function AiCoachPage() {
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["Service", "ProfessionalService"],
        "@id": SERVICE_ID,
        name: "AI coaching with Abiola Onikoyi",
        serviceType: "AI coaching",
        description:
          "A one-hour, hands-on video session teaching people how to use Claude, ChatGPT and other AI assistants to reach a real goal: starting or growing a business, building a website or app, career moves, studying, money and paperwork, health and family routines.",
        url: PAGE,
        image: `${SITE_URL}/photo.jpg`,
        provider: { "@id": PERSON_ID },
        founder: { "@id": PERSON_ID },
        areaServed: "Worldwide",
        availableLanguage: ["English"],
        priceRange: "USD 100 per hour",
        availableChannel: {
          "@type": "ServiceChannel",
          serviceUrl: `${PAGE}#book`,
          name: "Live video call (Google Meet)",
        },
        openingHoursSpecification: [
          {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: ["Sunday", "Monday", "Tuesday", "Wednesday", "Saturday"],
            opens: "19:00:00+03:00",
            closes: "22:00:00+03:00",
          },
        ],
        offers: {
          "@type": "Offer",
          name: "One-hour AI coaching session",
          price: COACHING.price.amount,
          priceCurrency: COACHING.price.currency,
          availability: "https://schema.org/InStock",
          url: `${PAGE}#book`,
          acceptedPaymentMethod: ["PayPal", "Credit card (Stripe)", "Paystack", "Wise bank transfer", "Interac e-Transfer", "Cryptocurrency (USDT, USDC)"],
          eligibleDuration: { "@type": "QuantitativeValue", value: 1, unitCode: "HUR" },
        },
        knowsAbout: ["Claude", "ChatGPT", "Claude Code", "AI agents", "prompt engineering", "no-code app building", "AI automation", "WhatsApp automation", "small business AI"],
      },
      {
        "@type": "ItemList",
        name: "Products built with AI by Abiola Onikoyi",
        numberOfItems: BUILDS.length,
        itemListElement: BUILDS.map((b, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "CreativeWork",
            name: b.name,
            description: `${b.tagline}. ${b.what}`,
            url: b.url ? (b.url.startsWith("/") ? `${SITE_URL}${b.url}` : b.url) : undefined,
            creator: { "@id": PERSON_ID },
            dateCreated: b.started,
          },
        })),
      },
      {
        "@type": "FAQPage",
        mainEntity: COACHING_FAQ.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "AI coach", item: PAGE },
        ],
      },
    ],
  };

  const reached = MILLION.milestones.filter((m) => m.reached).length;
  const pct = MILLION.revenueToDateUsd != null ? Math.max(0.6, (MILLION.revenueToDateUsd / MILLION.goalUsd) * 100) : null;
  const bookExternal = Boolean(COACHING.booking.primary);

  return (
    <>
      <JsonLd data={ld} />
      <Nav />
      <main className="flex-1 overflow-x-hidden">
        {/* ------------------------------------------------------------ Hero */}
        <section className="relative flex min-h-[100svh] items-center overflow-hidden pt-24">
          <div aria-hidden className="absolute inset-0 overflow-hidden">
            <div className="aurora" />
            <div className="grid-floor absolute inset-0" />
            <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
          </div>

          <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-6 pb-20 lg:grid-cols-[1.1fr_1fr]">
            <Reveal y={30} stagger={0.1}>
              <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-zinc-300">
                <span className="pulse-ring h-2 w-2 rounded-full bg-emerald-400" />
                AI coach · 1 hour · {fmtUsd(COACHING.price.amount)}
              </p>
              <h1 className="mt-6 text-4xl font-semibold leading-[1.04] tracking-tight text-white sm:text-6xl lg:text-[3.4rem] xl:text-[4rem]">
                By day I engineer oil fields.{" "}
                <span className="gradient-text">By night I build companies with AI.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-zinc-300">
                In six months of evenings I shipped {BUILD_TOTALS.products} products with Claude, and{" "}
                {BUILD_TOTALS.earning} of them make money. I am not a software engineer. I learned to talk to AI.
                Give me one hour and I will teach you to do the same for whatever you are chasing.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <a
                  href="#book"
                  className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-7 py-3.5 text-sm font-semibold text-zinc-950 shadow-[0_8px_30px_-6px] shadow-accent/50 transition hover:brightness-110"
                >
                  Book a session · {fmtUsd(COACHING.price.amount)}
                </a>
                <a
                  href="#builds"
                  className="rounded-full border border-white/20 px-7 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/10"
                >
                  See the receipts
                </a>
              </div>
              <dl className="mt-12 grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { v: String(BUILD_TOTALS.products), l: "products shipped" },
                  { v: String(BUILD_TOTALS.earning), l: "making money" },
                  { v: BUILD_TOTALS.commits, l: "commits" },
                  { v: String(BUILD_TOTALS.months), l: "months, after work" },
                ].map((s) => (
                  <div key={s.l} className="glass rounded-2xl px-4 py-3">
                    <dt className="sr-only">{s.l}</dt>
                    <dd className="text-2xl font-semibold tracking-tight text-white">{s.v}</dd>
                    <p className="mt-0.5 text-xs text-zinc-400">{s.l}</p>
                  </div>
                ))}
              </dl>
            </Reveal>

            <Reveal y={40}>
              <div className="relative">
                <div aria-hidden className="float-y absolute -right-3 -top-6 z-10 rounded-full bg-amber-300 px-3 py-1 text-xs font-bold text-zinc-950 shadow-lg">
                  real products ↓
                </div>
                <HeroTerminal />
                <p className="mt-3 text-center text-xs text-zinc-500">
                  Every line above is a product on this page.
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ------------------------------------------------------- Marquee */}
        <section aria-label="Goals people bring" className="marquee border-y hairline bg-white/[0.02] py-5">
          <div className="flex overflow-hidden">
            <div className="marquee-track flex shrink-0 gap-3 pr-3">
              {[...GOALS, ...GOALS].map((g, i) => (
                <span key={i} className="whitespace-nowrap rounded-full border border-white/10 px-4 py-1.5 text-sm text-zinc-300" aria-hidden={i >= GOALS.length}>
                  {g}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* -------------------------------------------------------- Builds */}
        <section id="builds" className="relative py-28">
          <div className="mx-auto max-w-6xl px-6">
            <Reveal>
              <p className="text-sm font-semibold uppercase tracking-[0.25em] gradient-text">The receipts</p>
              <h2 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                Everything I have built with AI. Click any of them.
              </h2>
              <p className="mt-4 max-w-2xl text-zinc-400">
                Live sites, apps, agents and automations, built in the evenings since June 2026. Amber means it is
                taking money from real customers today. Updated {BUILD_TOTALS.asOf}.
              </p>
            </Reveal>
            <div className="mt-10">
              <BuildWall builds={BUILDS} />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------- Million meter */}
        <section id="million" className="relative overflow-hidden py-28">
          <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(251,191,36,0.10),transparent)]" />
          <div className="relative mx-auto max-w-6xl px-6">
            <Reveal>
              <p className="text-sm font-semibold uppercase tracking-[0.25em] money-text">The road to a million</p>
              <h2 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                I am building to <span className="money-text">USD 1,000,000</span> in public. Watch the meter move.
              </h2>
              <p className="mt-4 max-w-2xl text-zinc-400">
                No screenshots of someone else&apos;s Lamborghini. Real milestones, real dates, ticked off as they happen.
                Coach with me and you get the playbook while it is still being written.
              </p>
            </Reveal>

            <Reveal className="mt-12">
              <div className="glass rounded-3xl p-6 sm:p-10">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.25em] text-zinc-500">
                      {pct != null ? "Revenue so far" : "Milestones reached"}
                    </p>
                    <p className="mt-2 text-5xl font-semibold tracking-tight money-text sm:text-7xl">
                      {pct != null ? fmtUsd(MILLION.revenueToDateUsd!) : `${reached} of ${MILLION.milestones.length}`}
                    </p>
                  </div>
                  <p className="text-sm text-zinc-500">Goal {fmtUsd(MILLION.goalUsd)} · updated {MILLION.updated}</p>
                </div>

                <div className="relative mt-8 h-4 overflow-hidden rounded-full bg-white/5">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-200 via-amber-400 to-emerald-400 shadow-[0_0_24px] shadow-amber-400/50"
                    style={{ width: `${pct ?? (reached / MILLION.milestones.length) * 100}%` }}
                  />
                </div>

                <ol className="mt-10 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {MILLION.milestones.map((m) => (
                    <li
                      key={m.label}
                      className={`rounded-2xl border p-4 ${
                        m.reached ? "border-amber-300/30 bg-amber-300/[0.06]" : "border-dashed border-white/15"
                      }`}
                    >
                      <span className={`text-[11px] font-semibold uppercase tracking-wider ${m.reached ? "text-amber-200" : "text-zinc-500"}`}>
                        {m.reached ? `✓ ${m.when}` : m.when}
                      </span>
                      <p className={`mt-1.5 text-sm leading-snug ${m.reached ? "text-white" : "text-zinc-400"}`}>{m.label}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ------------------------------------------------------- Journey */}
        <section id="journey" className="relative py-28">
          <div className="mx-auto max-w-4xl px-6">
            <Reveal>
              <p className="text-sm font-semibold uppercase tracking-[0.25em] gradient-text">My AI journey</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                From the first prompt to a portfolio of companies
              </h2>
            </Reveal>
            <Reveal className="relative mt-14 space-y-10 border-l border-white/10 pl-8" stagger={0.08}>
              {JOURNEY.map((j, i) => (
                <div key={j.when} className="relative">
                  <span
                    className={`absolute -left-[39px] top-1.5 h-4 w-4 rounded-full border-2 border-background ${
                      i === JOURNEY.length - 1 ? "pulse-ring bg-accent" : "bg-gradient-to-br from-accent to-accent-2"
                    }`}
                  />
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">{j.when}</p>
                  <h3 className="mt-1 text-xl font-semibold text-white">{j.title}</h3>
                  <p className="mt-2 leading-relaxed text-zinc-400">{j.body}</p>
                </div>
              ))}
            </Reveal>
          </div>
        </section>

        {/* ------------------------------------------------------- Session */}
        <section id="session" className="relative py-28">
          <div className="mx-auto max-w-6xl px-6">
            <Reveal>
              <p className="text-sm font-semibold uppercase tracking-[0.25em] gradient-text">The session</p>
              <h2 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                One hour. Your goal. You leave with something that works.
              </h2>
              <p className="mt-4 max-w-2xl text-zinc-400">
                Not a lecture and not a slide deck. A live video call where we open Claude (or ChatGPT, or whatever
                you already use) and make real progress on the thing you care about.
              </p>
            </Reveal>

            <Reveal className="mt-12 grid gap-4 md:grid-cols-4" stagger={0.08}>
              {STEPS.map((s, i) => (
                <div key={s.t} className="glass rounded-3xl p-6">
                  <span className="font-mono text-sm gradient-text">0{i + 1}</span>
                  <h3 className="mt-3 font-semibold text-white">{s.t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-400">{s.d}</p>
                </div>
              ))}
            </Reveal>

            <Reveal className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" stagger={0.06}>
              {LIFE_AREAS.map((a) => (
                <div key={a.title} className="glass glow-card rounded-3xl p-6">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-accent/25 to-accent-2/25">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="text-white">
                      <path d={a.icon} />
                    </svg>
                  </span>
                  <h3 className="mt-4 text-lg font-semibold text-white">{a.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{a.body}</p>
                </div>
              ))}
            </Reveal>
          </div>
        </section>

        {/* ---------------------------------------------------------- Book */}
        <section id="book" className="relative py-28">
          <div className="mx-auto max-w-6xl px-6">
            <Reveal>
              <p className="text-sm font-semibold uppercase tracking-[0.25em] gradient-text">Book</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                Pick an evening. <span className="text-zinc-500">{fmtUsd(COACHING.price.amount)} for the hour.</span>
              </h2>
              <p className="mt-4 max-w-2xl text-zinc-400">
                Sunday to Wednesday and Saturday, 7pm to 10pm Riyadh time. The slots below are already in your time
                zone.
              </p>
            </Reveal>

            <Reveal className="mt-10">
              <SlotPicker />
            </Reveal>

            <Reveal className="mt-5 grid gap-4 sm:grid-cols-3" stagger={0.06}>
              {COACHING.booking.options.map((o) => (
                <a
                  key={o.label}
                  href={o.href || bookingMailto(null)}
                  target={o.href ? "_blank" : undefined}
                  rel="noopener noreferrer"
                  className="glass glow-card rounded-2xl p-5"
                >
                  <p className="font-semibold text-white">{o.href ? `Book on ${o.label} ↗` : `${o.label} booking`}</p>
                  <p className="mt-1 text-sm text-zinc-400">{o.href ? o.note : "Opening shortly. Until then, request your slot by email and I confirm within a day."}</p>
                </a>
              ))}
              <a href={bookingMailto(null)} className="glass glow-card rounded-2xl p-5">
                <p className="font-semibold text-white">Email me instead</p>
                <p className="mt-1 text-sm text-zinc-400">Tell me your goal and two times that work. I reply with a confirmed slot and a Meet link.</p>
              </a>
            </Reveal>
          </div>
        </section>

        {/* ----------------------------------------------------------- Pay */}
        <section id="pay" className="relative py-24">
          <div className="mx-auto max-w-6xl px-6">
            <Reveal>
              <p className="text-sm font-semibold uppercase tracking-[0.25em] gradient-text">Pay your way</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                Wherever you are, there is an easy way to pay.
              </h2>
              <p className="mt-4 max-w-2xl text-zinc-400">
                {fmtUsd(COACHING.price.amount)} per session, or the equivalent in your currency. Pay now with a button,
                or choose a method when you book and the details arrive with your confirmation.
              </p>
            </Reveal>

            <Reveal className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" stagger={0.06}>
              {COACHING.payments.map((p) => (
                <div key={p.id} className="glass flex flex-col rounded-3xl p-6">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold text-white">{p.name}</h3>
                    <span className="rounded-full bg-white/5 px-2.5 py-1 font-mono text-[11px] text-zinc-400">{p.currencies}</span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-300">{p.bestFor}</p>
                  <p className="mt-2 text-sm text-zinc-500">{p.note}</p>
                  <div className="mt-auto pt-5">
                    {p.href ? (
                      <a
                        href={p.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-full bg-white px-5 py-2.5 text-center text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200"
                      >
                        Pay {fmtUsd(COACHING.price.amount)} now ↗
                      </a>
                    ) : (
                      <a
                        href={bookingMailto(null)}
                        className="block rounded-full border border-white/20 px-5 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-white/10"
                      >
                        Details sent when you book
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </Reveal>
          </div>
        </section>

        {/* ----------------------------------------------------------- FAQ */}
        <section id="faq" className="relative py-24">
          <div className="mx-auto max-w-3xl px-6">
            <Reveal>
              <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Questions people ask</h2>
            </Reveal>
            <div className="mt-8 divide-y divide-white/10 border-y border-white/10">
              {COACHING_FAQ.map((f) => (
                <details key={f.q} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left font-medium text-white">
                    {f.q}
                    <span className="text-xl text-zinc-500 transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 leading-relaxed text-zinc-400">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------- Final CTA */}
        <section className="relative overflow-hidden py-28">
          <div aria-hidden className="absolute inset-0 overflow-hidden opacity-70">
            <div className="aurora" />
          </div>
          <div className="relative mx-auto max-w-3xl px-6 text-center">
            <Reveal>
              <h2 className="text-4xl font-semibold tracking-tight text-white sm:text-6xl">
                Your first prompt is <span className="gradient-text">one hour away.</span>
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-lg text-zinc-300">
                Bring a goal. Leave with a working AI setup and the confidence to keep building.
              </p>
              <a
                href={bookExternal ? bookingHref(null) : "#book"}
                target={bookExternal ? "_blank" : undefined}
                rel="noopener noreferrer"
                className="mt-9 inline-block rounded-full bg-gradient-to-r from-accent to-accent-2 px-8 py-4 text-sm font-semibold text-zinc-950 shadow-[0_8px_30px_-6px] shadow-accent/50 transition hover:brightness-110"
              >
                Book my session · {fmtUsd(COACHING.price.amount)}
              </a>
            </Reveal>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
