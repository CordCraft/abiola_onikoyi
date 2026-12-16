"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { verifySession } from "@/lib/dal";
import { PROSPECTING } from "@/content/prospecting";
import {
  addProspect,
  cleanLinkedIn,
  deleteProspect,
  newProspectId,
  PROSPECT_STATUSES,
  setNotes,
  setStatus,
  type ProspectStatus,
} from "@/lib/coaching/prospects";
import { draft, runStep } from "@/lib/coaching/prospector";

// Abiola moves each lead along by hand as he sends messages on LinkedIn.
// "Hunt now" and "Add a lead" run the engine on demand.

const DAY = 86_400_000;

function id(fd: FormData) {
  return String(fd.get("id") ?? "");
}

function refresh() {
  revalidatePath("/dashboard/coaching/prospects");
}

/** One button per step. The step decides the status and when the next touch is due. */
export async function advance(fd: FormData) {
  await verifySession();
  const pid = id(fd);
  const to = String(fd.get("to") ?? "");
  switch (to) {
    case "sent": // connection request sent
      await setStatus(pid, "sent", { touch: true, nextActionAt: null });
      break;
    case "connected": // they accepted: follow-up 1 is due now
      await setStatus(pid, "connected", { nextActionAt: new Date() });
      break;
    case "followed1": // follow-up 1 sent: follow-up 2 due after the gap
      await setStatus(pid, "followed", { touch: true, nextActionAt: new Date(Date.now() + PROSPECTING.followUpGapDays * DAY) });
      break;
    case "followed2": // follow-up 2 sent: nothing more is due; goes quiet if no reply
      await setStatus(pid, "followed", { touch: true, nextActionAt: null });
      break;
    default:
      if ((PROSPECT_STATUSES as readonly string[]).includes(to) && to !== "drafting") {
        await setStatus(pid, to as ProspectStatus, { nextActionAt: null });
      }
  }
  refresh();
}

export async function saveNotes(fd: FormData) {
  await verifySession();
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 2000);
  await setNotes(id(fd), notes || null);
  refresh();
}

export async function removeProspect(fd: FormData) {
  await verifySession();
  await deleteProspect(id(fd));
  refresh();
}

/** Starts a one-off hunt with Abiola's own brief (or today's next angle). */
export async function huntNow(fd: FormData) {
  await verifySession();
  const brief = String(fd.get("brief") ?? "").trim().slice(0, 400);
  // A single round: the hunt, its drafts, then the report.
  after(() => runStep({ step: "hunt", round: PROSPECTING.roundsPerDay - 1, ...(brief ? { brief } : {}) }));
  refresh();
}

/** Someone Abiola found himself (Sales Navigator, an event, a referral): add and draft. */
export async function addManual(fd: FormData) {
  await verifySession();
  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  if (!name) return;
  const txt = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
  await addProspect({
    id: newProspectId(),
    name,
    headline: txt("headline", 200),
    company: txt("company", 120),
    location: null,
    linkedinUrl: cleanLinkedIn(fd.get("linkedinUrl")),
    sourceUrl: null,
    signal: txt("signal", 400),
    angle: "Added by Abiola",
    score: 75,
    reason: "Added by hand",
    notes: null,
  });
  after(() => draft().then(() => undefined).catch((e) => console.error("manual lead draft failed", e)));
  refresh();
}
