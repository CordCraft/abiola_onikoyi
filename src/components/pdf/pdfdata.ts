// Reading text lines, form fields and colours out of pages with pdf.js.
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { guessFont } from "./fonts";
import type { FormField, PageEntry, TextLine } from "./types";

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;
export function getPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((m) => {
      if (!m.GlobalWorkerOptions.workerSrc) m.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return m;
    });
  }
  return pdfjsPromise;
}

type Item = { str: string; transform: number[]; width: number; fontName: string; hasEOL?: boolean };

export async function extractLines(page: PDFPageProxy, entry: PageEntry): Promise<TextLine[]> {
  const pdfjs = await getPdfJs();
  const vp = page.getViewport({ scale: 1, rotation: entry.baseRotation });
  const tc = await page.getTextContent();
  type Frag = { text: string; x: number; baseline: number; w: number; size: number; fontName: string; family: string };
  const frags: Frag[] = [];
  for (const raw of tc.items as Item[]) {
    if (!("str" in raw) || !raw.str) continue;
    const tx = pdfjs.Util.transform(vp.transform, raw.transform);
    const size = Math.hypot(tx[2], tx[3]);
    if (size < 1) continue;
    // Only text that reads left to right on screen can be edited in place.
    if (Math.abs(tx[1]) > Math.abs(tx[0]) * 0.05 || tx[0] <= 0) continue;
    let fontName = "";
    try {
      if (page.commonObjs.has(raw.fontName)) {
        const f = page.commonObjs.get(raw.fontName) as { name?: string } | undefined;
        fontName = f?.name ?? "";
      }
    } catch {
      fontName = "";
    }
    const style = (tc.styles as Record<string, { fontFamily?: string }>)[raw.fontName];
    frags.push({
      text: raw.str,
      x: tx[4],
      baseline: tx[5],
      w: raw.width,
      size,
      fontName,
      family: style?.fontFamily ?? "",
    });
  }
  frags.sort((a, b) => (Math.abs(a.baseline - b.baseline) < Math.min(a.size, b.size) * 0.3 ? a.x - b.x : a.baseline - b.baseline));

  const lines: TextLine[] = [];
  let cur: (TextLine & { fontName: string; family: string }) | null = null;
  const flush = () => {
    if (cur && cur.text.trim()) {
      const g = guessFont(cur.fontName, cur.family);
      lines.push({
        id: `${entry.key}:${lines.length}`,
        page: entry.key,
        text: cur.text.replace(/\s+$/, ""),
        x: cur.x,
        baseline: cur.baseline,
        w: cur.w,
        size: cur.size,
        ...g,
      });
    }
    cur = null;
  };
  for (const f of frags) {
    if (cur) {
      const c: TextLine & { fontName: string; family: string } = cur;
      const gap = f.x - (c.x + c.w);
      const sameLine = Math.abs(f.baseline - c.baseline) < Math.min(f.size, c.size) * 0.3;
      const similarSize = Math.abs(f.size - c.size) < c.size * 0.25;
      if (sameLine && similarSize && gap < c.size * 1.2 && gap > -c.size * 0.6) {
        const needsSpace = gap > c.size * 0.18 && !c.text.endsWith(" ") && !f.text.startsWith(" ");
        c.text += (needsSpace ? " " : "") + f.text;
        c.w = Math.max(c.w, f.x + f.w - c.x);
        continue;
      }
      flush();
    }
    cur = { id: "", page: entry.key, text: f.text, x: f.x, baseline: f.baseline, w: f.w, size: f.size, font: "Helvetica", bold: false, italic: false, fontName: f.fontName, family: f.family };
  }
  flush();
  return lines;
}

type Annot = {
  subtype: string;
  fieldType?: string;
  fieldName?: string;
  rect: number[];
  id: string;
  multiLine?: boolean;
  checkBox?: boolean;
  radioButton?: boolean;
  pushButton?: boolean;
  combo?: boolean;
  options?: { exportValue: string; displayValue: string }[];
  fieldValue?: string | string[];
  buttonValue?: string;
  exportValue?: string;
  readOnly?: boolean;
  hidden?: boolean;
};

