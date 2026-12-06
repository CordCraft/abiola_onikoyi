import { buildLlmsTxt } from "@/lib/llms";

export const revalidate = 3600;

export async function GET() {
  const body = await buildLlmsTxt(false);
  return new Response(body, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
