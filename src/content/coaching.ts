// ---------------------------------------------------------------------------
// AI coaching offer: price, hours, booking and payment options.
// Edit this one file to change anything on /ai-coach. A booking or payment
// option with an empty link is still shown, but as "sent with your booking
// confirmation" instead of a pay-now button, so nothing on the page is ever a
// dead link. Paste the link in and it becomes a one-click button.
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
};

export type BookingOption = { label: string; href: string; note: string };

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

  booking: {
    /** The main "Book" button. Calendly or a Google Calendar booking page. */
    primary: "https://calendly.com/abiolaonikoyi/ai-coaching-session-1-hour",
    options: [
      {
        label: "Google Calendar",
        href: "",
        note: "Pick a slot on my Google booking page; the Meet link is created for you.",
      },
      {
        label: "Calendly",
        href: "https://calendly.com/abiolaonikoyi/ai-coaching-session-1-hour",
        note: "Prefer Calendly? Same hours, same price.",
      },
    ] as BookingOption[],
  },

  payments: [
    {
      id: "paypal",
      name: "PayPal",
      bestFor: "Anywhere PayPal works",
      currencies: "USD +20",
      href: "https://paypal.me/onikoyiabiola/100USD",
      note: "Opens PayPal with USD 100 filled in.",
    },
    {
      id: "stripe",
      name: "Card (Stripe)",
      bestFor: "Visa, Mastercard, Amex, Apple Pay, Google Pay",
      currencies: "USD, CAD",
      href: "",
      note: "Secure card checkout, billed from Canada.",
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
      id: "wise",
      name: "Wise",
      bestFor: "Low-fee bank transfer from almost any country",
      currencies: "USD, CAD, GBP, EUR",
      href: "https://wise.com/pay/me/abiolao50",
      note: "Pay from your bank or card in your own currency; enter USD 100.",
    },
    {
      id: "interac",
      name: "Interac e-Transfer",
      bestFor: "Clients in Canada",
      currencies: "CAD",
      href: "",
      payTo: "abiolaonikoyi@gmail.com",
      note: "Send the CAD equivalent of USD 100. Autodeposit, no security question needed.",
    },
    {
      id: "crypto",
      name: "Crypto",
      bestFor: "USDT on the Ethereum network (ERC20) only",
      currencies: "USDT · ERC20",
      href: "",
      payTo: "0xa30e1e39fd3dbf8e60dde13c0bbddfa212f1b86d",
      note: "Send 100 USDT on Ethereum (ERC20). Other coins or networks will be lost. Your wallet adds a network fee.",
    },
  ] as PayRail[],
};

/** Mail fallback used until a booking link exists, or as a backup. */
export function bookingMailto(slotText: string | null) {
  const subject = "AI coaching session request";
  const body = [
    "Hi Abiola,",
    "",
    "I'd like to book a one-hour AI coaching session (USD 100).",
    slotText ? `Preferred slot: ${slotText}` : "Preferred slot: (tell me what works)",
    "",
    "What I want to achieve with AI:",
    "",
    "How I'd like to pay (PayPal, card, Paystack, Wise, Interac or crypto):",
    "",
  ].join("\n");
  return `mailto:${COACH_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** riyadhDate (YYYY-MM-DD) opens the Calendly page on that day. */
export function bookingHref(slotText: string | null, riyadhDate?: string) {
  const primary = COACHING.booking.primary;
  if (!primary) return bookingMailto(slotText);
  if (!riyadhDate) return primary;
  return `${primary}?month=${riyadhDate.slice(0, 7)}&date=${riyadhDate}`;
}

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
    a: "USD 100 for a one-hour session. You can pay by PayPal, card (Stripe), Paystack in naira, Wise bank transfer, Interac e-Transfer in Canada, or crypto (USDT on Ethereum, ERC20).",
  },
  {
    q: "When are you available?",
    a: "Sunday, Monday, Tuesday, Wednesday and Saturday evenings, from 7pm to 10pm Riyadh time (UTC+3). The booking section of the page converts these hours into your own time zone.",
  },
  {
    q: "Who is the coach?",
    a: "Abiola Onikoyi, a petroleum engineer with 17+ years at Shell and Saudi Aramco and an inventor on five US patents, who builds and runs his own products with AI in the evenings: live websites, a tax platform, a tutoring app, an AI assistant and the automations behind a short-let rental business.",
  },
  {
    q: "What if I need to reschedule?",
    a: "Reschedule free of charge up to 24 hours before the session. If something comes up on my side, you choose a new slot or a full refund.",
  },
];
