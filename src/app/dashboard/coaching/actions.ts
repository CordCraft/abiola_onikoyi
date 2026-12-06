"use server";

import { revalidatePath } from "next/cache";
import { verifySession } from "@/lib/dal";
import { decide, deleteRequest, getById, markEmailed } from "@/lib/coaching/store";
import { approvalEmail, declineEmail, sendFromGmail } from "@/lib/coaching/notify";

// Approving a proof unlocks the client's booking page and e-mails them the
// link from the owner's Gmail (via the Jarvis listener). If Gmail is not
// connected the page shows a ready-made mailto instead.

function refresh(token?: string) {
  revalidatePath("/dashboard/coaching");
  if (token) revalidatePath(`/ai-coach/booking/${token}`);
}

export async function approveRequest(formData: FormData) {
  await verifySession();
  const id = String(formData.get("id") ?? "");
  const r = await getById(id);
  if (!r) return;
  await decide(id, "approved", null);
  const mail = approvalEmail(r);
  if (await sendFromGmail(r.email, mail.subject, mail.body)) await markEmailed(id);
  refresh(r.token);
}

export async function declineRequest(formData: FormData) {
  await verifySession();
  const id = String(formData.get("id") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 600) || null;
  const r = await getById(id);
  if (!r) return;
  await decide(id, "declined", note);
  if (formData.get("email") === "on") {
    const mail = declineEmail({ ...r, decisionNote: note });
    if (await sendFromGmail(r.email, mail.subject, mail.body)) await markEmailed(id);
  }
  refresh(r.token);
}

export async function resendApproval(formData: FormData) {
  await verifySession();
  const r = await getById(String(formData.get("id") ?? ""));
  if (!r || r.status !== "approved") return;
  const mail = approvalEmail(r);
  if (await sendFromGmail(r.email, mail.subject, mail.body)) await markEmailed(r.id);
  refresh(r.token);
}

export async function removeRequest(formData: FormData) {
  await verifySession();
  const r = await getById(String(formData.get("id") ?? ""));
  if (!r) return;
  await deleteRequest(r.id);
  refresh(r.token);
}
