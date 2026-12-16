import { after } from "next/server";
import { createRequest, recentCount } from "@/lib/coaching/store";
import { notifyProofSubmitted } from "@/lib/coaching/notify";
import { COACHING, COMPANY_SIZES } from "@/content/coaching";
import { bump, countryFrom, label } from "@/lib/coaching/growth";
import { PROSPECT_ID, recordBooked } from "@/lib/coaching/prospects";

// Public: a client uploads proof of payment for an AI coaching session.
// Lives under /api/* so the auth proxy leaves it alone. The file arrives as a
// data URL (images are downscaled in the browser; PDFs are capped), which
// keeps the body far below Netlify's ~6MB request limit.

const CHANNELS = new Set(COACHING.payments.map((p) => p.name));
const SIZES = new Set<string>(COMPANY_SIZES);
const MAX_PROOF_CHARS = 4_200_000; // ~3MB of file once base64 encoded
const OK_HEAD = /^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/;
const B64 = /^[A-Za-z0-9+/=]+$/;

function clean(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, max);
  return t || null;
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Could not read the form. Please try again." }, { status: 400 });
  }

  // Honeypot: real people never fill the hidden "website" field, and nobody
  // pays and attaches a receipt within three seconds of opening the form.
  const elapsed = Number(body.elapsedMs);
  if (clean(body.website, 200) || (Number.isFinite(elapsed) && elapsed < 3000))
    return Response.json({ ok: true, token: null });

  const name = clean(body.name, 120);
  const email = clean(body.email, 200)?.toLowerCase() ?? null;
  const channel = clean(body.channel, 60);
  const proofData = typeof body.proofData === "string" ? body.proofData : "";

  if (!name) return Response.json({ error: "Please add your name." }, { status: 400 });
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return Response.json({ error: "Please add a valid e-mail address." }, { status: 400 });
  if (!channel || !CHANNELS.has(channel)) return Response.json({ error: "Please choose how you paid." }, { status: 400 });
  const role = clean(body.role, 200);
  const companySize = clean(body.companySize, 40);
  const goal = clean(body.goal, 1000);
  if (!role) return Response.json({ error: "Please tell me what you do." }, { status: 400 });
  if (!companySize || !SIZES.has(companySize))
    return Response.json({ error: "Please choose the size of your team." }, { status: 400 });
  if (!goal) return Response.json({ error: "Please tell me what you want AI to help with." }, { status: 400 });
  if (!proofData) return Response.json({ error: "Please attach your proof of payment." }, { status: 400 });
  if (proofData.length > MAX_PROOF_CHARS)
    return Response.json({ error: "That file is too large. Please send a screenshot or a PDF under 3 MB." }, { status: 413 });
  const head = OK_HEAD.exec(proofData);
  if (!head || !B64.test(proofData.slice(head[0].length)))
    return Response.json({ error: "Please attach a photo, screenshot or PDF." }, { status: 400 });

  try {
    if ((await recentCount(null, 60)) >= 40)
      return Response.json({ error: "Too many uploads right now. Please try again in an hour, or e-mail your receipt." }, { status: 429 });
    if ((await recentCount(email, 60)) >= 5)
      return Response.json({ error: "You have sent several proofs already. Abiola will be in touch soon." }, { status: 429 });

    const input = {
      name,
      email,
      channel,
      reference: clean(body.reference, 200),
      preferredSlot: clean(body.preferredSlot, 240),
      goal,
      role,
      companySize,
      proofData,
      proofName: clean(body.proofName, 200),
      proofType: proofData.slice(5, proofData.indexOf(";")),
    };
    const { id, token } = await createRequest(input);
    after(async () => {
      await notifyProofSubmitted({ id, name, email, channel, preferredSlot: input.preferredSlot, role, companySize, goal });
      await bump({
        event: "proof_sent",
        detail: label(channel, 40),
        source: label(body.source) || "direct",
        campaign: label(body.campaign),
        country: countryFrom(req),
      }).catch((e) => console.error("coaching stat failed", e));
      const campaign = label(body.campaign);
      if (PROSPECT_ID.test(campaign)) await recordBooked(campaign).catch((e) => console.error("prospect booked failed", e));
    });
    return Response.json({ ok: true, token });
  } catch (e) {
    console.error("coaching proof upload failed", e);
    return Response.json({ error: "Something went wrong on our side. Please try again in a minute." }, { status: 500 });
  }
}
