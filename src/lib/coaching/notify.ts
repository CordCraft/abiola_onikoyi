import "server-only";
import { prisma } from "@/lib/prisma";
import { sendPushToAll } from "@/lib/jarvis/push";
import { sendWhatsAppSelf } from "@/lib/jarvis/wa-inbox";
import { enqueueJob } from "@/lib/jarvis/v2/signals";
import { COACH_EMAIL } from "@/content/coaching";
import type { CoachingRequest } from "./store";

const BASE = "https://abiolaonikoyi.com";

/** Private booking pages. Kept out of the public repo: Netlify env vars only. */
export function bookingLinks(): { label: string; href: string; note: string }[] {
  return [
    {
      label: "Book on Calendly",
      href: process.env.COACHING_CALENDLY_URL ?? "",
      note: "Pick a slot; the Google Meet link is created for you.",
    },
    {
      label: "Book on Google Calendar",
      href: process.env.COACHING_GOOGLE_URL ?? "",
      note: "Same hours, if you prefer Google.",
    },
  ].filter((l) => l.href);
}

export function bookingPageUrl(token: string) {
  return `${BASE}/ai-coach/booking/${token}`;
}

/** Push + WhatsApp to the owner. Best effort; never throws. */
export async function notifyProofSubmitted(r: {
  id: string;
  name: string;
  email: string;
  channel: string;
  preferredSlot: string | null;
  role?: string | null;
  companySize?: string | null;
  goal?: string | null;
}) {
  const title = "AI coaching payment to check";
  const who = [r.role, r.companySize].filter(Boolean).join(", ");
  const body =
    `${r.name} (${r.email}) says they paid by ${r.channel}${r.preferredSlot ? ` for ${r.preferredSlot}` : ""}. Check the money arrived, then approve.` +
    (who ? `\n${who}` : "") +
    (r.goal ? `\nWants: ${r.goal.slice(0, 200)}` : "");
  const path = `/dashboard/coaching#${r.id}`;
  const results = await Promise.allSettled([
    sendPushToAll({ title, body, url: path, tag: `coaching-${r.id}`, kind: "other" }),
    sendWhatsAppSelf(`${title}\n${body}\n${BASE}${path}`),
  ]);
  for (const x of results) if (x.status === "rejected") console.error("coaching notify failed", x.reason);
}

export function approvalEmail(r: Pick<CoachingRequest, "name" | "token">) {
  const first = r.name.trim().split(/\s+/)[0] || "there";
  return {
    subject: "Your AI coaching session: payment confirmed, book your slot",
    body: [
      `Hi ${first},`,
      "",
      "Thank you, your payment for a one-hour AI coaching session is confirmed.",
      "",
      "Book your slot here (this link is just for you):",
      bookingPageUrl(r.token),
      "",
      "Sessions run Sunday to Wednesday and Saturday, 7pm to 10pm Riyadh time (UTC+3). The booking page shows them in your own time zone, and the Google Meet link arrives with the calendar invite.",
      "",
      "Come with one real goal you want AI to help with. See you soon.",
      "",
      "Abiola Onikoyi",
      `${BASE}/ai-coach`,
    ].join("\n"),
  };
}

export function declineEmail(r: Pick<CoachingRequest, "name" | "token" | "decisionNote">) {
  const first = r.name.trim().split(/\s+/)[0] || "there";
  return {
    subject: "Your AI coaching payment: I could not confirm it yet",
    body: [
      `Hi ${first},`,
      "",
      "Thanks for sending proof of payment for an AI coaching session. I could not match it to a payment on my side yet.",
      r.decisionNote ? `\n${r.decisionNote}\n` : "",
      `You can see the status here: ${bookingPageUrl(r.token)}`,
      `If you think this is a mistake, reply to this e-mail with the transaction reference and I will check again.`,
      "",
      "Abiola Onikoyi",
    ].join("\n"),
  };
}

/**
 * Sends an e-mail from the owner's Gmail through the Jarvis listener (the
 * same send_message job Jarvis uses for approved replies). Returns false when
 * the Gmail box is not connected, so the caller can offer a mailto instead.
 */
export async function sendFromGmail(to: string, subject: string, body: string): Promise<boolean> {
  try {
    const conn = await prisma.jarvisConnection.findFirst({
      where: { provider: "google", account: { equals: COACH_EMAIL, mode: "insensitive" }, status: "active" },
      select: { id: true },
    });
    if (!conn) return false;
    await enqueueJob("send_message", { channel: "gmail", connectionId: conn.id, to, subject, text: body, mode: "send" });
    return true;
  } catch (e) {
    console.error("coaching email failed", e);
    return false;
  }
}

export function mailto(to: string, subject: string, body: string) {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
