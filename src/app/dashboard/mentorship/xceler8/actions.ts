"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { verifySession } from "@/lib/dal";
import { ensureXceler8Tables } from "@/lib/xceler8/setup";
import { startupById } from "@/lib/xceler8/startups";
import { ROLES } from "@/lib/xceler8/data";

// Every action verifies the admin session. Posting never talks to WhatsApp from here: it adds a
// row to Xceler8Outbox, which Nik Clean's Railway service sends within about 30 seconds.

const PAGE = "/dashboard/mentorship/xceler8";
const back = (notice: string, anchor = ""): never => redirect(`${PAGE}?notice=${encodeURIComponent(notice)}${anchor}`);
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const noDashes = (s: string) => s.replace(/\s*[—–]\s*/g, ", ");
const digitsOf = (jid: string) => jid.split("@")[0].split(":")[0];

export async function postDraft(formData: FormData) {
  await verifySession();
  await ensureXceler8Tables();
  const id = Number(str(formData, "id"));
  const draft = await prisma.xceler8Draft.findUnique({ where: { id } });
  if (!draft) back("That draft no longer exists.");
  const d = draft!;
  const text = noDashes(str(formData, "text"));
  if (!text) back("The message is empty.", "#drafts");
  if (d.status === "blocked" && text === d.text.trim()) {
    back("This draft failed the evidence check. Edit it before posting.", "#drafts");
  }
  // Only one click wins: the status must still be pending or blocked.
  const claimed = await prisma.xceler8Draft.updateMany({
    where: { id, status: { in: ["pending", "blocked"] } },
    data: { status: "queued", finalText: text },
  });
  if (claimed.count !== 1) back(`That draft is already ${d.status}.`, "#drafts");
  const mentions = text.includes(`@${digitsOf(d.jid)}`) ? [d.jid] : [];
  await prisma.xceler8Outbox.create({
    data: { text, mentions: JSON.stringify(mentions), quotedMsgId: d.quoteMsgId, draftId: id },
  });
  revalidatePath(PAGE);
  back("Queued. It posts to the group within about 30 seconds.", "#drafts");
}

export async function discardDraft(formData: FormData) {
  await verifySession();
  await ensureXceler8Tables();
  const id = Number(str(formData, "id"));
  await prisma.xceler8Draft.updateMany({ where: { id, status: { in: ["pending", "blocked"] } }, data: { status: "discarded" } });
  revalidatePath(PAGE);
  back("Draft discarded.", "#drafts");
}

export async function savePerson(formData: FormData) {
  await verifySession();
  await ensureXceler8Tables();
  const jid = str(formData, "jid");
  const role = str(formData, "role");
  if (!(ROLES as readonly string[]).includes(role)) back("Unknown role.");
  const startupId = str(formData, "startupId");
  const name = str(formData, "name");
  await prisma.xceler8Person.update({
    where: { jid },
    data: { role, startupId: startupById(startupId) ? startupId : null, name: name || null },
  });
  revalidatePath(PAGE);
  back("Saved.", "#people");
}

export async function addGoal(formData: FormData) {
  await verifySession();
  await ensureXceler8Tables();
  const startupId = str(formData, "startupId");
  const text = noDashes(str(formData, "text"));
  const due = str(formData, "due");
  const source = noDashes(str(formData, "source"));
  if (!startupById(startupId)) back("Pick a startup.", "#goals");
  if (!text || !source) back("A goal needs its text and where it was agreed.", "#goals");
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) back("Due date must be a date.", "#goals");
  await prisma.xceler8Goal.create({ data: { startupId, text: text.slice(0, 500), due: due || null, source: source.slice(0, 200) } });
  revalidatePath(PAGE);
  back("Goal added. Reviews hold the team to it from now on.", "#goals");
}

export async function toggleGoal(formData: FormData) {
  await verifySession();
  await ensureXceler8Tables();
  const id = Number(str(formData, "id"));
  const goal = await prisma.xceler8Goal.findUnique({ where: { id } });
  if (goal) await prisma.xceler8Goal.update({ where: { id }, data: { active: !goal.active } });
  revalidatePath(PAGE);
  back(goal?.active ? "Goal closed." : "Goal reopened.", "#goals");
}
