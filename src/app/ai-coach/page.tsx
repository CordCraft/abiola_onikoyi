import type { Metadata } from "next";
import { Instrument_Serif } from "next/font/google";
import { Nav } from "@/components/site/Nav";
import { Footer } from "@/components/site/Footer";
import { Reveal } from "@/components/anim/Reveal";
import { TypeLine } from "@/components/coach/TypeLine";
import { BuildIndex } from "@/components/coach/BuildIndex";
import { SlotPicker } from "@/components/coach/SlotPicker";
import { CopyText } from "@/components/coach/CopyText";
import { ProofForm } from "@/components/coach/ProofForm";
import { LeadForm } from "@/components/coach/LeadForm";
import { CoachTracker } from "@/components/coach/CoachTracker";
import { BUILDS, BUILD_TOTALS, JOURNEY, MILLION } from "@/content/builds";
import { COACHING, COACHING_FAQ, type PayRail } from "@/content/coaching";
import { JsonLd, PERSON_ID, SITE_URL } from "@/lib/seo";

// Design notes (editorial system, see .ed in globals.css):
// one serif for display and one sans for reading (Vignelli), ruled grid with
// numbered sections (Muller-Brockmann), type as the image (Scher), one idea
// per screen and one primary action (Ive), less but better: no glass, glows
// or gradients (Rams), a single signal colour that only ever means money or
// "act now" (Linear), details that appear on intent (Freiberg), the price as
// one precise object (Stripe), a first-person voice (van Schneider), and one
// playful moment, the rotating stamp (Walsh).

const serif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-ed-serif",
  display: "swap",
});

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
    // Image: ./opengraph-image.tsx (1200 x 630 card) overrides the site default.
  },
  twitter: {
    card: "summary_large_image",
    title: "AI coaching with Abiola Onikoyi",
    description: "16 products shipped with AI in six months. One hour, USD 100, hands-on.",
  },
};

const LIFE_AREAS: [string, string][] = [
  ["Leading a team", "Board packs, weekly updates, hiring, and the reports nobody has time to write."],
  ["Business", "Find the idea, build the site, take payments, answer customers."],
  ["Career", "CVs, cover letters, interview practice, the move you keep postponing."],
  ["Money", "Budgets, paperwork, taxes, invoices, and where it all goes."],
  ["Time", "An assistant that reads, drafts, plans and reminds, so evenings come back."],
  ["Health and family", "Routines, meal and training plans, school runs and family admin."],
  ["Learning", "Exams, languages, new skills: a tutor that adapts to you."],
];

const STEPS: [string, string][] = [
  ["Before", "You send your goal in two lines. I arrive with a plan for the hour."],
  ["0 to 10", "We agree the one outcome that would make the hour worth it."],
  ["10 to 50", "Hands on keyboard. We build it together, on your screen, with your data."],
  ["50 to 60", "You leave with it working, plus the prompts and next steps to go on alone."],
];

const INCLUDED = [
  "60 minutes, live on Google Meet",
  "Your screen, your goal, your data",
  "A working result before we hang up",
  "Your prompts and next steps in writing",
  "Recording on request",
  "Money back if the hour was not worth it",
];

function fmtUsd(n: number) {
  return `USD ${n.toLocaleString("en-US")}`;
}

/** Section opener: number and label in the left column, title on the right. */
function Head({ n, label, children }: { n: string; label: string; children: React.ReactNode }) {
  return (
    <Reveal y={24} className="grid gap-4 border-t ed-rule pt-6 md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] md:gap-10">
      <p className="ed-label">
        <span className="ed-signal">{n}</span>&nbsp;&nbsp;{label}
      </p>
      <h2 className="ed-serif max-w-3xl text-4xl leading-[1.02] sm:text-6xl">{children}</h2>
    </Reveal>
  );
}

