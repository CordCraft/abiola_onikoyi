import { ImageResponse } from "next/og";

// Landscape share card for /pdf-editor (WhatsApp, LinkedIn, X and AI answer previews).

export const alt = "Free PDF editor: edit text, sign, fill forms. No sign-up, no watermark, files stay on your device.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#05060a";
const INK = "#f4f4f5";
const MUTE = "#a1a1aa";
const TEAL = "#2dd4bf";

export default function Image() {
  const chips = ["Edit text", "Sign", "Fill forms", "OCR scans", "Redact", "Merge and split"];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: BG, color: INK, padding: "60px 70px", flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", fontSize: 24, letterSpacing: 3, color: MUTE, textTransform: "uppercase" }}>abiolaonikoyi.com/pdf-editor</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 92, fontWeight: 700, letterSpacing: -2, lineHeight: 1 }}>
            Free <span style={{ color: TEAL, marginLeft: 22 }}>PDF editor</span>
          </div>
          <div style={{ display: "flex", fontSize: 36, color: MUTE, marginTop: 22 }}>No sign-up. No watermark. Your file never leaves your device.</div>
        </div>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          {chips.map((c) => (
            <div key={c} style={{ display: "flex", border: `2px solid ${TEAL}`, color: TEAL, borderRadius: 999, padding: "10px 24px", fontSize: 28 }}>
              {c}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
