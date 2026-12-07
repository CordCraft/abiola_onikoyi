// ---------------------------------------------------------------------------
// The build log behind /ai-coach: everything shipped with AI since June 2026,
// plus the road to USD 1 million. Edit this file to add a product, change a
// status or update a number. Every number carries an "as of" date so the page
// never overstates. This repo is PUBLIC: no client data, private figures,
// staff, pupil or mentee details here.
// House style: no em dashes anywhere in site copy.
// ---------------------------------------------------------------------------

export type BuildStatus = "earning" | "live" | "building";

export type Build = {
  name: string;
  tagline: string;
  what: string;
  url?: string;
  linkLabel?: string;
  status: BuildStatus;
  category: "Platform" | "App" | "Automation" | "Website" | "Agent";
  started: string; // YYYY-MM
  commits?: number;
  proof: string[];
  stack: string[];
  hue: number; // card accent, 0 to 360
};

export const BUILDS: Build[] = [
  {
    name: "HopperTax",
    tagline: "Tax filing for Nigerians at home and abroad",
    what: "An interview-style tax platform with separate portals for individuals, businesses, tax agents and accountants, live card and bank payments, and an admin engine room.",
    url: "https://hoppertax.com",
    status: "earning",
    category: "Platform",
    started: "2026-07",
    commits: 233,
    proof: ["Live payments since Oct 2026", "326 accounts (Oct 2026)", "58 tax agents onboarded"],
    stack: ["Next.js", "Supabase", "Paystack", "Claude"],
    hue: 160,
  },
  {
    name: "Onterra Tutor",
    tagline: "Exam prep for IELTS, TOEFL, PTE and Duolingo",
    what: "Practice tests in all four sections with instant scoring and feedback on speaking and writing. Web, Android on Google Play, and iPhone in TestFlight.",
    url: "https://onterratutor.com",
    status: "earning",
    category: "App",
    started: "2026-07",
    commits: 292,
    proof: ["Paying students since Aug 2026", "379 accounts (Sep 2026)", "On Google Play"],
    stack: ["FastAPI", "Claude", "Paystack", "Stripe"],
    hue: 200,
  },
  {
    name: "Short-let operations AI",
    tagline: "The automation behind 20 holiday rentals in Bahrain",
    what: "Watches every guest message and nudges staff on WhatsApp before a reply is late, tracks cleaning videos, and has Claude inspect them, so a small team runs 20 properties to a 5-star standard.",
    status: "earning",
    category: "Automation",
    started: "2026-10",
    commits: 146,
    proof: ["20 properties in Manama", "One unit: 121 reviews at 4.88", "Live since 15 Oct 2026"],
    stack: ["Node", "WhatsApp", "Hostfully API", "Claude vision"],
    hue: 35,
  },
  {
    name: "Jarvis",
    tagline: "My private AI chief of staff",
    what: "Reads my email and WhatsApp, triages what matters, plans my day, talks back by voice, coaches my health from Apple Health data and runs jobs on my computers. It lives in an iPhone app and on my phone's home screen.",
    status: "live",
    category: "Agent",
    started: "2026-06",
    proof: ["Daily use since Nov 2026", "Voice, push and iPhone app", "Runs on Claude Opus"],
    stack: ["Next.js", "Railway", "Expo", "Claude"],
    hue: 270,
  },
  {
    name: "Xceler8 e-mentor",
    tagline: "A WhatsApp mentor for five startups",
    what: "Posts the daily check-ins to a national accelerator group, reads every reply, and drafts my answers for one-tap approval, with a dashboard showing each startup's goals and scorecard.",
    status: "live",
    category: "Agent",
    started: "2026-12",
    proof: ["Live 6 Dec 2026", "5 startups mentored", "Three check-ins a day"],
    stack: ["Node", "WhatsApp", "Postgres", "Claude"],
    hue: 320,
  },
  {
    name: "Engineering mentorship platform",
    tagline: "A personal daily programme for every mentee",
    what: "A three-month mentorship for chemical engineering students where each mentee gets goals, a daily plan and weekly check-ins written from their own story, plus a verified outcomes wall.",
    url: "/mentorship",
    linkLabel: "abiolaonikoyi.com/mentorship",
    status: "live",
    category: "Platform",
    started: "2026-07",
    proof: ["Cohort 2 running", "AI-written daily plans", "Verified outcomes page"],
    stack: ["Next.js", "Prisma", "Claude"],
    hue: 175,
  },
  {
    name: "Phaybee-Ville Schools",
    tagline: "A school run from one dashboard",
    what: "School management for a primary and secondary school in Nigeria: admissions, register, fees and bills, staff and report cards, from creche to SS3.",
    url: "https://www.phaybeevilleschools.com",
    status: "live",
    category: "Platform",
    started: "2026-11",
    commits: 78,
    proof: ["In daily use by a real school", "Creche to SS3", "Built in under two weeks"],
    stack: ["React", "Supabase"],
    hue: 120,
  },
  {
    name: "Nikstalis Data Centre",
    tagline: "A data centre company, a paid academy and a blog that writes itself",
    what: "The website, 12-week academy and self-updating blog for a Kigali data centre venture, plus the compute offer built ahead of the first rack.",
    url: "https://nikstalis.com",
    status: "live",
    category: "Website",
    started: "2026-07",
    commits: 104,
    proof: ["Academy with checkout", "Auto-written blog", "Cloudflare and Netlify"],
    stack: ["React", "Supabase", "Stripe"],
    hue: 220,
  },
  {
    name: "Attune",
    tagline: "A learning companion for autistic children",
    what: "The parent talks to a guide that learns the child, and the child plays activities shaped around them.",
    url: "https://attune.onterratutor.com",
    status: "live",
    category: "App",
    started: "2026-09",
    proof: ["Live web app"],
    stack: ["Claude", "Railway"],
    hue: 290,
  },
  {
    name: "Escrofuel",
    tagline: "Escrow for fuel trucks and product in Nigeria",
    what: "A marketplace where buyers' money sits in escrow until the petroleum product is delivered. Web and mobile, built in a weekend.",
    url: "https://onterra.ng/escrofuel",
    status: "live",
    category: "App",
    started: "2026-09",
    proof: ["Built in two days", "Web live, iOS in TestFlight"],
    stack: ["Flutter", "Supabase", "Paystack"],
    hue: 15,
  },
  {
    name: "Onterra Nigeria",
    tagline: "Oil and gas consultancy site with a news desk",
    what: "Corporate site for a marginal-field consultancy with a self-updating industry news blog and careers page.",
    url: "https://onterra.ng",
    status: "live",
    category: "Website",
    started: "2026-07",
    proof: ["Self-updating news"],
    stack: ["Three.js", "GSAP", "Netlify"],
    hue: 190,
  },
  {
    name: "UNILAG Chem and Pet Eng Alumni",
    tagline: "An alumni association, online",
    what: "Website and membership portal for the University of Lagos chemical and petroleum engineering alumni.",
    url: "https://unilagchempetengalumni.org",
    status: "live",
    category: "Website",
    started: "2026-08",
    proof: ["Member portal"],
    stack: ["React", "Supabase"],
    hue: 140,
  },
  {
    name: "D&A Concrete",
    tagline: "A Canadian concrete contractor's lead machine",
    what: "Marketing site with a quote form that lands every lead in the owner's inbox.",
    url: "https://daconcrete.ca",
    status: "live",
    category: "Website",
    started: "2026-10",
    proof: ["Leads by email"],
    stack: ["React", "Netlify Forms", "Resend"],
    hue: 45,
  },
  {
    name: "Wigsmith",
    tagline: "A hair label's online store and wig atelier",
    what: "Storefront for hand-finished hair extensions shipped worldwide from Saudi Arabia, with a custom wig builder, revamp and care services, and a care guide.",
    url: "https://wigsmith.com",
    status: "live",
    category: "Website",
    started: "2026-10",
    proof: ["Ships worldwide", "Custom wig builder"],
    stack: ["React", "Vite", "Supabase"],
    hue: 340,
  },
  {
    name: "Nikstalis Nigeria",
    tagline: "Upstream oil and gas company site",
    what: "Company website for a Nigerian upstream licence holder.",
    url: "https://nikstalis.ng",
    status: "live",
    category: "Website",
    started: "2026-10",
    proof: ["Live"],
    stack: ["React", "Netlify"],
    hue: 25,
  },
  {
    name: "MamaPut",
    tagline: "Home-cooked Nigerian food, delivered in Canada",
    what: "A marketplace where home cooks sell to the diaspora, with payouts to cooks through Stripe Connect.",
    url: "https://mamaput.ca",
    status: "building",
    category: "App",
    started: "2026-09",
    commits: 26,
    proof: ["iOS, Android and web from one codebase"],
    stack: ["Expo", "Supabase", "Stripe Connect"],
    hue: 5,
  },
  {
    name: "DHG Car Wash",
    tagline: "On-demand car wash for Saudi Arabia's Eastern Province",
    what: "Customer app, washer app and operations console for a car-wash service, rebuilt in two days.",
    url: "https://dhg-sa.netlify.app",
    status: "building",
    category: "App",
    started: "2026-09",
    commits: 20,
    proof: ["Three apps, one weekend"],
    stack: ["Flutter", "Netlify"],
    hue: 205,
  },
];

