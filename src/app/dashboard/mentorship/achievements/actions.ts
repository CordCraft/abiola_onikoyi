"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { verifySession } from "@/lib/dal";
import { ensureMentorshipTables } from "@/lib/mentorship/setup";
import { cleanUrl, isCategory, isVisibility } from "@/lib/mentorship/achievements";

function revalidateAll() {
  revalidatePath("/dashboard/mentorship/achievements");
  revalidatePath("/mentorship/portal/achievements");
  revalidatePath("/mentorship/outcomes");
  revalidatePath("/mentorship");
}

// verify | reject | feature | unfeature | delete
export async function reviewAchievement(formData: FormData): Promise<void> {
  await verifySession();
  const id = String(formData.get("id") ?? "");
  const op = String(formData.get("op") ?? "");
  if (!id) return;
  if (op === "delete") {
    await prisma.mentorshipAchievement.delete({ where: { id } }).catch(() => {});
  } else if (op === "verify") {
    await prisma.mentorshipAchievement.update({
      where: { id },
      data: { status: "verified", verifiedAt: new Date() },
    });
  } else if (op === "reject") {
    await prisma.mentorshipAchievement.update({
      where: { id },
      data: { status: "rejected", verifiedAt: null, featured: false },
    });
  } else if (op === "feature" || op === "unfeature") {
    await prisma.mentorshipAchievement.update({
      where: { id },
      data: { featured: op === "feature" },
    });
  }
  revalidateAll();
}

// The mentor records an outcome directly: for a current mentee (consent then
// stays with the mentee, so it starts private) or for an alumnus outside the
// portal (the mentor sets the visibility they agreed with that person).
export async function addAchievement(formData: FormData): Promise<void> {
  await verifySession();
  await ensureMentorshipTables();
  const title = String(formData.get("title") ?? "").trim().slice(0, 160);
  if (!title) return;
  const menteeId = String(formData.get("menteeId") ?? "") || null;
  const mentee = menteeId
    ? await prisma.mentorshipMentee.findUnique({
        where: { id: menteeId },
        select: { id: true, name: true, cohort: true, track: true, interests: true },
      })
    : null;
  // An alumnus needs a name: it keeps the public totals' denominator honest.
  if (!mentee && !String(formData.get("personName") ?? "").trim()) return;
  const category = String(formData.get("category") ?? "other");
  const visibility = String(formData.get("visibility") ?? "private");
  const week = Number(formData.get("week"));
  const achievedRaw = String(formData.get("achievedAt") ?? "");
  const achievedAt = achievedRaw ? new Date(`${achievedRaw}T12:00:00Z`) : new Date();

  await prisma.mentorshipAchievement.create({
    data: {
      menteeId: mentee?.id ?? null,
      personName: mentee?.name ?? (String(formData.get("personName") ?? "").trim() || null),
      cohort: mentee?.cohort ?? (String(formData.get("cohort") ?? "").trim() || null),
      category: isCategory(category) ? category : "other",
      title,
      detail: String(formData.get("detail") ?? "").trim().slice(0, 1500) || null,
      metric: String(formData.get("metric") ?? "").trim().slice(0, 160) || null,
      evidenceUrl: cleanUrl(String(formData.get("evidenceUrl") ?? "")),
      track:
        String(formData.get("track") ?? "").trim() ||
        mentee?.track ||
        mentee?.interests?.split(",")[0]?.trim() ||
        null,
      week: week >= 1 && week <= 13 ? week : null,
      achievedAt: Number.isNaN(achievedAt.getTime()) ? new Date() : achievedAt,
      visibility: mentee ? "private" : isVisibility(visibility) ? visibility : "private",
      useForBenchmark: mentee ? false : formData.get("useForBenchmark") === "on",
      status: "verified",
      verifiedAt: new Date(),
      source: "mentor",
    },
  });
  revalidateAll();
}

// Turns a completed plan task's evidence into a verified achievement. It
// starts private with no benchmark use: the mentee sees it in their portal and
// chooses whether to share it.
export async function promoteEvidence(formData: FormData): Promise<void> {
  await verifySession();
  await ensureMentorshipTables();
  const taskId = String(formData.get("taskId") ?? "");
  if (!taskId) return;
  const already = await prisma.mentorshipAchievement.findFirst({ where: { sourceTaskId: taskId } });
  if (already) return;
  const task = await prisma.mentorshipPlanTask.findUnique({
    where: { id: taskId },
    include: { day: { select: { week: true, date: true } } },
  });
  if (!task) return;
  const mentee = await prisma.mentorshipMentee.findUnique({
    where: { id: task.menteeId },
    select: { id: true, name: true, cohort: true, track: true, interests: true },
  });
  if (!mentee) return;
  const url = task.evidence?.match(/https?:\/\/\S+/)?.[0] ?? "";
  await prisma.mentorshipAchievement.create({
    data: {
      menteeId: mentee.id,
      personName: mentee.name,
      cohort: mentee.cohort,
      category: task.kind === "project" ? "capstone" : task.kind === "checkpoint" ? "skill" : "other",
      title: task.title.slice(0, 160),
      detail: task.evidence?.slice(0, 1500) ?? null,
      evidenceUrl: cleanUrl(url.replace(/[).,]+$/, "")),
      track: mentee.track ?? mentee.interests?.split(",")[0]?.trim() ?? null,
      week: task.day.week,
      achievedAt: task.completedAt ?? task.day.date,
      visibility: "private",
      useForBenchmark: false,
      status: "verified",
      verifiedAt: new Date(),
      source: "evidence",
      sourceTaskId: task.id,
    },
  });
  revalidateAll();
}
