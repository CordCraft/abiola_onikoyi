"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { verifyMentee } from "@/lib/mentorship/dal";
import { PROGRAM_WEEKS } from "@/lib/mentorship/constants";
import {
  canCloseDay,
  canWorkDay,
  unlockedWeekForMentee,
} from "@/lib/mentorship/plan";
import { cohortClockFor } from "@/lib/mentorship/cohorts";
import { ensureWeekGenerated } from "@/lib/mentorship/program-gen";
import { after } from "next/server";
import { cleanUrl, isCategory, isVisibility } from "@/lib/mentorship/achievements";
import { ensureMentorshipTables } from "@/lib/mentorship/setup";
import { notifyAchievementSubmitted } from "@/lib/mentorship/notify";

export type PortalFormResult = { error?: string; ok?: boolean } | undefined;

function clampMonth(value: FormDataEntryValue | null): number | null {
  const n = Number(value);
  return n === 1 || n === 2 || n === 3 ? n : null;
}

export async function addGoal(
  _prev: PortalFormResult,
  formData: FormData,
): Promise<PortalFormResult> {
  const mentee = await verifyMentee();

  const title = String(formData.get("title") ?? "").trim();
  const detail = String(formData.get("detail") ?? "").trim() || null;
  const targetMonth = clampMonth(formData.get("targetMonth"));

  if (!title) return { error: "Give the goal a title." };

  await prisma.mentorshipGoal.create({
    data: { menteeId: mentee.id, title, detail, targetMonth },
  });

  revalidatePath("/mentorship/portal/goals");
  revalidatePath("/mentorship/portal");
  return { ok: true };
}

export async function setGoalStatus(formData: FormData): Promise<void> {
  const mentee = await verifyMentee();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !["active", "completed"].includes(status)) return;

  // updateMany scoped to the mentee so nobody can touch another mentee's goal.
  await prisma.mentorshipGoal.updateMany({
    where: { id, menteeId: mentee.id },
    data: {
      status,
      completedAt: status === "completed" ? new Date() : null,
    },
  });

  revalidatePath("/mentorship/portal/goals");
  revalidatePath("/mentorship/portal");
}

export async function addTask(
  _prev: PortalFormResult,
  formData: FormData,
): Promise<PortalFormResult> {
  const mentee = await verifyMentee();

  const title = String(formData.get("title") ?? "").trim();
  const goalId = String(formData.get("goalId") ?? "").trim() || null;
  if (!title) return { error: "Give the task a title." };

  if (goalId) {
    const goal = await prisma.mentorshipGoal.findFirst({
      where: { id: goalId, menteeId: mentee.id },
      select: { id: true },
    });
    if (!goal) return { error: "That goal was not found." };
  }

  await prisma.mentorshipTask.create({
    data: { menteeId: mentee.id, goalId, title, createdBy: "mentee" },
  });

  revalidatePath("/mentorship/portal/goals");
  revalidatePath("/mentorship/portal");
  return { ok: true };
}

export async function toggleTask(formData: FormData): Promise<void> {
  const mentee = await verifyMentee();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const task = await prisma.mentorshipTask.findFirst({
    where: { id, menteeId: mentee.id },
  });
  if (!task) return;

  const done = task.status !== "done";
  await prisma.mentorshipTask.update({
    where: { id: task.id },
    data: { status: done ? "done" : "todo", completedAt: done ? new Date() : null },
  });

  revalidatePath("/mentorship/portal/goals");
  revalidatePath("/mentorship/portal");
}

