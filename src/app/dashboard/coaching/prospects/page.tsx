import type { Metadata } from "next";
import Link from "next/link";
import { verifySession } from "@/lib/dal";
import { PROSPECTING } from "@/content/prospecting";
import { listActive, listByStatus, listDue, statusCounts, type Prospect } from "@/lib/coaching/prospects";
import { CopyButton } from "@/components/dashboard/CopyButton";
import { addManual, advance, huntNow, removeProspect, saveNotes } from "./actions";

export const metadata: Metadata = { title: "AI coaching leads" };
export const dynamic = "force-dynamic";

const QUEUE_SIZE = 15;

function when(d: Date | null) {
  if (!d) return "";
  return new Date(d).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", day: "numeric", month: "short" });
}

function profileLink(p: Prospect) {
  if (p.linkedinUrl) return { href: p.linkedinUrl, label: "Open LinkedIn profile" };
  const q = encodeURIComponent([p.name, p.company].filter(Boolean).join(" "));
  return { href: `https://www.linkedin.com/search/results/people/?keywords=${q}`, label: "Find on LinkedIn" };
}

function Step({ id, to, children, tone = "plain" }: { id: string; to: string; children: React.ReactNode; tone?: "go" | "plain" }) {
  return (
    <form action={advance}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="to" value={to} />
      <button
        className={
          tone === "go"
            ? "rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            : "rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
        }
      >
        {children}
      </button>
    </form>
  );
}

function Message({ title, text }: { title: string; text: string | null }) {
  if (!text) return null;
  return (
    <div className="mt-3 rounded-md bg-zinc-50 p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</p>
        <CopyButton text={text} />
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-sm text-zinc-800">{text}</p>
    </div>
  );
}

function Who({ p }: { p: Prospect }) {
  const link = profileLink(p);
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="font-semibold text-zinc-900">
          {p.name}
          {p.company && <span className="font-normal text-zinc-500"> · {p.company}</span>}
        </p>
        {p.headline && <p className="text-sm text-zinc-600">{p.headline}</p>}
        {p.location && <p className="text-xs text-zinc-500">{p.location}</p>}
      </div>
      <div className="flex items-center gap-3 text-sm">
        {p.clicks > 0 && (
          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">
            opened your page {p.clicks}x
          </span>
        )}
        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700">fit {p.score}</span>
        <a href={link.href} target="_blank" rel="noopener noreferrer" className="font-medium text-blue-700 hover:underline">
          {link.label} ↗
        </a>
      </div>
    </div>
  );
}

function Why({ p }: { p: Prospect }) {
  return (
    <div className="mt-2 space-y-1 text-sm text-zinc-600">
      {p.signal && (
        <p>
          <span className="font-medium text-zinc-800">Signal:</span> {p.signal}{" "}
          {p.sourceUrl && (
            <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">
              source ↗
            </a>
          )}
        </p>
      )}
      {p.reason && (
        <p>
          <span className="font-medium text-zinc-800">Why:</span> {p.reason}
        </p>
      )}
    </div>
  );
}

