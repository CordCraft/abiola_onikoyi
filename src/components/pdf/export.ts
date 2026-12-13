// Builds the edited PDF in the browser with pdf-lib. Nothing leaves the device.
import {
  BlendMode,
  PDFArray,
  PDFCheckBox,
  PDFContentStream,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFFont,
  PDFName,
  PDFOptionList,
  PDFPage,
  PDFRadioGroup,
  PDFRef,
  PDFString,
  PDFTextField,
  StandardFonts,
  concatTransformationMatrix,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  rgb,
} from "pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { FONT_FILES, baselineOffset, measureLine, measureTextObj } from "./fonts";
import { TEXT_PAD, dashArray, objectBounds } from "./geometry";
import type { DocState, EditorObject, ExportOptions, FontKey, OcrWord, PageEntry, TextObj } from "./types";

export type Source = {
  id: string;
  name: string;
  bytes: Uint8Array;
  pdf: PDFDocumentProxy;
  rasterOnly: boolean; // encrypted or unreadable by pdf-lib: pages are re-drawn as images
  password?: string;
};

type Matrix = [number, number, number, number, number, number];

function multiply(m1: number[], m2: number[]): Matrix {
  // Same convention as pdf.js Util.transform: apply m2 first, then m1.
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function invert(m: number[]): Matrix {
  const d = m[0] * m[3] - m[1] * m[2];
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
}

function apply(m: number[], x: number, y: number) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function hexToRgb(hex: string) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  const n = parseInt(full.slice(0, 6), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function parsePageRange(range: string, total: number): number[] {
  const r = range.trim();
  if (!r) return Array.from({ length: total }, (_, i) => i);
  const out: number[] = [];
  for (const part of r.split(/[,;\s]+/)) {
    if (!part) continue;
    const m = part.match(/^(\d+)?\s*-\s*(\d+)?$/);
    if (m) {
      const a = Math.max(1, m[1] ? parseInt(m[1], 10) : 1);
      const b = Math.min(total, m[2] ? parseInt(m[2], 10) : total);
      for (let i = a; i <= b; i++) out.push(i - 1);
    } else if (/^\d+$/.test(part)) {
      const n = parseInt(part, 10);
      if (n >= 1 && n <= total) out.push(n - 1);
    }
  }
  return out;
}

export const CHECK_PATH = "M 3 13 L 9 19 L 21 5";
export const CROSS_PATH = "M 5 5 L 19 19 M 19 5 L 5 19";

function roundRectPath(w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  return `M ${r} 0 L ${w - r} 0 Q ${w} 0 ${w} ${r} L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r} L 0 ${r} Q 0 0 ${r} 0 Z`;
}

async function renderPageCanvas(pdf: PDFDocumentProxy, index: number, scale: number, rotation?: number, annotationMode = 1) {
  const page = await pdf.getPage(index + 1);
  const viewport = page.getViewport({ scale, rotation: rotation ?? page.rotate });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport, annotationMode }).promise;
  return { canvas, width: viewport.width / scale, height: viewport.height / scale };
}

async function canvasToJpeg(canvas: HTMLCanvasElement, quality: number, gray = false) {
  let src = canvas;
  if (gray) {
    const g = document.createElement("canvas");
    g.width = canvas.width;
    g.height = canvas.height;
    const ctx = g.getContext("2d")!;
    ctx.filter = "grayscale(1)";
    ctx.drawImage(canvas, 0, 0);
    src = g;
  }
  const blob: Blob = await new Promise((res) => src.toBlob((b) => res(b!), "image/jpeg", quality));
  if (src !== canvas) src.width = src.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
}