export const BUILD_TOTALS = {
  asOf: "December 2026",
  products: BUILDS.length,
  earning: BUILDS.filter((b) => b.status === "earning").length,
  live: BUILDS.filter((b) => b.status !== "building").length,
  commits: "1,000+",
  months: 6,
};

// ---------------------------------------------------------------------------
// The road to USD 1 million. `reached` milestones are facts with dates; the
// rest are the targets ahead. `revenueToDateUsd` drives the big meter: leave
// it null until there is a verified figure to show, and the meter shows the
// milestones alone.
// ---------------------------------------------------------------------------

export const MILLION = {
  goalUsd: 1_000_000,
  revenueToDateUsd: null as number | null,
  updated: "December 2026",
  milestones: [
    { label: "First line of code written with Claude", when: "Jun 2026", reached: true },
    { label: "First paying customer online", when: "Aug 2026", reached: true },
    { label: "Live payments on a second product", when: "Oct 2026", reached: true },
    { label: "A real business run by my AI automations", when: "Oct 2026", reached: true },
    { label: "Coaching opens: 1 hour, USD 100", when: "Dec 2026", reached: true },
    { label: "USD 1,000 a month online", when: "Next", reached: false },
    { label: "USD 10,000 a month", when: "Ahead", reached: false },
    { label: "USD 100,000 a year", when: "Ahead", reached: false },
    { label: "USD 1,000,000", when: "The goal", reached: false },
  ],
};

