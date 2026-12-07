import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { BUILD_TOTALS } from "@/content/builds";
import { COACHING } from "@/content/coaching";

// Landscape share card for /ai-coach (LinkedIn, X, WhatsApp previews). The
// site default is a portrait headshot, which these networks crop badly.
// Built at deploy time; same palette as the page's editorial system.

export const alt = "AI coaching with Abiola Onikoyi: one hour, hands-on, USD 100";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#0d0d0c";
const INK = "#edeae3";
const MUTE = "#8f8c84";
const SIGNAL = "#ff5b21";

export default async function Image() {
  const photo = await readFile(join(process.cwd(), "public", "photo.jpg"));
  const src = `data:image/jpeg;base64,${photo.toString("base64")}`;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: BG, color: INK }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 64px" }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 3, color: MUTE, textTransform: "uppercase" }}>
            Abiola Onikoyi · AI coach
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 68, lineHeight: 1.04, letterSpacing: -1 }}>
              I build companies with AI after work.
            </div>
            <div style={{ display: "flex", fontSize: 68, lineHeight: 1.04, letterSpacing: -1, color: MUTE, marginTop: 8 }}>
              One hour and I will show you how.
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 28, fontSize: 26 }}>
            <div style={{ display: "flex", background: SIGNAL, color: BG, padding: "12px 22px", fontWeight: 700 }}>
              USD {COACHING.price.amount} / hour
            </div>
            <div style={{ display: "flex", color: MUTE }}>
              {BUILD_TOTALS.products} products shipped · {BUILD_TOTALS.earning} earning
            </div>
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" width={360} height={630} style={{ width: 360, height: 630, objectFit: "cover" }} />
      </div>
    ),
    size,
  );
}