export async function submitCheckin(
  _prev: PortalFormResult,
  formData: FormData,
): Promise<PortalFormResult> {
  const mentee = await verifyMentee();

  const wins = String(formData.get("wins") ?? "").trim();
  const blockers = String(formData.get("blockers") ?? "").trim() || null;
  const nextFocus = String(formData.get("nextFocus") ?? "").trim() || null;
  const confidenceRaw = Number(formData.get("confidence"));
  const confidence =
    confidenceRaw >= 1 && confidenceRaw <= 5 ? confidenceRaw : null;

  if (!wins) {
    return { error: "Share at least one win or piece of progress, however small." };
  }

  // Mentees may catch up on any week the calendar has already reached (a
  // missed week blocks every later week of the daily programme), but never
  // check in ahead of the calendar.
  const clock = await cohortClockFor(mentee.cohort);
  const lastWeek = Math.min(clock.week, PROGRAM_WEEKS);
  const week = Number(formData.get("week"));
  if (lastWeek < 1) {
    return { error: "Check-ins open when the programme kicks off." };
  }
  if (!Number.isInteger(week) || week < 1 || week > lastWeek) {
    return { error: "That week is not open for check-ins yet." };
  }

  const existing = await prisma.mentorshipCheckin.findFirst({
    where: { menteeId: mentee.id, week },
    select: { id: true },
  });
  if (existing) {
    return { error: `You have already checked in for week ${week}. See it below.` };
  }

  await prisma.mentorshipCheckin.create({
    data: { menteeId: mentee.id, week, wins, blockers, nextFocus, confidence },
  });

  // For auto-generated programmes, have the newly unlocked week's tasks
  // ready (informed by this very check-in) by the time they open the page.
  // Hand-seeded plans already have every week; ensureWeekGenerated no-ops.
  if (week < PROGRAM_WEEKS) {
    const menteeId = mentee.id;
    after(() => ensureWeekGenerated(menteeId, week + 1).catch(() => {}));
  }

  revalidatePath("/mentorship/portal/checkins");
  revalidatePath("/mentorship/portal/program");
  revalidatePath("/mentorship/portal");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Daily programme actions
// ---------------------------------------------------------------------------

async function unlockedWeekFor(menteeId: string): Promise<number> {
  return unlockedWeekForMentee(menteeId);
}

function revalidateProgram() {
  revalidatePath("/mentorship/portal/program");
  revalidatePath("/mentorship/portal");
}

export async function togglePlanTask(
  _prev: PortalFormResult,
  formData: FormData,
): Promise<PortalFormResult> {
  const mentee = await verifyMentee();
  const id = String(formData.get("id") ?? "");
  const evidence = String(formData.get("evidence") ?? "").trim();
  if (!id) return { error: "Missing task." };

  const task = await prisma.mentorshipPlanTask.findFirst({
    where: { id, menteeId: mentee.id },
    include: { day: true },
  });
  if (!task) return { error: "That task was not found." };

  const unlocked = await unlockedWeekFor(mentee.id);
  if (!canWorkDay(task.day, unlocked)) {
    return { error: "This week is still locked. Submit last week's check-in first." };
  }

  if (task.status === "done") {
    await prisma.mentorshipPlanTask.update({
      where: { id: task.id },
      data: { status: "todo", completedAt: null },
    });
    revalidateProgram();
    return { ok: true };
  }

  if (task.evidenceHint && !evidence && !task.evidence) {
    return { error: "This task asks for evidence before it counts. Add it below." };
  }
  if (evidence.length > 8000) {
    return { error: "Keep evidence under 8000 characters (a link plus a summary is perfect)." };
  }

  await prisma.mentorshipPlanTask.update({
    where: { id: task.id },
    data: {
      status: "done",
      completedAt: new Date(),
      ...(evidence ? { evidence } : {}),
    },
  });
  revalidateProgram();
  return { ok: true };
}

export async function closePlanDay(
  _prev: PortalFormResult,
  formData: FormData,
): Promise<PortalFormResult> {
  const mentee = await verifyMentee();
  const id = String(formData.get("id") ?? "");
  const reflection = String(formData.get("reflection") ?? "").trim();
  const confidenceRaw = Number(formData.get("confidence"));
  const confidence =
    confidenceRaw >= 1 && confidenceRaw <= 5 ? confidenceRaw : null;

  if (!id) return { error: "Missing day." };
  if (!reflection) {
    return { error: "One honest line about the day. That is the whole ask." };
  }

  const day = await prisma.mentorshipPlanDay.findFirst({
    where: { id, menteeId: mentee.id },
    include: { tasks: { select: { status: true } } },
  });
  if (!day) return { error: "That day was not found." };
  if (day.completedAt) return { error: "This day is already closed out. Well done." };

  const unlocked = await unlockedWeekFor(mentee.id);
  if (!canCloseDay(day, unlocked)) {
    return { error: "You can close out a day once its date arrives." };
  }
  if (!day.tasks.some((t) => t.status === "done")) {
    return { error: "Complete at least one task before closing out the day." };
  }

  await prisma.mentorshipPlanDay.update({
    where: { id: day.id },
    data: { completedAt: new Date(), reflection, confidence },
  });
  revalidateProgram();
  return { ok: true };
}

// Generates the plan days for one week of the mentee's own programme, called
// automatically by the programme page when a needed week has no days yet
// (new signups get their weeks AI-generated on demand). Only weeks the
// mentee is allowed to see (unlocked + one preview) can be generated.
export async function prepareProgramWeek(
  week: number,
): Promise<{ ok: boolean }> {
  const mentee = await verifyMentee();
  const w = Math.floor(week);
  if (w < 1 || w > PROGRAM_WEEKS) return { ok: false };

  const unlocked = await unlockedWeekFor(mentee.id);
  const visible = Math.min(Math.max(unlocked, 1) + 1, PROGRAM_WEEKS);
  if (w > visible) return { ok: false };

  const result = await ensureWeekGenerated(mentee.id, w);
  if (result !== "failed") revalidateProgram();
  return { ok: result !== "failed" };
}

export async function requestAiTool(
  _prev: PortalFormResult,
  formData: FormData,
): Promise<PortalFormResult> {
  const mentee = await verifyMentee();
  const tool = String(formData.get("tool") ?? "");
  const note = String(formData.get("note") ?? "").trim() || null;
  if (!["anthropic", "openai", "fal"].includes(tool)) {
    return { error: "Unknown tool." };
  }

  const existing = await prisma.mentorshipAiTool.findUnique({
    where: { menteeId_tool: { menteeId: mentee.id, tool } },
  });
  if (existing?.status === "granted") {
    return { error: "You already have access to this tool." };
  }

  await prisma.mentorshipAiTool.upsert({
    where: { menteeId_tool: { menteeId: mentee.id, tool } },
    create: { menteeId: mentee.id, tool, status: "requested", note },
    update: { status: "requested", ...(note ? { note } : {}) },
  });

  revalidatePath("/mentorship/portal/toolkit");
  return { ok: true };
}

export async function sendMessage(
  _prev: PortalFormResult,
  formData: FormData,
): Promise<PortalFormResult> {
  const mentee = await verifyMentee();

  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Write a message first." };
  if (body.length > 5000) return { error: "Keep messages under 5000 characters." };

  await prisma.mentorshipMessage.create({
    data: { menteeId: mentee.id, sender: "mentee", body },
  });

  revalidatePath("/mentorship/portal/messages");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Achievements: the mentee logs a win with evidence and chooses how (and
// whether) it may be shown publicly and used to calibrate future mentees'
// plans. Everything lands as "submitted"; only the mentor can verify.
// ---------------------------------------------------------------------------

export async function submitAchievement(
  _prev: PortalFormResult,
  formData: FormData,
): Promise<PortalFormResult> {
  const mentee = await verifyMentee();

  const title = String(formData.get("title") ?? "").trim().slice(0, 160);
  const category = String(formData.get("category") ?? "other");
  const visibility = String(formData.get("visibility") ?? "private");
  const rawUrl = String(formData.get("evidenceUrl") ?? "");
  const evidenceUrl = cleanUrl(rawUrl);
  if (!title) return { error: "Say what you achieved in one line." };
  if (rawUrl.trim() && !evidenceUrl) return { error: "The evidence link must start with http:// or https://." };

  const clock = await cohortClockFor(mentee.cohort);
  const week = clock.week >= 1 && clock.week <= PROGRAM_WEEKS ? clock.week : null;

  await ensureMentorshipTables();
  const row = await prisma.mentorshipAchievement.create({
    data: {
      menteeId: mentee.id,
      personName: mentee.name,
      cohort: mentee.cohort,
      category: isCategory(category) ? category : "other",
      title,
      detail: String(formData.get("detail") ?? "").trim().slice(0, 1500) || null,
      metric: String(formData.get("metric") ?? "").trim().slice(0, 160) || null,
      evidenceUrl,
      track: mentee.track ?? mentee.interests?.split(",")[0]?.trim() ?? null,
      week,
      achievedAt: new Date(),
      visibility: isVisibility(visibility) ? visibility : "private",
      useForBenchmark: formData.get("useForBenchmark") === "on",
      source: "mentee",
    },
  });

  after(async () => {
    await notifyAchievementSubmitted(mentee.name, row.title).catch(() => {});
  });

  revalidatePath("/mentorship/portal/achievements");
  revalidatePath("/dashboard/mentorship/achievements");
  return { ok: true };
}

// The mentee can change consent on their own achievements at any time,
// including ones the mentor recorded for them. Withdrawal is immediate.
export async function setMyAchievementConsent(formData: FormData): Promise<void> {
  const mentee = await verifyMentee();
  const id = String(formData.get("id") ?? "");
  const visibility = String(formData.get("visibility") ?? "");
  if (!id || !isVisibility(visibility)) return;
  await prisma.mentorshipAchievement.updateMany({
    where: { id, menteeId: mentee.id },
    data: { visibility, useForBenchmark: formData.get("useForBenchmark") === "on" },
  });
  revalidatePath("/mentorship/portal/achievements");
  revalidatePath("/mentorship/outcomes");
  revalidatePath("/mentorship");
}