/** One payment option. The primary rail (card) gets the filled button. */
function PayRow({ p }: { p: PayRail }) {
  return (
    <div className="grid gap-3 border-b ed-rule py-6 last:border-b-0 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-8">
      <div>
        <div className="flex flex-wrap items-baseline gap-x-4">
          <h3 className="ed-serif text-3xl">{p.name}</h3>
          <span className="font-mono text-[11px] ed-dim">{p.currencies}</span>
          {p.primary && <span className="font-mono text-[11px] ed-signal">Recommended</span>}
        </div>
        <p className="mt-1 text-sm ed-mute">
          {p.bestFor}. {p.note}
        </p>
      </div>
      <div className="sm:text-right">
        {p.href ? (
          <a
            href={p.href}
            target="_blank"
            rel="noopener noreferrer"
            data-track={`pay_click:${p.id}`}
            className={p.primary ? "ed-btn" : "text-sm font-semibold"}
          >
            {p.primary ? (
              <>
                Pay {`USD ${COACHING.price.amount}`} by card <span className="ed-arrow">↗</span>
              </>
            ) : (
              <span className="ed-link">Pay now ↗</span>
            )}
          </a>
        ) : (
          p.payTo && <CopyText text={p.payTo} />
        )}
      </div>
    </div>
  );
}

