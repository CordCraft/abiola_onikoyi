// ---------------------------------------------------------------------------
// Lead engine for the USD 100 / hour AI coaching (/ai-coach). Who to look
// for, where, and how Abiola sounds. Read by src/lib/coaching/prospector.ts.
// Nothing here is secret (this repo is public): prospects themselves live
// only in the database.
// House style: no em dashes anywhere, in copy or in drafted messages.
// ---------------------------------------------------------------------------

export const PROSPECTING = {
  /** Hunt rounds per daily run; each round is one web-search pass. */
  roundsPerDay: 3,
  /** Leads each round asks for (the qualifier drops weak ones). */
  perRound: 6,
  /** Minimum fit score (0 to 100) to keep a lead. */
  minScore: 60,
  /** Days after "They accepted" before follow-up 2 is due. */
  followUpGapDays: 4,
  /** Days with no reply after the last touch before a lead goes quiet. */
  quietAfterDays: 10,
  bookingUrl: "https://abiolaonikoyi.com/ai-coach",
};

/** Ideal client, in plain words. The qualifier scores against this. */
export const ICP = `Ideal client for a paid, hands-on, one-hour AI coaching session (USD 100):
- A decision-maker who spends their own budget: founder, owner, managing director, partner, practice owner, or a department head with a team.
- Runs or leads a business of roughly 2 to 200 people: agencies, consultancies, accounting and law practices, clinics, real estate and property management, short-let and hospitality operators, logistics, construction and engineering services, training and education businesses, e-commerce brands, recruitment firms.
- Shows a clear, recent signal: posted or wrote about wanting to use AI or ChatGPT, feeling buried in admin, reports or email, hiring an assistant or ops person, starting or scaling a business, or asking how others use AI.
- Based in, or selling to, Canada, the United States, the United Kingdom, Nigeria, Saudi Arabia, the UAE or Bahrain (where Abiola has networks), though anywhere English-speaking works.
- Not a fit: people who sell AI, automation or coaching themselves (competitors), students and job seekers, employees of very large corporations without their own budget, recruiters fishing for candidates, anyone whose only signal is a job title.`;

/** Scoring rubric shared with the model so scores mean the same every day. */
export const RUBRIC = `Score 0 to 100:
- 30: decision-maker who can spend USD 100 without asking anyone.
- 25: business size and type that can clearly afford it and has repetitive work AI can take over.
- 25: a specific, recent signal (last 90 days) that they want help with AI, admin overload or growth.
- 10: active on LinkedIn (posts, comments) so a connection request will be seen.
- 10: a warm angle for Abiola (Nigerian diaspora, oil and gas, engineering, Gulf, Canada, property or short-let, mentorship).`;

/**
 * One angle per round, rotated by day so each day searches somewhere new.
 * Each is a search brief, not a query: the model writes its own queries.
 */
export const HUNT_ANGLES = [
  "Small business owners on LinkedIn who recently posted that they want to start using ChatGPT, Claude or AI in their business but do not know where to begin.",
  "Founders and owners of marketing, design or digital agencies (2 to 50 staff) posting about client work overload, proposals or reporting taking too long.",
  "Accounting, bookkeeping and tax practice owners talking about AI, busy season, or automating client paperwork.",
  "Real estate brokers, property managers and short-let or Airbnb operators who post about admin, guest messages or listings and mention AI.",
  "Clinic, dental, physiotherapy and wellness practice owners writing about front-desk admin, notes or patient communication and curiosity about AI.",
  "Nigerian and African diaspora founders in Canada, the UK or the US running service businesses who post about growth, systems or AI.",
  "Owners of engineering, construction, oil and gas services or industrial supply companies in Nigeria, Saudi Arabia, the UAE or Canada who talk about digitising or using AI.",
  "Recruitment, HR consultancy and training business owners posting about using AI for job descriptions, screening, course content or proposals.",
  "Coaches, consultants and solo professionals with a team of assistants who post that they are drowning in content, email or admin (but who do not sell AI services).",
  "E-commerce and consumer brand founders (Shopify, Amazon, Instagram shops) who post about customer service, product descriptions or ads and wanting AI help.",
  "Logistics, freight and dispatch business owners discussing paperwork, quotes, emails and whether AI can help.",
  "Recently launched or scaling startups (seed or bootstrapped, under 30 people) whose founders write about doing everything themselves and asking how others use AI.",
];

/** Facts the outreach may use. Never invent beyond these. */
export const COACH_FACTS = `About Abiola (only use these facts):
- Petroleum engineer, 17+ years at Shell and Saudi Aramco; inventor on five US patent filings (2 issued, 3 pending).
- Since June 2026 he has built and shipped 16 products with Claude in the evenings, three of them earning: websites, a tax platform, a tutoring app, a personal AI assistant, and the automations behind his own short-let rental business.
- Runs a free mentorship programme for chemical engineering students.
- Offer: a one-hour, hands-on video session for USD 100. We work on the client's own real task and they leave with it working, plus the prompts and next steps. Money back within 7 days if the hour was not worth it.
- Booking page: https://abiolaonikoyi.com/ai-coach`;

/** How the drafts should sound (from Abiola's own sent mail). */
export const VOICE = `Write as Abiola, in his own voice:
- Clear, courteous, direct, never stiff, never salesy. Plain words, short sentences. No hype, no buzzwords, no "I hope this finds you well", no emoji.
- Never use em dashes or en dashes. Use commas, full stops or parentheses.
- British spelling (organise, programme, centre).
- Open with the specific thing they posted or do, in one line. Then the point.
- Sign off simply as "Abiola" on LinkedIn.
- Never claim to have read something you were not given, never invent results, clients or numbers.`;
