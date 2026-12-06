import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { profile } from "@/content/profile";
import { getMenteeSession } from "@/lib/mentorship/session";
import { ensureMentorshipTables } from "@/lib/mentorship/setup";

export const metadata: Metadata = {
  title: "Your mentorship application",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

// Where an applicant lands after signing up or signing in while the mentor
// has not approved them yet (or has declined). Approved mentees are sent on
// to the portal.
export default async function ApplicationPage() {
  const session = await getMenteeSession();
  if (!session?.menteeId) redirect("/mentorship/login");
  await ensureMentorshipTables();
  const mentee = await prisma.mentorshipMentee.findUnique({
    where: { id: session.menteeId },
    select: { name: true, approval: true, active: true, approvalNote: true },
  });
  if (!mentee) redirect("/mentorship/logout");
  if (mentee.approval === "approved") {
    redirect(mentee.active ? "/mentorship/portal" : "/mentorship/logout");
  }
  const first = mentee.name.split(" ")[0];
  const declined = mentee.approval === "declined";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-6 py-12">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/mentorship/portal-ambient.jpg"
          alt=""
          className="ambient-drift h-full w-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-background/70 via-background/85 to-background" />
      </div>

      <div className="glass w-full max-w-xl rounded-3xl p-8 shadow-2xl shadow-black/40 sm:p-10">
        <Link href="/mentorship" className="flex items-center gap-2.5 text-white">
          <span className="grid h-9 w-9 place-items-center overflow-hidden rounded-md bg-white p-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.png" alt={`${profile.name} logo`} className="h-full w-full object-contain" />
          </span>
          <span className="font-semibold tracking-tight">Mentorship Portal</span>
        </Link>

        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.25em] gradient-text">
          {declined ? "Application closed" : "Application received"}
        </p>
        {declined ? (
          <>
            <h1 className="mt-2 text-2xl font-semibold text-white">Thank you, {first}</h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">
              Your application was not accepted for this intake. Places are limited, and this is
              not a judgement on your potential. Message {profile.name.split(" ")[0]} if you would like to be
              considered for a future cohort.
            </p>
            {mentee.approvalNote ? (
              <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm text-zinc-300">
                {mentee.approvalNote}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <h1 className="mt-2 text-2xl font-semibold text-white">Thanks, {first}. You are on the list.</h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">
              {profile.name.split(" ")[0]} reviews every application personally before anyone joins a
              cohort. Once yours is approved, your portal opens here with your goals and your
              personal programme ready.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-zinc-400">
              There is nothing more to do for now. Sign in again later to check.
            </p>
          </>
        )}

        <div className="mt-8 flex flex-wrap gap-3 text-sm">
          <Link
            href="/mentorship"
            className="rounded-full border border-white/15 px-4 py-2 font-medium text-zinc-300 transition-colors hover:bg-white/10"
          >
            About the programme
          </Link>
          <a
            href="/mentorship/logout"
            className="rounded-full border border-white/15 px-4 py-2 font-medium text-zinc-300 transition-colors hover:bg-white/10"
          >
            Sign out
          </a>
        </div>
      </div>
    </main>
  );
}
