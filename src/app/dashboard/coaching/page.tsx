import type { Metadata } from "next";
import { verifySession } from "@/lib/dal";
import { listRequests, type CoachingRequest } from "@/lib/coaching/store";
import { approvalEmail, bookingLinks, bookingPageUrl, mailto } from "@/lib/coaching/notify";
import { approveRequest, declineRequest, removeRequest, resendApproval } from "./actions";

export const metadata: Metadata = { title: "AI coaching payments" };
export const dynamic = "force-dynamic";

function when(d: Date | null) {
  if (!d) return "";
  return new Date(d).toLocaleString("en-GB", {
    timeZone: "Asia/Riyadh",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const badge: Record<CoachingRequest["status"], string> = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  declined: "bg-zinc-200 text-zinc-600",
};

export default async function CoachingAdminPage() {
  await verifySession();
  const rows = await listRequests();
  const pending = rows.filter((r) => r.status === "pending").length;
  const links = bookingLinks();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">AI coaching payments</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Clients upload proof on /ai-coach. Check the money arrived (PayPal, Paystack, Wise, Interac or the USDT
          wallet), then approve: they get an e-mail from your Gmail with their private booking page.{" "}
          {pending > 0 ? <strong>{pending} waiting.</strong> : "Nothing waiting."}
        </p>
        {links.length < 2 && (
          <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Booking links missing on Netlify: set COACHING_CALENDLY_URL and COACHING_GOOGLE_URL. Approved clients see
            only what is set.
          </p>
        )}
      </div>

      {rows.length === 0 && <p className="rounded-lg bg-white p-6 text-sm text-zinc-500">No requests yet.</p>}

      {rows.map((r) => {
        const mail = approvalEmail(r);
        const isImage = r.proofType?.startsWith("image/");
        return (
          <article key={r.id} id={r.id} className="scroll-mt-24 rounded-lg border border-zinc-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-zinc-900">
                  {r.name} <span className="font-normal text-zinc-500">· {r.email}</span>
                </p>
                <p className="mt-1 text-sm text-zinc-600">
                  Paid with <strong>{r.channel}</strong>
                  {r.reference ? <> · ref {r.reference}</> : null} · sent {when(r.createdAt)} (Riyadh)
                </p>
                {r.preferredSlot && <p className="mt-1 text-sm text-zinc-600">Wants: {r.preferredSlot}</p>}
                {r.goal && <p className="mt-1 text-sm text-zinc-600">Goal: {r.goal}</p>}
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge[r.status]}`}>{r.status}</span>
            </div>

            <div className="mt-4">
              <a
                href={`/dashboard/coaching/proof/${r.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-sm font-medium text-blue-700 hover:underline"
              >
                Open proof ({r.proofName || r.proofType})
              </a>
              {isImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/dashboard/coaching/proof/${r.id}`}
                  alt={`Payment proof from ${r.name}`}
                  className="mt-3 max-h-80 rounded border border-zinc-200"
                />
              )}
            </div>

            {r.status === "pending" && (
              <div className="mt-5 flex flex-wrap items-start gap-3 border-t border-zinc-100 pt-4">
                <form action={approveRequest}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
                    Payment received: approve and e-mail link
                  </button>
                </form>
                <form action={declineRequest} className="flex flex-1 flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={r.id} />
                  <input
                    name="note"
                    placeholder="Reason they will see (optional)"
                    className="min-w-48 flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm"
                  />
                  <label className="flex items-center gap-1.5 text-xs text-zinc-600">
                    <input type="checkbox" name="email" defaultChecked /> e-mail them
                  </label>
                  <button className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50">
                    Decline
                  </button>
                </form>
              </div>
            )}

            {r.status === "approved" && (
              <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-zinc-100 pt-4 text-sm">
                <span className="text-zinc-600">
                  Approved {when(r.decidedAt)}.{" "}
                  {r.emailedAt ? `E-mailed ${when(r.emailedAt)}.` : "Not e-mailed yet (Gmail not connected in Jarvis)."}
                </span>
                <a href={mailto(r.email, mail.subject, mail.body)} className="font-medium text-blue-700 hover:underline">
                  E-mail by hand
                </a>
                <form action={resendApproval}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="font-medium text-blue-700 hover:underline">Send again from Gmail</button>
                </form>
                <a href={bookingPageUrl(r.token)} target="_blank" rel="noopener noreferrer" className="font-medium text-blue-700 hover:underline">
                  Their booking page
                </a>
                <form action={removeRequest}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="font-medium text-red-700 hover:underline">Delete</button>
                </form>
              </div>
            )}

            {r.status === "declined" && (
              <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-zinc-100 pt-4 text-sm text-zinc-600">
                <span>
                  Declined {when(r.decidedAt)}
                  {r.decisionNote ? `: ${r.decisionNote}` : "."}
                </span>
                <form action={approveRequest}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="font-medium text-blue-700 hover:underline">Approve after all</button>
                </form>
                <form action={removeRequest}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="font-medium text-red-700 hover:underline">Delete</button>
                </form>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
