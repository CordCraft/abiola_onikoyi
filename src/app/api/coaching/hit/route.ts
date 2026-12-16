import { bump, countryFrom, EVENTS, label } from "@/lib/coaching/growth";
import { PROSPECT_ID, recordClick } from "@/lib/coaching/prospects";

// Public beacon for /ai-coach analytics (navigator.sendBeacon posts text).
// One aggregated counter per event; never stores IPs or anything personal.
// Always answers 204 so a tracking hiccup never surfaces to a visitor.

export async function POST(req: Request) {
  try {
    const body = JSON.parse(await req.text()) as Record<string, unknown>;
    const event = typeof body.event === "string" ? body.event : "";
    if (EVENTS.has(event) && event !== "lead" && event !== "proof_sent") {
      await bump({
        event,
        detail: label(body.detail, 40),
        source: label(body.source) || "direct",
        campaign: label(body.campaign),
        country: countryFrom(req),
      });
      // A visit from a lead engine link (utm_campaign = prospect id).
      const campaign = label(body.campaign);
      if (event === "view" && PROSPECT_ID.test(campaign)) await recordClick(campaign);
    }
  } catch (e) {
    console.error("coaching hit failed", e);
  }
  return new Response(null, { status: 204 });
}