export default async function ProspectsPage() {
  await verifySession();
  const [queue, due, active, counts] = await Promise.all([
    listByStatus("new", QUEUE_SIZE),
    listDue(),
    listActive(),
    statusCounts(),
  ]);
  const waiting = active.filter((p) => p.status === "sent");
  const talking = active.filter((p) => p.status === "replied" || p.status === "booked");
  const followed = active.filter((p) => p.status === "followed" && !due.some((d) => d.id === p.id));
  const tiles: [string, number][] = [
    ["To contact", counts.new ?? 0],
    ["Requests sent", counts.sent ?? 0],
    ["Connected", (counts.connected ?? 0) + (counts.followed ?? 0)],
    ["Replied", counts.replied ?? 0],
    ["Booked", counts.booked ?? 0],
  ];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-zinc-500">
          <Link href="/dashboard/coaching" className="hover:text-zinc-900">
            AI coaching
          </Link>{" "}
          / Leads
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900">AI coaching leads</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">
          Every morning the engine searches the web for owners and leaders who fit, scores them, and drafts a connection
          note and two follow-ups in your voice. You send them yourself on LinkedIn (about 10 minutes), then tap what
          happened. Links in the follow-ups are tracked, so you see who opened your page, and a receipt from one marks
          the lead as booked.
        </p>
        {(counts.drafting ?? 0) > 0 && (
          <p className="mt-2 text-sm text-amber-700">{counts.drafting} still being drafted. Refresh in a minute.</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {tiles.map(([label, n]) => (
          <div key={label} className="rounded-lg border border-zinc-200 bg-white p-4">
            <p className="text-2xl font-semibold text-zinc-900">{n}</p>
            <p className="text-xs text-zinc-500">{label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <form action={huntNow} className="rounded-lg border border-zinc-200 bg-white p-4">
          <p className="font-semibold text-zinc-900">Hunt now</p>
          <p className="mt-1 text-xs text-zinc-500">
            Runs one search round. Leave it empty for the next angle, or aim it, e.g. &ldquo;property managers in
            Calgary&rdquo;.
          </p>
          <div className="mt-3 flex gap-2">
            <input name="brief" maxLength={400} placeholder="Who to look for (optional)" className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm" />
            <button className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700">Go</button>
          </div>
        </form>
        <details className="rounded-lg border border-zinc-200 bg-white p-4">
          <summary className="cursor-pointer font-semibold text-zinc-900">Add someone you found</summary>
          <form action={addManual} className="mt-3 grid gap-2">
            <input name="name" required maxLength={120} placeholder="Full name" className="rounded-md border border-zinc-300 px-3 py-2 text-sm" />
            <input name="linkedinUrl" placeholder="LinkedIn profile URL" className="rounded-md border border-zinc-300 px-3 py-2 text-sm" />
            <input name="headline" maxLength={200} placeholder="Role, e.g. Owner, Prime Dental" className="rounded-md border border-zinc-300 px-3 py-2 text-sm" />
            <input name="company" maxLength={120} placeholder="Company" className="rounded-md border border-zinc-300 px-3 py-2 text-sm" />
            <textarea name="signal" rows={2} maxLength={400} placeholder="What makes them a fit (what they posted, how you know them)" className="rounded-md border border-zinc-300 px-3 py-2 text-sm" />
            <button className="justify-self-start rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700">
              Add and draft messages
            </button>
          </form>
        </details>
      </div>

      {/* ------------------------------------------------ Follow-ups due */}
      <section>
        <h2 className="text-lg font-semibold text-zinc-900">Follow-ups due ({due.length})</h2>
        {due.length === 0 && <p className="mt-2 text-sm text-zinc-500">None due. When someone accepts, tap &ldquo;They accepted&rdquo; below.</p>}
        <div className="mt-3 space-y-4">
          {due.map((p) => {
            const first = p.status === "connected";
            return (
              <article key={p.id} className="rounded-lg border border-amber-200 bg-white p-5">
                <Who p={p} />
                <Message title={first ? "Follow-up 1 (they accepted)" : "Follow-up 2 (no reply yet)"} text={first ? p.followUp1 : p.followUp2} />
                <div className="mt-4 flex flex-wrap gap-2">
                  <Step id={p.id} to={first ? "followed1" : "followed2"} tone="go">
                    Sent it
                  </Step>
                  <Step id={p.id} to="replied">They replied</Step>
                  <Step id={p.id} to="not_fit">Not a fit</Step>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* ------------------------------------------------ Today's queue */}
      <section>
        <h2 className="text-lg font-semibold text-zinc-900">
          To contact today ({queue.length}
          {(counts.new ?? 0) > queue.length ? ` of ${counts.new}` : ""})
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Send the connection request with the note. Keep it to about 15 a day so LinkedIn stays happy.
        </p>
        {queue.length === 0 && <p className="mt-2 text-sm text-zinc-500">Queue empty. The next run is at 06:15 Riyadh time, or use Hunt now.</p>}
        <div className="mt-3 space-y-4">
          {queue.map((p) => (
            <article key={p.id} className="rounded-lg border border-zinc-200 bg-white p-5">
              <Who p={p} />
              <Why p={p} />
              <Message title="Connection note" text={p.connectNote} />
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-zinc-500">Preview the follow-ups</summary>
                <Message title="Follow-up 1" text={p.followUp1} />
                <Message title="Follow-up 2" text={p.followUp2} />
              </details>
              <div className="mt-4 flex flex-wrap gap-2">
                <Step id={p.id} to="sent" tone="go">
                  Sent request
                </Step>
                <Step id={p.id} to="not_fit">Not a fit</Step>
                <form action={removeProspect}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="px-2 py-1.5 text-xs text-zinc-400 hover:text-red-600">Delete</button>
                </form>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------ Waiting */}
      <section>
        <h2 className="text-lg font-semibold text-zinc-900">Waiting to accept ({waiting.length})</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Requests nobody accepts within {PROSPECTING.quietAfterDays} days go quiet on their own.
        </p>
        <div className="mt-3 divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
          {waiting.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="text-sm">
                <a href={profileLink(p).href} target="_blank" rel="noopener noreferrer" className="font-medium text-zinc-900 hover:underline">
                  {p.name}
                </a>
                <span className="text-zinc-500">
                  {p.company ? ` · ${p.company}` : ""} · sent {when(p.lastTouchAt)}
                </span>
              </div>
              <div className="flex gap-2">
                <Step id={p.id} to="connected" tone="go">
                  They accepted
                </Step>
                <Step id={p.id} to="replied">They replied</Step>
              </div>
            </div>
          ))}
          {waiting.length === 0 && <p className="px-4 py-3 text-sm text-zinc-500">Nobody waiting.</p>}
        </div>
      </section>

      {/* ------------------------------------------------ Conversations */}
      <section>
        <h2 className="text-lg font-semibold text-zinc-900">In conversation</h2>
        <div className="mt-3 space-y-3">
          {[...talking, ...followed].map((p) => (
            <article key={p.id} className="rounded-lg border border-zinc-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">
                  <span className="font-medium text-zinc-900">{p.name}</span>
                  <span className="text-zinc-500">{p.company ? ` · ${p.company}` : ""}</span>{" "}
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700">{p.status}</span>
                  {p.clicks > 0 && <span className="ml-2 text-xs text-sky-700">opened page {p.clicks}x</span>}
                </p>
                {p.status !== "booked" && (
                  <div className="flex gap-2">
                    {p.status !== "replied" && <Step id={p.id} to="replied">They replied</Step>}
                    <Step id={p.id} to="booked" tone="go">
                      Booked
                    </Step>
                    <Step id={p.id} to="not_fit">Not a fit</Step>
                  </div>
                )}
              </div>
              <form action={saveNotes} className="mt-2 flex gap-2">
                <input type="hidden" name="id" value={p.id} />
                <input name="notes" defaultValue={p.notes ?? ""} placeholder="Notes" className="flex-1 rounded-md border border-zinc-200 px-2 py-1 text-sm" />
                <button className="text-xs text-zinc-500 hover:text-zinc-900">Save</button>
              </form>
            </article>
          ))}
          {talking.length + followed.length === 0 && <p className="text-sm text-zinc-500">No conversations yet.</p>}
        </div>
      </section>
    </div>
  );
}
