import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Instrument_Serif } from "next/font/google";
import { Nav } from "@/components/site/Nav";
import { Footer } from "@/components/site/Footer";
import { getByToken } from "@/lib/coaching/store";
import { bookingLinks } from "@/lib/coaching/notify";
import { COACH_EMAIL } from "@/content/coaching";

// A client's private page after sending payment proof. The booking links
// (Calendly / Google Calendar) only render once the owner has approved the
// proof. The token in the URL is the only key, so the page is never indexed.

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your AI coaching booking",
  robots: { index: false, follow: false },
};

const serif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-ed-serif",
  display: "swap",
});

export default async function BookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await getByToken(token).catch(() => null);
  if (!r) notFound();

  const first = r.name.trim().split(/\s+/)[0];
  const links = r.status === "approved" ? bookingLinks() : [];

  return (
    <div className={`ed ${serif.variable} flex min-h-screen flex-col`}>
      <Nav />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 pb-32 pt-32">
        <p className="ed-label">AI coaching · private booking page</p>

        {r.status === "pending" && (
          <>
            <h1 className="ed-serif mt-6 text-5xl leading-[1.02] sm:text-7xl">
              Thanks, {first}. <em className="ed-mute">I am checking your payment.</em>
            </h1>
            <p className="mt-8 max-w-xl leading-relaxed ed-mute">
              Your proof of payment by {r.channel} is with me. As soon as I confirm it, usually within a few hours, I
              will e-mail <span className="text-[var(--ed-ink)]">{r.email}</span> and this page will show your booking
              links. Keep this page: it is yours alone.
            </p>
            {r.preferredSlot && (
              <p className="mt-6 text-sm ed-mute">
                You asked for <span className="text-[var(--ed-ink)]">{r.preferredSlot}</span>. Slots are not held until
                you book, so book quickly once you hear from me.
              </p>
            )}
          </>
        )}

        {r.status === "approved" && (
          <>
            <h1 className="ed-serif mt-6 text-5xl leading-[1.02] sm:text-7xl">
              Payment confirmed. <em className="ed-mute">Pick your slot, {first}.</em>
            </h1>
            <p className="mt-8 max-w-xl leading-relaxed ed-mute">
              Book one hour, Sunday to Wednesday or Saturday, 7pm to 10pm Riyadh time. The calendar shows the times in
              your own zone, and the Google Meet link comes with the invite. Please book with {r.email}.
            </p>
            <div className="mt-12 border-t ed-rule">
              {links.map((l) => (
                <a
                  key={l.label}
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-baseline justify-between gap-6 border-b ed-rule py-7"
                >
                  <span>
                    <span className="ed-serif block text-3xl sm:text-4xl">
                      <span className="ed-link">{l.label}</span>
                    </span>
                    <span className="mt-1 block text-sm ed-mute">{l.note}</span>
                  </span>
                  <span className="ed-arrow text-2xl">→</span>
                </a>
              ))}
              {links.length === 0 && (
                <p className="border-b ed-rule py-7 ed-mute">
                  The booking calendar is being updated. Reply to my e-mail or write to{" "}
                  <a href={`mailto:${COACH_EMAIL}`} className="text-[var(--ed-ink)]">
                    <span className="ed-link">{COACH_EMAIL}</span>
                  </a>{" "}
                  with two times that suit you.
                </p>
              )}
            </div>
          </>
        )}

        {r.status === "declined" && (
          <>
            <h1 className="ed-serif mt-6 text-5xl leading-[1.02] sm:text-7xl">
              I could not confirm <em className="ed-mute">this payment yet.</em>
            </h1>
            {r.decisionNote && <p className="mt-8 max-w-xl leading-relaxed">{r.decisionNote}</p>}
            <p className="mt-6 max-w-xl leading-relaxed ed-mute">
              If you think this is a mistake, write to{" "}
              <a href={`mailto:${COACH_EMAIL}`} className="text-[var(--ed-ink)]">
                <span className="ed-link">{COACH_EMAIL}</span>
              </a>{" "}
              with the transaction reference, or{" "}
              <a href="/ai-coach#proof" className="text-[var(--ed-ink)]">
                <span className="ed-link">send a new proof</span>
              </a>
              .
            </p>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