/** The one playful object: a stamp that turns slowly. */
function Stamp() {
  const text = "ONE HOUR \u00b7 USD 100 \u00b7 HANDS ON \u00b7 ";
  return (
    <svg viewBox="0 0 120 120" className="h-28 w-28 sm:h-32 sm:w-32" aria-hidden>
      <defs>
        <path id="ed-stamp-circle" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
      </defs>
      <circle cx="60" cy="60" r="58" fill="var(--ed-signal)" />
      <g className="ed-stamp-spin" style={{ transformOrigin: "60px 60px" }}>
        <text fill="#0d0d0c" fontSize="10.4" fontFamily="var(--font-geist-mono), monospace" letterSpacing="1.6">
          <textPath href="#ed-stamp-circle">{text + text}</textPath>
        </text>
      </g>
      <text x="60" y="68" textAnchor="middle" fill="#0d0d0c" fontSize="26" fontFamily="var(--font-ed-serif), serif" fontStyle="italic">
        hi.
      </text>
    </svg>
  );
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
          acceptedPaymentMethod: ["PayPal", "Credit card (Stripe)", "Paystack", "Wise bank transfer", "Interac e-Transfer", "Cryptocurrency (USDT, ERC20)"],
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
  const progress = MILLION.revenueToDateUsd != null
    ? Math.max(0.6, (MILLION.revenueToDateUsd / MILLION.goalUsd) * 100)
    : (reached / MILLION.milestones.length) * 100;
  const usable = COACHING.payments.filter((p) => p.href || p.payTo);
  const rails = [...usable.filter((p) => p.primary), ...usable.filter((p) => !p.primary && !p.secondary)];
  const otherRails = usable.filter((p) => p.secondary);

  return (
    <div className={`ed ${serif.variable} flex min-h-screen flex-col`}>
      <JsonLd data={ld} />
      <CoachTracker />
      <Nav />
      <main className="flex-1 overflow-x-hidden">
        {/* -------------------------------------------------------- Hero */}
        <section className="mx-auto max-w-6xl px-6 pb-24 pt-28 sm:pt-32">
          <Reveal y={16} stagger={0.05} className="grid grid-cols-2 gap-y-2 border-b ed-rule pb-4 sm:grid-cols-4">
            <p className="ed-label">Abiola Onikoyi</p>
            <p className="ed-label">AI coach, by appointment</p>
            <p className="ed-label hidden sm:block">Riyadh · UTC+3</p>
            <p className="ed-label hidden text-right sm:block">Since June 2026</p>
          </Reveal>

          <Reveal y={36}>
            <h1 className="ed-serif mt-12 text-[3.4rem] leading-[0.95] sm:mt-16 sm:text-[6.5rem] lg:text-[8.25rem]">
              I build companies with AI, <em className="ed-mute">after work.</em>
            </h1>
          </Reveal>

          <div className="mt-14 grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] md:gap-10">
            <Reveal y={24} className="order-2 md:order-1">
              <div className="relative max-w-[15rem]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/photo.jpg"
                  alt="Abiola Onikoyi"
                  width={480}
                  height={720}
                  className="aspect-[4/5] w-full object-cover grayscale"
                />
                <div className="absolute -bottom-10 -right-12 sm:-right-14">
                  <Stamp />
                </div>
              </div>
              <p className="mt-14 max-w-[15rem] text-xs leading-relaxed ed-mute">
                Petroleum engineer at Saudi Aramco by day. Seventeen years in energy, five US patent filings (2 issued, 3 pending).
              </p>
            </Reveal>

            <Reveal y={24} className="order-1 md:order-2">
              <p className="max-w-2xl text-xl leading-relaxed sm:text-2xl">
                In six months of evenings I shipped {BUILD_TOTALS.products} products with Claude.{" "}
                {BUILD_TOTALS.earning} of them take money from real customers. I am not a software engineer; I learned
                to talk to AI. <span className="ed-mute">Give me one hour and I will teach you to do the same, for
                whatever you are chasing.</span>
              </p>
              <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
                <a href="#book" className="ed-btn" data-track="book_click:hero">
                  Book an hour · {fmtUsd(COACHING.price.amount)} <span className="ed-arrow">→</span>
                </a>
                <a href="#work" className="text-sm"><span className="ed-link">See the work first</span></a>
              </div>
              <div className="mt-12 border-t ed-rule pt-5">
                <TypeLine />
              </div>
            </Reveal>
          </div>

          <Reveal className="mt-24 grid grid-cols-2 border-t ed-rule sm:grid-cols-4" stagger={0.06}>
            {[
              { v: String(BUILD_TOTALS.products), l: "products shipped" },
              { v: String(BUILD_TOTALS.earning), l: "earning money", signal: true },
              { v: BUILD_TOTALS.commits, l: "commits" },
              { v: String(BUILD_TOTALS.months), l: "months, evenings only" },
            ].map((s, i) => (
              <div key={s.l} className={`border-b ed-rule py-6 sm:border-b-0 ${i % 2 === 1 ? "pl-6" : ""} ${i > 0 ? "sm:border-l sm:pl-6" : ""}`}>
                <p className={`ed-serif text-6xl leading-none sm:text-7xl ${s.signal ? "ed-signal" : ""}`}>{s.v}</p>
                <p className="ed-label mt-3">{s.l}</p>
              </div>
            ))}
          </Reveal>
        </section>

        {/* -------------------------------------------------------- Work */}
        <section id="work" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-24">
          <Head n="01" label="The work">
            Everything I have built with AI. <em className="ed-mute">Open any of it.</em>
          </Head>
          <div className="mt-14 md:ml-[25%] md:pl-10">
            <p className="max-w-xl text-sm leading-relaxed ed-mute">
              Live sites, apps, agents and automations, built in the evenings since June 2026. Orange means it is taking
              money from customers today. Point at a row for the details. Updated {BUILD_TOTALS.asOf}.
            </p>
          </div>
          <div className="mt-10">
            <BuildIndex builds={BUILDS} />
          </div>
        </section>

        {/* ----------------------------------------------------- Million */}
        <section id="million" className="mx-auto max-w-6xl px-6 py-24">
          <Head n="02" label="The road">
            Building to a million, <em className="ed-mute">in public.</em>
          </Head>

          <Reveal className="mt-16 md:ml-[25%] md:pl-10">
            <p className="ed-label">The goal</p>
            <p className="ed-serif mt-2 text-[3.2rem] leading-none sm:text-[7rem]">
              {MILLION.revenueToDateUsd != null ? fmtUsd(MILLION.revenueToDateUsd) : "$1,000,000"}
            </p>
            <div className="relative mt-8 h-px w-full bg-[var(--ed-rule)]">
              <div className="absolute inset-y-[-1px] left-0 ed-bg-signal" style={{ width: `${progress}%` }} />
              <div className="absolute -top-[5px] h-[11px] w-[11px] rounded-full ed-bg-signal" style={{ left: `calc(${progress}% - 5px)` }} />
            </div>
            <p className="mt-4 font-mono text-xs ed-mute">
              {MILLION.revenueToDateUsd != null
                ? `of ${fmtUsd(MILLION.goalUsd)} · updated ${MILLION.updated}`
                : `${reached} of ${MILLION.milestones.length} milestones · updated ${MILLION.updated}`}
            </p>

            <ol className="mt-12 border-t ed-rule">
              {MILLION.milestones.map((m) => (
                <li key={m.label} className="grid grid-cols-[5.5rem_1fr_auto] items-baseline gap-4 border-b ed-rule py-4">
                  <span className="font-mono text-xs ed-mute">{m.when}</span>
                  <span className={m.reached ? "" : "ed-mute"}>{m.label}</span>
                  <span className={`font-mono text-xs ${m.reached ? "ed-signal" : "ed-dim"}`}>{m.reached ? "done" : "ahead"}</span>
                </li>
              ))}
            </ol>
          </Reveal>
        </section>

        {/* ----------------------------------------------------- Journey */}
        <section id="journey" className="mx-auto max-w-6xl px-6 py-24">
          <Head n="03" label="The story">
            From the first prompt <em className="ed-mute">to a portfolio.</em>
          </Head>
          <Reveal className="mt-14 border-t ed-rule md:ml-[25%] md:pl-10" stagger={0.05}>
            {JOURNEY.map((j) => (
              <div key={j.when} className="grid gap-2 border-b ed-rule py-7 sm:grid-cols-[9rem_1fr] sm:gap-8">
                <p className="font-mono text-xs ed-mute">{j.when}</p>
                <div>
                  <h3 className="ed-serif text-3xl leading-tight">{j.title}</h3>
                  <p className="mt-2 max-w-xl leading-relaxed ed-mute">{j.body}</p>
                </div>
              </div>
            ))}
          </Reveal>
        </section>

        {/* ----------------------------------------------------- Session */}
        <section id="session" className="mx-auto max-w-6xl px-6 py-24">
          <Head n="04" label="The hour">
            One hour. Your goal. <em className="ed-mute">You leave with it working.</em>
          </Head>
          <Reveal className="mt-16 grid border-t ed-rule sm:grid-cols-2 lg:grid-cols-4" stagger={0.06}>
            {STEPS.map(([t, d], i) => (
              <div key={t} className={`border-b ed-rule py-7 lg:border-b-0 ${i > 0 ? "lg:border-l lg:pl-6" : ""} ${i % 2 === 1 ? "sm:border-l sm:pl-6 lg:pl-6" : "lg:pr-6"}`}>
                <p className="font-mono text-xs ed-signal">{t}</p>
                <p className="mt-4 leading-relaxed">{d}</p>
              </div>
            ))}
          </Reveal>

          <Reveal className="mt-20 md:ml-[25%] md:pl-10">
            <p className="ed-label">What people bring</p>
            <dl className="mt-4 grid border-t ed-rule sm:grid-cols-2 sm:gap-x-10">
              {LIFE_AREAS.map(([t, d]) => (
                <div key={t} className="border-b ed-rule py-5">
                  <dt className="ed-serif text-2xl">{t}</dt>
                  <dd className="mt-1 text-sm leading-relaxed ed-mute">{d}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </section>

        {/* -------------------------------------------------------- Book */}
        <section id="book" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-24">
          <Head n="05" label="Book">
            Pick an evening.
          </Head>

          <Reveal className="mt-16 grid gap-10 border-t ed-rule pt-10 md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
            <div>
              <p className="ed-label">The session</p>
              <p className="ed-serif mt-3 text-7xl leading-none">
                ${COACHING.price.amount}
                <span className="ml-2 font-sans text-base ed-mute">/ hour</span>
              </p>
              <ul className="mt-6 space-y-2.5 text-sm">
                {INCLUDED.map((x) => (
                  <li key={x} className="flex gap-3">
                    <span className="ed-signal">+</span>
                    <span className="ed-mute">{x}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-xs leading-relaxed ed-dim">
                If the hour was not worth USD 100 to you, say so within 7 days and I refund it in full. Free
                rescheduling up to 24 hours ahead.
              </p>
            </div>

            <div>
              <SlotPicker />
              <ol className="mt-10 grid border-t ed-rule sm:grid-cols-3">
                {[
                  ["1", "Pick a time", "Choose an evening above, in your own time zone."],
                  ["2", "Pay and send proof", "Pay any way below, then upload the receipt."],
                  ["3", "Get your booking link", "Once I confirm the payment, you book the slot on Calendly or Google Calendar."],
                ].map(([n, t, d], i) => (
                  <li key={n} className={`border-b ed-rule py-5 ${i > 0 ? "sm:border-l sm:pl-6" : ""} ${i < 2 ? "sm:pr-6" : ""}`}>
                    <p className="font-mono text-xs ed-signal">{n}</p>
                    <p className="mt-2">{t}</p>
                    <p className="mt-1 text-sm leading-relaxed ed-mute">{d}</p>
                  </li>
                ))}
              </ol>
            </div>
          </Reveal>
        </section>

        {/* --------------------------------------------------------- Pay */}
        <section id="pay" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-24">
          <Head n="06" label="Pay">
            Pay from anywhere, <em className="ed-mute">then send the proof.</em>
          </Head>
          <Reveal className="mt-16 border-t ed-rule md:ml-[25%] md:pl-10" stagger={0.04}>
            {rails.map((p) => (
              <PayRow key={p.id} p={p} />
            ))}
            {otherRails.length > 0 && (
              <details className="group border-b ed-rule py-6">
                <summary className="flex cursor-pointer list-none items-baseline justify-between gap-6 text-sm ed-mute">
                  Other ways to pay: {otherRails.map((p) => p.name).join(", ")}
                  <span className="font-mono text-sm transition-transform group-open:rotate-45">+</span>
                </summary>
                <div className="mt-2">
                  {otherRails.map((p) => (
                    <PayRow key={p.id} p={p} />
                  ))}
                </div>
              </details>
            )}
          </Reveal>

          <div id="proof" className="scroll-mt-24" />
          <Reveal className="mt-20 md:ml-[25%] md:pl-10">
            <p className="ed-label">Paid? Send the proof</p>
            <h3 className="ed-serif mt-3 text-4xl leading-tight sm:text-5xl">
              Upload your receipt, <em className="ed-mute">get your booking link.</em>
            </h3>
            <p className="mt-4 max-w-xl text-sm leading-relaxed ed-mute">
              Slots open only after payment is confirmed. I check every proof myself and e-mail you a private link to
              book on Calendly or Google Calendar.
            </p>
            <div className="mt-10">
              <ProofForm />
            </div>
          </Reveal>
        </section>

        {/* ------------------------------------------------------- Leads */}
        <section id="list" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-24">
          <Head n="07" label="Not today?">
            Get the playbook, <em className="ed-mute">and first pick of January.</em>
          </Head>
          <Reveal className="mt-16 md:ml-[25%] md:pl-10">
            <p className="max-w-xl text-sm leading-relaxed ed-mute">
              Evenings fill up fast. Leave your e-mail and I will send the prompts and setups I use every week to run{" "}
              {BUILD_TOTALS.products} products after work, and you hear about new session slots before anyone else.
            </p>
            <div className="mt-10">
              <LeadForm />
            </div>
          </Reveal>
        </section>

        {/* --------------------------------------------------------- FAQ */}
        <section id="faq" className="mx-auto max-w-6xl px-6 py-24">
          <Head n="08" label="Questions">
            Asked often.
          </Head>
          <div className="mt-14 border-t ed-rule md:ml-[25%] md:pl-10">
            {COACHING_FAQ.map((f) => (
              <details key={f.q} className="group border-b ed-rule py-6">
                <summary className="flex cursor-pointer list-none items-baseline justify-between gap-6 text-lg">
                  {f.q}
                  <span className="font-mono text-sm ed-mute transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 max-w-2xl leading-relaxed ed-mute">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------------- Close */}
        <section className="mx-auto max-w-6xl px-6 pb-32 pt-16">
          <Reveal className="border-t ed-rule pt-16">
            <h2 className="ed-serif text-[3.2rem] leading-[0.95] sm:text-[6.5rem]">
              Bring a goal. <em className="ed-mute">Leave with it working.</em>
            </h2>
            <a href="#book" className="ed-btn mt-12" data-track="book_click:close">
              Book an hour · {fmtUsd(COACHING.price.amount)} <span className="ed-arrow">→</span>
            </a>
          </Reveal>
        </section>
      </main>
      <Footer />
    </div>
  );
}
