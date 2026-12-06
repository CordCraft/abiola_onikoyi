import "server-only";
import type { MentorshipMentee } from "@prisma/client";
import { sendPushToAll } from "@/lib/jarvis/push";
import { sendWhatsAppSelf } from "@/lib/jarvis/wa-inbox";

// Tells the mentor (site owner) about mentorship events on every channel
// Jarvis already has: phone push (native app + web push) and the WhatsApp
// "Message yourself" chat via the listener. Each channel is best effort and
// independent; nothing here ever throws into the caller.

const BASE = "https://abiolaonikoyi.com";

async function both(title: string, body: string, path: string, tag: string) {
  const results = await Promise.allSettled([
    sendPushToAll({ title, body, url: path, tag, kind: "other" }),
    sendWhatsAppSelf(`${title}\n${body}\n${BASE}${path}`),
  ]);
  for (const r of results) {
    if (r.status === "rejected") console.error("mentorship notify failed", r.reason);
  }
}

export async function notifyNewSignup(
  mentee: Pick<MentorshipMentee, "id" | "name" | "email" | "level" | "interests" | "dreamRoles" | "cohort">,
  claimed: boolean,
  needsApproval = false,
): Promise<void> {
  const bits = [
    mentee.level,
    mentee.interests ? `into ${mentee.interests.split(",").slice(0, 2).map((s) => s.trim()).filter(Boolean).join(", ")}` : null,
    mentee.dreamRoles ? `aiming for ${mentee.dreamRoles.slice(0, 80)}` : null,
  ].filter(Boolean);
  const body = `${mentee.name} (${mentee.email}) ${claimed ? "finished registering" : "signed up"} for ${mentee.cohort}${
    bits.length ? `: ${bits.join(", ")}` : ""
  }.`;
  await both(
    needsApproval ? "Mentorship application to review" : "New mentorship sign-up",
    needsApproval ? `${body} Approve or decline on the dashboard.` : body,
    needsApproval ? "/dashboard/mentorship#applications" : `/dashboard/mentorship/${mentee.id}`,
    `mentee-signup-${mentee.id}`,
  );
}

export async function notifyAchievementSubmitted(menteeName: string, title: string): Promise<void> {
  await both(
    "Mentee achievement to verify",
    `${menteeName}: ${title.slice(0, 160)}`,
    "/dashboard/mentorship/achievements",
    `achievement-${Date.now()}`,
  );
}