export const JOURNEY: { when: string; title: string; body: string }[] = [
  {
    when: "2007 to 2026",
    title: "Banker, then engineer",
    body: "Banking in Nigeria, then 17+ years in petroleum engineering at Shell and Saudi Aramco, and five US patent filings (2 issued, 3 pending), one of them in machine learning.",
  },
  {
    when: "June 2026",
    title: "The first prompt",
    body: "I rebuilt this website with Claude Code. That first build taught me the bottleneck was never code. It was knowing what to ask for, and how.",
  },
  {
    when: "July 2026",
    title: "Three companies in one month",
    body: "A tax platform, an exam-prep app and a data centre company site, all started within ten days of each other, all after work.",
  },
  {
    when: "August 2026",
    title: "The first dollar",
    body: "A student paid for exam prep. Small money, huge signal: something I built with AI was worth paying for.",
  },
  {
    when: "September 2026",
    title: "Speed runs",
    body: "An escrow marketplace in two days, a car-wash app suite in a weekend, a food marketplace for Canada. Building stopped being the hard part.",
  },
  {
    when: "October 2026",
    title: "AI that runs a business",
    body: "Live payments on HopperTax, and an operations agent that keeps 20 rental properties responsive and spotless around the clock.",
  },
  {
    when: "November 2026",
    title: "A chief of staff that never sleeps",
    body: "Jarvis went live: my email, WhatsApp, calendar, health and computers, handled by AI and checked by me.",
  },
  {
    when: "December 2026",
    title: "Teaching it",
    body: "Mentoring five startups through a WhatsApp agent, and opening one-hour sessions so you can do what I did, faster.",
  },
];