function dataUrlBytes(url: string) {
  const b64 = url.slice(url.indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

type Fonts = { get: (o: Pick<TextObj, "font" | "bold" | "italic">, text: string) => Promise<{ font: PDFFont; fakeItalic: boolean }> };

function makeFonts(doc: PDFDocument): Fonts {
  const cache = new Map<string, PDFFont>();
  let fontkitReady = false;
  async function std(name: StandardFonts) {
    if (!cache.has(name)) cache.set(name, await doc.embedFont(name));
    return cache.get(name)!;
  }
  async function embedded(key: FontKey, bold: boolean) {
    const files = FONT_FILES[key] ?? FONT_FILES.Noto!;
    const file = files[bold ? 1 : 0];
    if (!cache.has(file)) {
      if (!fontkitReady) {
        const fontkit = (await import("@pdf-lib/fontkit")).default;
        doc.registerFontkit(fontkit);
        fontkitReady = true;
      }
      const res = await fetch(`/pdf-editor/fonts/${file}`);
      // Unsubset: fontkit's subsetter garbles some glyphs.
      cache.set(file, await doc.embedFont(await res.arrayBuffer(), { subset: false }));
    }
    return cache.get(file)!;
  }
  const canEncode = (f: PDFFont, text: string) => {
    try {
      f.encodeText(text.replace(/\n/g, ""));
      return true;
    } catch {
      return false;
    }
  };
  return {
    async get(o, text) {
      const table: Partial<Record<FontKey, StandardFonts[]>> = {
        Helvetica: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
        Times: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
        Courier: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
      };
      const list = table[o.font];
      if (list) {
        const f = await std(list[(o.bold ? 1 : 0) + (o.italic ? 2 : 0)]);
        if (canEncode(f, text)) return { font: f, fakeItalic: false };
        // Characters the standard fonts cannot encode (Yoruba, Greek, ...) fall back to Noto Sans.
        return { font: await embedded("Noto", o.bold), fakeItalic: o.italic };
      }
      const f = await embedded(o.font, o.bold);
      if (canEncode(f, text)) return { font: f, fakeItalic: o.italic };
      return { font: await embedded("Noto", o.bold), fakeItalic: o.italic };
    },
  };
}

function wrapExistingContent(page: PDFPage, doc: PDFDocument) {
  // Isolate the page's original content in q ... Q so any graphics state it
  // leaves behind cannot shift or recolour what we draw on top.
  page.node.normalize();
  const start = doc.context.register(PDFContentStream.of(doc.context.obj({}), [pushGraphicsState()]));
  const end = doc.context.register(PDFContentStream.of(doc.context.obj({}), [popGraphicsState()]));
  page.node.wrapContentStreams(start, end);
}

function addAnnot(page: PDFPage, doc: PDFDocument, dict: Record<string, unknown>) {
  const annot = doc.context.register(doc.context.obj(dict as never));
  let annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  if (!annots) {
    annots = doc.context.obj([]);
    page.node.set(PDFName.of("Annots"), annots);
  }
  annots.push(annot);
}

function redactPdfRect(o: EditorObject, toPdf: Matrix, H: number) {
  const b = objectBounds(o);
  const rot = ((o.rotation ?? 0) * Math.PI) / 180;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const pts = [
    [b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h],
  ].map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    return apply(toPdf, cx + dx * Math.cos(rot) - dy * Math.sin(rot), H - (cy + dx * Math.sin(rot) + dy * Math.cos(rot)));
  });
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function pdfRect(toPdf: Matrix, H: number, x: number, y: number, w: number, h: number) {
  const a = apply(toPdf, x, H - y);
  const b = apply(toPdf, x + w, H - (y + h));
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

// Rotate whatever is drawn next by `deg` (clockwise on screen) about (cx, cy) in view units.
function pushRotation(page: PDFPage, deg: number, cx: number, cy: number, H: number) {
  const t = (-deg * Math.PI) / 180; // y is up in the drawing space, so clockwise is negative
  const c = Math.cos(t);
  const s = Math.sin(t);
  const X = cx;
  const Y = H - cy;
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(c, s, -s, c, X - c * X + s * Y, Y - s * X - c * Y));
}

type Ctx = {
  page: PDFPage;
  doc: PDFDocument;
  H: number;
  fonts: Fonts;
  toPdf: Matrix;
  pageRefs: PDFPage[];
  fieldNames: Set<string>;
};

async function drawText(ctx: Ctx, o: TextObj) {
  const { page, H } = ctx;
  const Y = (y: number) => H - y;
  const lh = o.lineHeight ?? 1.2;
  const m = measureTextObj(o);
  if (o.bg || o.border) {
    page.drawRectangle({
      x: o.x - TEXT_PAD,
      y: Y(o.y + m.h + TEXT_PAD),
      width: m.w + TEXT_PAD * 2,
      height: m.h + TEXT_PAD * 2,
      color: o.bg ? hexToRgb(o.bg) : undefined,
      borderColor: o.border ? hexToRgb(o.border) : undefined,
      borderWidth: o.border ? 1 : 0,
      opacity: o.opacity,
      borderOpacity: o.opacity,
    });
  }
  if (!o.text.trim()) return;
  const { font, fakeItalic } = await ctx.fonts.get(o, o.text);
  const color = hexToRgb(o.color);
  const lines = o.text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    // Width as the browser measured it, so alignment matches the screen.
    const lw = measureLine(o, line);
    const x = o.align === "center" ? o.x + (m.w - lw) / 2 : o.align === "right" ? o.x + m.w - lw : o.x;
    const baseline = o.y + baselineOffset(o.font, lh) * o.size + i * o.size * lh;
    if (fakeItalic) {
      // Slant the glyphs 12 degrees around the baseline.
      const k = 0.21;
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(1, 0, k, 1, -k * Y(baseline), 0));
    }
    page.drawText(line, { x, y: Y(baseline), size: o.size, font, color, opacity: o.opacity });
    if (fakeItalic) page.pushOperators(popGraphicsState());
    const thick = Math.max(0.5, o.size * 0.06);
    if (o.underline) {
      page.drawLine({ start: { x, y: Y(baseline + o.size * 0.12) }, end: { x: x + lw, y: Y(baseline + o.size * 0.12) }, thickness: thick, color, opacity: o.opacity });
    }
    if (o.strike) {
      page.drawLine({ start: { x, y: Y(baseline - o.size * 0.3) }, end: { x: x + lw, y: Y(baseline - o.size * 0.3) }, thickness: thick, color, opacity: o.opacity });
    }
  }
}

