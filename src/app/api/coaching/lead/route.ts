import { after } from "next/server";
import { addLead, bump, countryFrom, LEAD_ROLES, label, recentLeadCount } from "@/lib/coaching/growth";
import { sendPushToAll } from "@/lib/jarvis/push";

// Public: join the AI coaching list (free guide now, first pick of January
// slots). Spam guards: a hidden honeypot field, a minimum time on the form,
// and a site-wide flood cap. Duplicate e-mails succeed quietly.

function clean(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, max);
  return t || null;
}

const ROLES = new Set<string>(LEAD_ROLES);

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Could not read the form. Please try again." }, { status: 400 });
  }

  // Bots fill the hidden field or submit instantly; pretend it worked.
  const elapsed = Number(body.elapsedMs);
  if (clean(body.website, 200) || !Number.isFinite(elapsed) || elapsed < 2500) return Response.json({ ok: true });

  const email = clean(body.email, 200)?.toLowerCase() ?? null;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return Response.json({ error: "Please add a valid e-mail address." }, { status: 400 });
  const role = clean(body.role, 60);

  try {
    if ((await recentLeadCount(10)) >= 300)
      return Response.json({ error: "Lots of people are joining right now. Please try again in a few minutes." }, { status: 429 });

    const source = label(body.source) || "direct";
    const campaign = label(body.campaign);
    const country = countryFrom(req);
    const added = await addLead({
      email,
      name: clean(body.name, 120),
      role: role && ROLES.has(role) ? role : null,
      goal: clean(body.goal, 500),
      source,
      campaign: campaign || null,
      country: country || null,
    });
    if (added) {
      after(async () => {
        await bump({ event: "lead", detail: label(role, 40), source, campaign, country }).catch(() => {});
        await sendPushToAll({
          title: "New AI coaching lead",
          body: `${email}${role ? `, ${role}` : ""}${country ? ` (${country})` : ""}`,
          url: "/dashboard/coaching#leads",
          tag: "coaching-leads",
          kind: "other",
        }).catch((e) => console.error("lead push failed", e));
      });
    }
    return Response.json({ ok: true });
  } catch (e) {
    console.error("coaching lead failed", e);
    return Response.json({ error: "Something went wrong on our side. Please try again in a minute." }, { status: 500 });
  }
}
