import { getSession } from "@/lib/session";
import { getProof } from "@/lib/coaching/store";

// Streams a client's payment proof to the signed-in owner only.

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session?.user) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const p = await getProof(id).catch(() => null);
  if (!p) return new Response("Not found", { status: 404 });
  const comma = p.data.indexOf(",");
  const type = p.data.slice(5, p.data.indexOf(";")) || "application/octet-stream";
  const bytes = Buffer.from(p.data.slice(comma + 1), "base64");
  const name = (p.name || `proof-${id}`).replace(/[^\w.\- ]+/g, "_");
  return new Response(bytes, {
    headers: {
      "content-type": type,
      "content-disposition": `inline; filename="${name}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