export async function extractFields(page: PDFPageProxy, entry: PageEntry): Promise<FormField[]> {
  const vp = page.getViewport({ scale: 1, rotation: entry.baseRotation });
  const annots = (await page.getAnnotations()) as Annot[];
  const out: FormField[] = [];
  for (const a of annots) {
    if (a.subtype !== "Widget" || !a.fieldName || a.hidden || a.pushButton) continue;
    const p1 = vp.convertToViewportPoint(a.rect[0], a.rect[1]);
    const p2 = vp.convertToViewportPoint(a.rect[2], a.rect[3]);
    const r = [p1[0], p1[1], p2[0], p2[1]];
    const x = Math.min(r[0], r[2]);
    const y = Math.min(r[1], r[3]);
    const base = { id: `${entry.key}:${a.id}`, name: a.fieldName, x, y, w: Math.abs(r[2] - r[0]), h: Math.abs(r[3] - r[1]), readOnly: !!a.readOnly };
    if (a.fieldType === "Tx") {
      out.push({ ...base, kind: "text", multiline: !!a.multiLine, value: typeof a.fieldValue === "string" ? a.fieldValue : "" });
    } else if (a.fieldType === "Btn" && a.checkBox) {
      const v = typeof a.fieldValue === "string" ? a.fieldValue : "";
      out.push({ ...base, kind: "checkbox", exportValue: a.exportValue, value: !!v && v !== "Off" });
    } else if (a.fieldType === "Btn" && a.radioButton) {
      out.push({ ...base, kind: "radio", exportValue: a.buttonValue, value: a.fieldValue === a.buttonValue ? a.buttonValue : "" });
    } else if (a.fieldType === "Ch") {
      const v = Array.isArray(a.fieldValue) ? a.fieldValue[0] : a.fieldValue;
      out.push({ ...base, kind: "select", options: (a.options ?? []).map((o) => o.exportValue || o.displayValue), value: v ?? "" });
    }
  }
  return out;
}

export async function renderEntry(
  entry: PageEntry,
  pdf: PDFDocumentProxy | undefined,
  canvas: HTMLCanvasElement,
  scale: number,
  opts: { forms?: boolean; signal?: { cancelled: boolean } } = {},
) {
  const w = Math.max(1, Math.floor(entry.width * scale));
  const h = Math.max(1, Math.floor(entry.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  if (entry.kind === "pdf" && pdf) {
    const page = await pdf.getPage(entry.srcIndex! + 1);
    if (opts.signal?.cancelled) return;
    const viewport = page.getViewport({ scale, rotation: entry.baseRotation });
    // Render off-screen first so the old image stays visible while zooming.
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const octx = off.getContext("2d")!;
    octx.fillStyle = "#fff";
    octx.fillRect(0, 0, w, h);
    await page.render({ canvas: off, canvasContext: octx, viewport, annotationMode: opts.forms ? 2 : 1 }).promise;
    if (opts.signal?.cancelled) return;
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(off, 0, 0);
    off.width = off.height = 0;
    return;
  }
  canvas.width = w;
  canvas.height = h;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  if (entry.kind === "image" && entry.imageData) {
    const img = new Image();
    img.src = entry.imageData;
    await img.decode().catch(() => undefined);
    if (opts.signal?.cancelled) return;
    ctx.drawImage(img, 0, 0, w, h);
  }
}

// Background = the most common colour in the box, text = the colour furthest from it.
export function sampleColors(canvas: HTMLCanvasElement | null | undefined, entry: PageEntry, box: { x: number; y: number; w: number; h: number }) {
  const fallback = { bg: "#ffffff", fg: "#000000" };
  if (!canvas || !canvas.width) return fallback;
  const s = canvas.width / entry.width;
  const x = Math.max(0, Math.floor(box.x * s));
  const y = Math.max(0, Math.floor(box.y * s));
  const w = Math.min(canvas.width - x, Math.ceil(box.w * s));
  const h = Math.min(canvas.height - y, Math.ceil(box.h * s));
  if (w <= 0 || h <= 0) return fallback;
  let data: Uint8ClampedArray;
  try {
    data = canvas.getContext("2d")!.getImageData(x, y, w, h).data;
  } catch {
    return fallback;
  }
  const counts = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let bgKey = 0;
  let best = -1;
  counts.forEach((c, k) => {
    if (c > best) {
      best = c;
      bgKey = k;
    }
  });
  const br = ((bgKey >> 10) & 31) * 8 + 4;
  const bgG = ((bgKey >> 5) & 31) * 8 + 4;
  const bb = (bgKey & 31) * 8 + 4;
  let far = 0;
  let fg = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const d = Math.abs(data[i] - br) + Math.abs(data[i + 1] - bgG) + Math.abs(data[i + 2] - bb);
    if (d > far) {
      far = d;
      fg = [data[i], data[i + 1], data[i + 2]];
    }
  }
  const hex = (r: number, g: number, b: number) =>
    "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  // Snap near-white / near-black so clean documents stay clean.
  const bgHex = br > 240 && bgG > 240 && bb > 240 ? "#ffffff" : hex(br, bgG, bb);
  const fgHex = far < 60 ? "#000000" : fg[0] < 40 && fg[1] < 40 && fg[2] < 40 ? "#000000" : hex(fg[0], fg[1], fg[2]);
  return { bg: bgHex, fg: fgHex };
}
