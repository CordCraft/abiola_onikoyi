// ---------------------------------------------------------------------------
// AI coaching offer: price, hours and payment options. Booking is gated:
// pay, upload proof, Abiola approves, then the client gets a private booking
// page. A payment rail with an empty link and no payTo is shown as "details
// on request" so nothing on the page is ever a dead link.
// House style: no em dashes anywhere in site copy.
// ---------------------------------------------------------------------------

export const COACH_EMAIL = "abiolaonikoyi@gmail.com";

export type PayRail = {
  id: string;
  name: string;
  bestFor: string;
  currencies: string;
  /** Pay-now link. Empty string = details are sent with the booking confirmation. */
  href: string;
  /** Shown with a copy button when there is no link, e.g. an Interac e-mail. */
  payTo?: string;
  note: string;
  /** Button text for the primary rail. */
  cta?: string;
  /** The recommended rail, shown first and emphasised. */
  primary?: boolean;
  /** Shown under "Other ways to pay" instead of the main list. */
  secondary?: boolean;
};

export const COACHING = {
  price: { amount: 100, currency: "USD", unit: "hour" },
  sessionMinutes: 60,
  format: "Live, hands-on video call (Google Meet), screens shared, recorded on request",

  availability: {
    timezone: "Asia/Riyadh",
    utcOffset: "+03:00",
    /** JS weekday numbers: 0 Sunday ... 6 Saturday. Thursday and Friday are off. */
    days: [0, 1, 2, 3, 6],
    startHours: [19, 20, 21],
    endHour: 22,
  },

  // Booking pages (Calendly, Google Calendar) are never public: they live in
  // the COACHING_CALENDLY_URL / COACHING_GOOGLE_URL env vars and are shown
  // only on a client's private booking page after their payment proof is
  // approved (src/lib/coaching). This repo is public, so never paste them here.

  payments: [
    {
      // Wise is the main rail (no Stripe). The pay/me link takes bank transfers
      // and Wise balances. Once Wise Business card payments are approved, put
      // the card payment link here and set cta to "Pay USD 100 by card".
      id: "wise",
      name: "Wise",
      bestFor: "Bank transfer or Wise balance from almost any country",
      currencies: "USD, CAD, GBP, EUR",
      href: "https://wise.com/pay/me/abiolao50",
      note: "Low fees, your own currency. Enter USD 100 (or the same amount in your currency) and put your name in the reference.",
      cta: "Pay USD 100 with Wise",
      primary: true,
    },
    {
      id: "paypal",
      name: "PayPal",
      bestFor: "Card or PayPal balance, anywhere PayPal works",
      currencies: "USD",
      href: "https://paypal.me/onikoyiabiola/100USD",
      note: "Opens PayPal with USD 100 filled in.",
    },
    {
      id: "paystack",
      name: "Paystack",
      bestFor: "Clients in Nigeria: card, bank transfer or USSD",
      currencies: "NGN 140,000",
      href: "https://paystack.shop/pay/ai-coaching-abiola",
      note: "Pay NGN 140,000 by card, bank transfer or USSD.",
    },
    {
      id: "interac",
      name: "Interac e-Transfer",
      bestFor: "Clients in Canada",
      currencies: "CAD",
      href: "",
      payTo: "abiolaonikoyi@gmail.com",
      secondary: true,
      note: "Send the CAD equivalent of USD 100. Autodeposit, no security question needed.",
    },
    {
      id: "crypto",
      name: "Crypto",
      bestFor: "USDT on the Ethereum network (ERC20) only",
      currencies: "USDT · ERC20",
      href: "",
      payTo: "0xa30e1e39fd3dbf8e60dde13c0bbddfa212f1b86d",
      secondary: true,
      note: "Send 100 USDT on Ethereum (ERC20). Other coins or networks will be lost. Your wallet adds a network fee.",
    },
  ] as PayRail[],
};

/** Qualifying question: how big is the team the client works in. */
export const COMPANY_SIZES = ["Just me", "2 to 10 people", "11 to 50 people", "51 to 200 people", "More than 200 people"] as const;

/** The chosen slot travels from the slot picker to the proof form. */
export const SLOT_STORAGE_KEY = "coach-slot";

export const COACHING_FAQ: { q: string; a: string }[] = [
  {
    q: "What happens in a one-hour AI coaching session?",
    a: "We meet on a video call and work on your real goal, live. You share your screen, I share mine, and we set up Claude or another AI assistant to do something useful for you before the hour ends: a workflow, a prompt library, an automation, a first version of a website or app, a plan you can act on tomorrow.",
  },
  {
    q: "Do I need to be technical?",
    a: "No. Most of what I have built started as a plain-English conversation with an AI. If you can describe what you want, we can get an AI to help you do it. Developers and founders are welcome too; we simply go deeper.",
  },
  {
    q: "What can I use AI for?",
    a: "Almost any goal: starting or growing a business, building a website, writing and marketing, job applications and career moves, studying and exams, managing money and paperwork, running a property or rental, health and fitness routines, and getting your week organised.",
  },
  {
    q: "How much does it cost?",
    a: "USD 100 for a one-hour session. The easiest way is Wise, from your bank in your own currency. You can also pay by PayPal (card or balance), Paystack in naira, Interac e-Transfer in Canada, or crypto (USDT on Ethereum, ERC20).",
  },
  {
    q: "How do I book a session?",
    a: "Pick a time that suits you, pay through any of the options on the page (Wise is easiest), then upload your receipt with your name, e-mail and three quick answers about you and your goal. Abiola checks the payment, usually within a few hours, and e-mails you a private link to book your slot on Calendly or Google Calendar. Slots can only be booked after payment is confirmed.",
  },
  {
    q: "When are you available?",
    a: "Sunday, Monday, Tuesday, Wednesday and Saturday evenings, from 7pm to 10pm Riyadh time (UTC+3). The booking section of the page converts these hours into your own time zone.",
  },
  {
    q: "Who is the coach?",
    a: "Abiola Onikoyi, a petroleum engineer with 17+ years at Shell and Saudi Aramco and an inventor on five US patent filings (2 issued, 3 pending), who builds and runs his own products with AI in the evenings: live websites, a tax platform, a tutoring app, an AI assistant and the automations behind a short-let rental business.",
  },
  {
    q: "What if the hour is not useful to me?",
    a: "Then you get your money back. If you feel the session was not worth USD 100, tell me within 7 days and I refund the full amount, no questions and no forms.",
  },
  {
    q: "What if I need to reschedule?",
    a: "Reschedule free of charge up to 24 hours before the session. If something comes up on my side, you choose a new slot or a full refund.",
  },
];