async function drawObject(ctx: Ctx, o: EditorObject) {
  const { page, doc, H, toPdf } = ctx;
  const Y = (y: number) => H - y;
  if (o.type === "box") {
    const color = o.fill ? hexToRgb(o.fill) : undefined;
    const borderColor = o.stroke ? hexToRgb(o.stroke) : undefined;
    const dash = dashArray(o.dash, o.strokeWidth);
    if (o.kind === "whiteout") {
      page.drawRectangle({ x: o.x, y: Y(o.y + o.h), width: o.w, height: o.h, color: color ?? rgb(1, 1, 1), opacity: o.opacity });
    } else if (o.kind === "redact") {
      page.drawRectangle({ x: o.x, y: Y(o.y + o.h), width: o.w, height: o.h, color: rgb(0, 0, 0) });
    } else if (o.kind === "highlight") {
      page.drawRectangle({ x: o.x, y: Y(o.y + o.h), width: o.w, height: o.h, color: color ?? rgb(1, 0.92, 0.23), opacity: o.opacity, blendMode: BlendMode.Multiply });
    } else if (o.kind === "rect") {
      page.drawRectangle({
        x: o.x,
        y: Y(o.y + o.h),
        width: o.w,
        height: o.h,
        color,
        borderColor,
        borderWidth: borderColor ? o.strokeWidth : 0,
        borderDashArray: dash,
        borderLineCap: o.dash === "dotted" ? 1 : undefined,
        opacity: o.opacity,
        borderOpacity: o.opacity,
      });
    } else if (o.kind === "ellipse") {
      page.drawEllipse({
        x: o.x + o.w / 2,
        y: Y(o.y + o.h / 2),
        xScale: o.w / 2,
        yScale: o.h / 2,
        color,
        borderColor,
        borderWidth: borderColor ? o.strokeWidth : 0,
        borderDashArray: dash,
        borderLineCap: o.dash === "dotted" ? 1 : undefined,
        opacity: o.opacity,
        borderOpacity: o.opacity,
      });
    } else if (o.kind === "dot") {
      page.drawEllipse({ x: o.x + o.w / 2, y: Y(o.y + o.h / 2), xScale: o.w / 2, yScale: o.h / 2, color: borderColor ?? rgb(0, 0, 0), opacity: o.opacity });
    } else if (o.kind === "check" || o.kind === "cross") {
      page.drawSvgPath(o.kind === "check" ? CHECK_PATH : CROSS_PATH, {
        x: o.x,
        y: Y(o.y),
        scale: o.w / 24,
        borderColor: borderColor ?? rgb(0, 0, 0),
        borderWidth: o.strokeWidth,
        borderOpacity: o.opacity,
        borderLineCap: 1,
      });
    } else if (o.kind === "stamp") {
      const c = borderColor ?? rgb(0.75, 0.1, 0.1);
      const bw = Math.max(1.5, o.h * 0.07);
      page.drawSvgPath(roundRectPath(o.w - bw, o.h - bw, o.h * 0.18), {
        x: o.x + bw / 2,
        y: Y(o.y + bw / 2),
        borderColor: c,
        borderWidth: bw,
        borderOpacity: o.opacity,
      });
      const label = (o.label ?? "").toUpperCase();
      const { font } = await ctx.fonts.get({ font: "Helvetica", bold: true, italic: false }, label);
      const size = Math.min(o.h * 0.5, ((o.w - o.h * 0.5) / Math.max(1, font.widthOfTextAtSize(label, 1))) * 0.95);
      const tw = font.widthOfTextAtSize(label, size);
      page.drawText(label, { x: o.x + (o.w - tw) / 2, y: Y(o.y + o.h / 2 + size * 0.35), size, font, color: c, opacity: o.opacity });
    } else if (o.kind === "note") {
      const r = pdfRect(toPdf, H, o.x, o.y, 20, 20);
      addAnnot(page, doc, {
        Type: "Annot",
        Subtype: "Text",
        Rect: r,
        Contents: PDFString.of(o.label ?? ""),
        Name: "Comment",
        C: [1, 0.85, 0.2],
        T: PDFString.of("Note"),
        Open: false,
        F: 4,
      });
    } else if (o.kind === "field-text" || o.kind === "field-check") {
      const form = doc.getForm();
      let name = (o.label || (o.kind === "field-text" ? "Text field" : "Checkbox")).trim();
      let n = 2;
      const base = name;
      while (ctx.fieldNames.has(name)) name = `${base} ${n++}`;
      ctx.fieldNames.add(name);
      const r = pdfRect(toPdf, H, o.x, o.y, o.w, o.h);
      const opts = { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1], borderColor: rgb(0.6, 0.6, 0.65), borderWidth: 1 };
      if (o.kind === "field-text") {
        const f = form.createTextField(name);
        if (o.h > 40) f.enableMultiline();
        f.addToPage(page, opts);
        f.setFontSize(0);
      } else {
        const f = form.createCheckBox(name);
        f.addToPage(page, opts);
      }
    } else if (o.kind === "link" && o.url) {
      const rect = pdfRect(toPdf, H, o.x, o.y, o.w, o.h);
      let action;
      const goto = o.url.match(/^#page=(\d+)$/);
      if (goto) {
        const target = ctx.pageRefs[parseInt(goto[1], 10) - 1];
        if (!target) return;
        action = doc.context.obj({ S: "GoTo", D: [target.ref, PDFName.of("Fit")] });
      } else {
        action = doc.context.obj({ S: "URI", URI: PDFString.of(o.url) });
      }
      addAnnot(page, doc, { Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], A: action });
    }
    return;
  }
  if (o.type === "line") {
    const color = hexToRgb(o.color);
    const opts = { thickness: o.width, color, opacity: o.opacity, lineCap: 1 as const, dashArray: dashArray(o.dash, o.width) };
    page.drawLine({ start: { x: o.x1, y: Y(o.y1) }, end: { x: o.x2, y: Y(o.y2) }, ...opts });
    if (o.kind === "arrow") {
      const ang = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
      const len = Math.max(8, o.width * 4);
      for (const s of [-1, 1]) {
        const a = ang + Math.PI + s * 0.45;
        page.drawLine({ start: { x: o.x2, y: Y(o.y2) }, end: { x: o.x2 + Math.cos(a) * len, y: Y(o.y2 + Math.sin(a) * len) }, ...opts, dashArray: undefined });
      }
    }
    return;
  }
  if (o.type === "ink") {
    if (o.points.length < 1) return;
    const pts = o.points.length === 1 ? [o.points[0], [o.points[0][0] + 0.1, o.points[0][1]]] : o.points;
    const d = pts.map((p, i) => `${i ? "L" : "M"} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(" ");
    page.drawSvgPath(d, { x: 0, y: H, borderColor: hexToRgb(o.color), borderWidth: o.width, borderOpacity: o.opacity, borderLineCap: 1 });
    return;
  }
  if (o.type === "image") {
    const bytes = dataUrlBytes(o.data);
    const img = o.data.startsWith("data:image/png") ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    page.drawImage(img, { x: o.x, y: Y(o.y + o.h), width: o.w, height: o.h, opacity: o.opacity });
    return;
  }
  if (o.type === "text") {
    if (o.cover) {
      page.drawRectangle({ x: o.cover.x, y: Y(o.cover.y + o.cover.h), width: o.cover.w, height: o.cover.h, color: hexToRgb(o.cover.color) });
    }
    await drawText(ctx, o);
  }
}

function hfLabel(template: string, n: number, total: number) {
  const date = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  return template.replace(/\{page\}/gi, String(n)).replace(/\{total\}/gi, String(total)).replace(/\{date\}/gi, date);
}

export type BuildResult = { bytes: Uint8Array; redactedPages: number };

export async function buildPdf(
  state: DocState,
  sources: Map<string, Source>,
  opts: ExportOptions,
  onProgress?: (msg: string) => void,
  ocr: Record<string, OcrWord[]> = {},
): Promise<BuildResult> {
  const primary = [...sources.values()].find((s) => !s.rasterOnly);
  const out = primary ? await PDFDocument.load(primary.bytes, { updateMetadata: false }) : await PDFDocument.create();
  const fonts = makeFonts(out);
  const fieldNames = new Set<string>();

  // 1. Form values (and optional flattening) on the primary document.
  if (primary) {
    try {
      const form = out.getForm();
      form.getFields().forEach((f) => fieldNames.add(f.getName()));
      let needsUnicode = false;
      for (const [name, value] of Object.entries(state.form)) {
        try {
          const field = form.getField(name);
          if (field instanceof PDFTextField) {
            field.setText(String(value ?? ""));
            if (/[^\x00-\xff]/.test(String(value))) needsUnicode = true;
          } else if (field instanceof PDFCheckBox) {
            if (value) field.check();
            else field.uncheck();
          } else if (field instanceof PDFRadioGroup) {
            if (value) field.select(String(value));
            else field.clear();
          } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
            if (value) field.select(String(value));
            else field.clear();
          }
        } catch {
          /* field missing or locked: skip it */
        }
      }
      if (needsUnicode) {
        const { font } = await fonts.get({ font: "Noto", bold: false, italic: false }, "");
        form.updateFieldAppearances(font);
      }
      if (opts.flattenForms && form.getFields().length) form.flatten();
    } catch {
      /* documents without a usable form */
    }
  }

  // 2. Assemble pages in the order the user arranged them.
  const order = parsePageRange(opts.pageRange, state.pages.length).map((i) => state.pages[i]);
  if (!order.length) throw new Error("No pages to export. Check the page range.");
  const originals = out.getPages();
  const usedOriginal = new Set<number>();
  const loaded = new Map<string, PDFDocument>();
  const placed: { entry: PageEntry; page: PDFPage; toView: Matrix | null }[] = [];

  for (let i = 0; i < order.length; i++) {
    const entry = order[i];
    onProgress?.(`Preparing page ${i + 1} of ${order.length}`);
    const src = entry.srcId ? sources.get(entry.srcId) : undefined;
    if (entry.kind === "pdf" && src && !src.rasterOnly) {
      let page: PDFPage;
      if (src === primary && !usedOriginal.has(entry.srcIndex!)) {
        usedOriginal.add(entry.srcIndex!);
        page = originals[entry.srcIndex!];
      } else if (src === primary) {
        [page] = await out.copyPages(out, [entry.srcIndex!]);
      } else {
        if (!loaded.has(src.id)) loaded.set(src.id, await PDFDocument.load(src.bytes, { updateMetadata: false }));
        [page] = await out.copyPages(loaded.get(src.id)!, [entry.srcIndex!]);
      }
      const pj = await src.pdf.getPage(entry.srcIndex! + 1);
      const vp = pj.getViewport({ scale: 1, rotation: entry.baseRotation });
      placed.push({ entry, page, toView: vp.transform as Matrix });
    } else {
      const page = PDFPage.create(out);
      page.setSize(entry.width, entry.height);
      if (entry.kind === "image" && entry.imageData) {
        const bytes = dataUrlBytes(entry.imageData);
        const img = entry.imageData.startsWith("data:image/png") ? await out.embedPng(bytes) : await out.embedJpg(bytes);
        page.drawImage(img, { x: 0, y: 0, width: entry.width, height: entry.height });
      } else if (entry.kind === "pdf" && src) {
        const r = await renderPageCanvas(src.pdf, entry.srcIndex!, 2, entry.baseRotation);
        const img = await out.embedJpg(await canvasToJpeg(r.canvas, 0.9));
        r.canvas.width = r.canvas.height = 0;
        page.drawImage(img, { x: 0, y: 0, width: entry.width, height: entry.height });
      }
      placed.push({ entry, page, toView: null });
    }
  }

  // Replace the page tree with the arranged pages.
  for (let i = out.getPageCount() - 1; i >= 0; i--) out.removePage(i);
  placed.forEach((p, i) => out.insertPage(i, p.page));
  const pageRefs = placed.map((p) => p.page);

  const wmImage = opts.watermarkImage
    ? opts.watermarkImage.startsWith("data:image/png")
      ? await out.embedPng(dataUrlBytes(opts.watermarkImage))
      : await out.embedJpg(dataUrlBytes(opts.watermarkImage))
    : null;

  // 3. Draw the user's objects in view space.
  const pageTotal = placed.length;
  const redactIdx: number[] = [];
  const redactRects = new Map<number, number[][]>();
  for (let i = 0; i < placed.length; i++) {
    const { entry, page, toView } = placed[i];
    onProgress?.(`Writing page ${i + 1} of ${pageTotal}`);
    const H = entry.height;
    const flip: Matrix = [1, 0, 0, -1, 0, H];
    const toPdf = toView ? multiply(invert(toView), flip) : ([1, 0, 0, 1, 0, 0] as Matrix);
    const objs = state.objects.filter((o) => o.page === entry.key);
    const redacts = objs.filter((o) => o.type === "box" && o.kind === "redact");
    if (redacts.length) {
      redactIdx.push(i);
      redactRects.set(i, redacts.map((o) => redactPdfRect(o, toPdf, H)));
    }
    const words = ocr[entry.key] ?? [];
    const hf = opts.hfPosition !== "none" && opts.hfText.trim();
    const needsDraw = objs.length > 0 || !!hf || !!opts.watermark.trim() || !!wmImage || words.length > 0;
    if (needsDraw) {
      if (toView) wrapExistingContent(page, out);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...toPdf));
      const ctx: Ctx = { page, doc: out, H, fonts, toPdf, pageRefs, fieldNames };
      // Invisible OCR text first so the scan becomes searchable and selectable.
      for (const w of words) {
        const { font } = await fonts.get({ font: "Helvetica", bold: false, italic: false }, w.text);
        const natural = font.widthOfTextAtSize(w.text, w.size);
        const size = natural > 0 ? Math.max(2, Math.min(w.size * 1.6, (w.size * w.w) / natural)) : w.size;
        page.drawText(w.text, { x: w.x, y: H - w.baseline, size, font, opacity: 0 });
      }
      for (const o of objs) {
        const rot = o.rotation ?? 0;
        if (rot) {
          const b = objectBounds(o);
          pushRotation(page, rot, b.x + b.w / 2, b.y + b.h / 2, H);
        }
        await drawObject(ctx, o);
        if (rot) page.pushOperators(popGraphicsState());
      }
      const ang = opts.watermarkAngle === "horizontal" ? 0 : (Math.atan2(H, entry.width) * 180) / Math.PI;
      if (wmImage) {
        const w = entry.width * 0.5;
        const h = (wmImage.height / wmImage.width) * w;
        pushRotation(page, -ang, entry.width / 2, H / 2, H);
        page.drawImage(wmImage, { x: (entry.width - w) / 2, y: (H - h) / 2, width: w, height: h, opacity: opts.watermarkOpacity });
        page.pushOperators(popGraphicsState());
      }
      if (opts.watermark.trim()) {
        const { font } = await fonts.get({ font: "Helvetica", bold: true, italic: false }, opts.watermark);
        const size = Math.min(entry.width, entry.height) / Math.max(4, opts.watermark.length * 0.55);
        const w = font.widthOfTextAtSize(opts.watermark, size);
        pushRotation(page, -ang, entry.width / 2, H / 2, H);
        page.drawText(opts.watermark, {
          x: entry.width / 2 - w / 2,
          y: H / 2 - size * 0.35,
          size,
          font,
          color: rgb(0.55, 0.55, 0.6),
          opacity: opts.watermarkOpacity,
        });
        page.pushOperators(popGraphicsState());
      }
      if (hf) {
        const label = hfLabel(opts.hfText, i + (opts.hfStart || 1), pageTotal + (opts.hfStart || 1) - 1);
        const { font } = await fonts.get({ font: "Helvetica", bold: false, italic: false }, label);
        const size = 10;
        const w = font.widthOfTextAtSize(label, size);
        const margin = 28;
        const [vert, horiz] = opts.hfPosition.split("-");
        const x = horiz === "left" ? margin : horiz === "center" ? entry.width / 2 - w / 2 : entry.width - margin - w;
        const y = vert === "top" ? H - margin : margin - size / 2;
        page.drawText(label, { x, y, size, font, color: rgb(0.2, 0.2, 0.25) });
      }
      page.pushOperators(popGraphicsState());
    }
    if (entry.crop) {
      const r = pdfRect(toPdf, H, entry.crop.x, entry.crop.y, entry.crop.w, entry.crop.h);
      page.setCropBox(r[0], r[1], r[2] - r[0], r[3] - r[1]);
    }
    // Pages we re-created (blank, photo, protected) already have the base rotation baked in.
    const total = (toView ? entry.baseRotation : 0) + entry.rotation;
    page.setRotation(degrees(((total % 360) + 360) % 360));
  }

  out.setProducer("abiolaonikoyi.com free PDF editor");
  out.setModificationDate(new Date());
  let bytes = await out.save({ useObjectStreams: true });

  // 4. Pages that must become images: redactions (so covered text is really gone), compression, greyscale.
  const rasterAll = opts.compress !== "none" || opts.grayscale;
  if (rasterAll || redactIdx.length) {
    const settings = ({ none: [2, 0.88], high: [2, 0.82], medium: [1.5, 0.68], low: [1.1, 0.5] } as const)[opts.compress];
    const before = bytes;
    bytes = await rasterizePages(bytes, rasterAll ? null : new Set(redactIdx), settings[0], settings[1], opts.grayscale, redactRects, onProgress);
    if (rasterAll && !redactIdx.length && !opts.grayscale && bytes.length >= before.length) bytes = before;
  }
  if (opts.pageSize !== "keep") bytes = await normalisePageSize(bytes, opts.pageSize, onProgress);
  bytes = await setMetadata(bytes, opts);
  return { bytes, redactedPages: redactIdx.length };
}

async function rasterizePages(
  bytes: Uint8Array,
  only: Set<number> | null,
  scale: number,
  quality: number,
  gray: boolean,
  redactRects: Map<number, number[][]>,
  onProgress?: (m: string) => void,
) {
  const pdfjs = await import("pdfjs-dist");
  const view = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  // Pages are swapped in place so the rest of the document (form, outline, links on other pages) survives.
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  let form: ReturnType<PDFDocument["getForm"]> | null = null;
  try {
    form = doc.getForm();
  } catch {
    form = null;
  }
  for (let i = 0; i < view.numPages; i++) {
    if (only && !only.has(i)) continue;
    onProgress?.(only ? `Redacting page ${i + 1}` : `Converting page ${i + 1} of ${view.numPages}`);
    const old = doc.getPage(i);
    // Fields stay fillable when the new image page shares the old page's coordinates
    // and no redaction touches them; the rest become part of the picture.
    const media = old.getMediaBox();
    const crop = old.getCropBox();
    const sameSpace =
      old.getRotation().angle % 360 === 0 &&
      media.x === 0 && media.y === 0 &&
      crop.x === media.x && crop.y === media.y && crop.width === media.width && crop.height === media.height;
    const covers = redactRects.get(i) ?? [];
    const keepWidgets: PDFRef[] = [];
    if (form) {
      const annots = new Set((old.node.Annots()?.asArray() ?? []).map((a) => a.toString()));
      for (const f of form.getFields()) {
        const widgets = f.acroField.getWidgets();
        const onPage = widgets.filter((w) => {
          const ref = doc.context.getObjectRef(w.dict);
          return (ref && annots.has(ref.toString())) || w.P() === old.ref;
        });
        if (!onPage.length) continue;
        const keep =
          sameSpace &&
          !onPage.some((w) => {
            const r = w.getRectangle();
            return covers.some((c) => r.x < c[2] && r.x + r.width > c[0] && r.y < c[3] && r.y + r.height > c[1]);
          });
        if (keep) {
          for (const w of onPage) {
            const ref = doc.context.getObjectRef(w.dict);
            if (ref) keepWidgets.push(ref);
          }
          continue;
        }
        try {
          form.removeField(f);
        } catch {
          /* ignore */
        }
      }
    }
    // Annotation mode 2 leaves fillable fields off the picture, since they are kept as real fields.
    const r = await renderPageCanvas(view, i, scale, undefined, keepWidgets.length ? 2 : 1);
    const img = await doc.embedJpg(await canvasToJpeg(r.canvas, quality, gray));
    r.canvas.width = r.canvas.height = 0;
    doc.removePage(i);
    const p = doc.insertPage(i, [r.width, r.height]);
    p.drawImage(img, { x: 0, y: 0, width: r.width, height: r.height });
    if (keepWidgets.length) {
      p.node.set(PDFName.of("Annots"), doc.context.obj(keepWidgets));
      for (const ref of keepWidgets) doc.context.lookup(ref, PDFDict).set(PDFName.of("P"), p.ref);
    }
  }
  await view.loadingTask.destroy();
  return doc.save({ useObjectStreams: true });
}

async function normalisePageSize(bytes: Uint8Array, size: "a4" | "letter", onProgress?: (m: string) => void) {
  const [W, H] = size === "a4" ? [595.28, 841.89] : [612, 792];
  const src = await PDFDocument.load(bytes, { updateMetadata: false });
  const outDoc = await PDFDocument.create();
  const pages = src.getPages();
  const embedded = await outDoc.embedPages(pages);
  pages.forEach((p, i) => {
    onProgress?.(`Resizing page ${i + 1} of ${pages.length}`);
    const rot = ((p.getRotation().angle % 360) + 360) % 360;
    const e = embedded[i];
    const vw = rot % 180 ? e.height : e.width;
    const vh = rot % 180 ? e.width : e.height;
    const landscape = vw > vh;
    const [pw, ph] = landscape ? [H, W] : [W, H];
    const s = Math.min(pw / vw, ph / vh);
    const ox = (pw - vw * s) / 2;
    const oy = (ph - vh * s) / 2;
    const page = outDoc.addPage([pw, ph]);
    // Draw the page the way a viewer shows it (its /Rotate is clockwise).
    const [dx, dy] = rot === 90 ? [0, e.width * s] : rot === 180 ? [e.width * s, e.height * s] : rot === 270 ? [e.height * s, 0] : [0, 0];
    page.drawPage(e, { x: ox + dx, y: oy + dy, xScale: s, yScale: s, rotate: degrees(-rot) });
  });
  return outDoc.save({ useObjectStreams: true });
}

async function setMetadata(bytes: Uint8Array, opts: ExportOptions) {
  if (!opts.title && !opts.author && !opts.subject && !opts.keywords) return bytes;
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  if (opts.title) doc.setTitle(opts.title, { showInWindowTitleBar: true });
  if (opts.author) doc.setAuthor(opts.author);
  if (opts.subject) doc.setSubject(opts.subject);
  if (opts.keywords) doc.setKeywords(opts.keywords.split(",").map((k) => k.trim()).filter(Boolean));
  doc.setProducer("abiolaonikoyi.com free PDF editor");
  return doc.save({ useObjectStreams: true });
}

export async function splitPdf(bytes: Uint8Array, every: number, baseName: string) {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const src = await PDFDocument.load(bytes, { updateMetadata: false });
  const n = src.getPageCount();
  const step = Math.max(1, Math.floor(every));
  for (let start = 0; start < n; start += step) {
    const doc = await PDFDocument.create();
    const idx = Array.from({ length: Math.min(step, n - start) }, (_, k) => start + k);
    const pages = await doc.copyPages(src, idx);
    pages.forEach((p) => doc.addPage(p));
    const label = step === 1 ? `page-${String(start + 1).padStart(3, "0")}` : `pages-${start + 1}-${start + idx.length}`;
    zip.file(`${baseName}-${label}.pdf`, await doc.save({ useObjectStreams: true }));
  }
  return zip.generateAsync({ type: "blob" });
}

export async function pdfToText(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist");
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const parts: string[] = [];
  for (let i = 0; i < doc.numPages; i++) {
    const page = await doc.getPage(i + 1);
    const tc = await page.getTextContent();
    let text = "";
    for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) {
      if (typeof it.str !== "string") continue;
      text += it.str + (it.hasEOL ? "\n" : "");
    }
    parts.push(`--- Page ${i + 1} ---\n${text.trim()}`);
  }
  await doc.loadingTask.destroy();
  return parts.join("\n\n") + "\n";
}

export async function renderPdfPageImage(bytes: Uint8Array, index: number, type: "png" | "jpeg") {
  const pdfjs = await import("pdfjs-dist");
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const r = await renderPageCanvas(doc, index, 2.5);
  const blob: Blob = await new Promise((res) => r.canvas.toBlob((b) => res(b!), type === "png" ? "image/png" : "image/jpeg", 0.92));
  r.canvas.width = r.canvas.height = 0;
  await doc.loadingTask.destroy();
  return blob;
}

export async function pdfToImagesZip(bytes: Uint8Array, baseName: string, onProgress?: (m: string) => void) {
  const pdfjs = await import("pdfjs-dist");
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  for (let i = 0; i < doc.numPages; i++) {
    onProgress?.(`Rendering image ${i + 1} of ${doc.numPages}`);
    const r = await renderPageCanvas(doc, i, 2);
    const blob: Blob = await new Promise((res) => r.canvas.toBlob((b) => res(b!), "image/png"));
    r.canvas.width = r.canvas.height = 0;
    zip.file(`${baseName}-page-${String(i + 1).padStart(3, "0")}.png`, blob);
  }
  await doc.loadingTask.destroy();
  return zip.generateAsync({ type: "blob" });
}
