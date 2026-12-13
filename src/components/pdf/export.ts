// Builds the edited PDF in the browser with pdf-lib. Nothing leaves the device.
import {
  BlendMode,
  PDFArray,
  PDFCheckBox,
  PDFContentStream,
  PDFDocument,
  PDFDropdown,
  PDFFont,
  PDFName,
  PDFOptionList,
  PDFPage,
  PDFRadioGroup,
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
import { BASELINE, LINE_HEIGHT } from "./fonts";
import type { DocState, EditorObject, ExportOptions, PageEntry, TextObj } from "./types";

export type Source = {
  id: string;
  name: string;
  bytes: Uint8Array;
  pdf: PDFDocumentProxy;
  rasterOnly: boolean; // encrypted or unreadable by pdf-lib: pages are re-drawn as images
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

async function renderPageToJpeg(pdf: PDFDocumentProxy, index: number, scale: number, quality: number, rotation?: number) {
  const page = await pdf.getPage(index + 1);
  const viewport = page.getViewport({ scale, rotation: rotation ?? page.rotate });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport, annotationMode: 1 }).promise;
  const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), "image/jpeg", quality));
  const out = new Uint8Array(await blob.arrayBuffer());
  canvas.width = canvas.height = 0;
  return { bytes: out, width: viewport.width / scale, height: viewport.height / scale };
}

function dataUrlBytes(url: string) {
  const b64 = url.slice(url.indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

type Fonts = {
  get: (o: Pick<TextObj, "font" | "bold" | "italic">, text: string) => Promise<PDFFont>;
  noto: () => Promise<PDFFont>;
};

function makeFonts(doc: PDFDocument): Fonts {
  const cache = new Map<string, PDFFont>();
  let fontkitReady = false;
  async function std(name: StandardFonts) {
    if (!cache.has(name)) cache.set(name, await doc.embedFont(name));
    return cache.get(name)!;
  }
  async function noto(bold = false) {
    const key = bold ? "noto-bold" : "noto";
    if (!cache.has(key)) {
      if (!fontkitReady) {
        const fontkit = (await import("@pdf-lib/fontkit")).default;
        doc.registerFontkit(fontkit);
        fontkitReady = true;
      }
      const res = await fetch(bold ? "/pdf-editor/fonts/NotoSans-Bold.ttf" : "/pdf-editor/fonts/NotoSans-Regular.ttf");
      cache.set(key, await doc.embedFont(await res.arrayBuffer(), { subset: false }));
    }
    return cache.get(key)!;
  }
  return {
    noto: () => noto(false),
    async get(o, text) {
      if (o.font === "Noto") return noto(o.bold);
      const table: Record<string, StandardFonts[]> = {
        Helvetica: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
        Times: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
        Courier: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
      };
      const f = await std(table[o.font][(o.bold ? 1 : 0) + (o.italic ? 2 : 0)]);
      try {
        f.encodeText(text.replace(/\n/g, ""));
        return f;
      } catch {
        // Characters the standard fonts cannot encode (Yoruba, Arabic, emoji...) fall back to Noto Sans.
        return noto(o.bold);
      }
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

async function drawObject(
  page: PDFPage,
  doc: PDFDocument,
  o: EditorObject,
  H: number,
  fonts: Fonts,
  toPdf: Matrix,
  pageRefs: Map<string, PDFPage>,
) {
  const Y = (y: number) => H - y;
  if (o.type === "box") {
    const color = o.fill ? hexToRgb(o.fill) : undefined;
    const borderColor = o.stroke ? hexToRgb(o.stroke) : undefined;
    if (o.kind === "whiteout") {
      page.drawRectangle({ x: o.x, y: Y(o.y + o.h), width: o.w, height: o.h, color: color ?? rgb(1, 1, 1), opacity: o.opacity });
    } else if (o.kind === "highlight") {
      page.drawRectangle({
        x: o.x,
        y: Y(o.y + o.h),
        width: o.w,
        height: o.h,
        color: color ?? rgb(1, 0.92, 0.23),
        opacity: o.opacity,
        blendMode: BlendMode.Multiply,
      });
    } else if (o.kind === "rect") {
      page.drawRectangle({
        x: o.x,
        y: Y(o.y + o.h),
        width: o.w,
        height: o.h,
        color,
        borderColor,
        borderWidth: borderColor ? o.strokeWidth : 0,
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
    } else if (o.kind === "link" && o.url) {
      const corners = [
        apply(toPdf, o.x, Y(o.y)),
        apply(toPdf, o.x + o.w, Y(o.y + o.h)),
      ];
      const rect = [
        Math.min(corners[0][0], corners[1][0]),
        Math.min(corners[0][1], corners[1][1]),
        Math.max(corners[0][0], corners[1][0]),
        Math.max(corners[0][1], corners[1][1]),
      ];
      let action;
      const goto = o.url.match(/^#page=(\d+)$/);
      if (goto) {
        const target = [...pageRefs.values()][parseInt(goto[1], 10) - 1];
        if (!target) return;
        action = doc.context.obj({ S: "GoTo", D: [target.ref, PDFName.of("Fit")] });
      } else {
        action = doc.context.obj({ S: "URI", URI: PDFString.of(o.url) });
      }
      const annot = doc.context.register(
        doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], A: action }),
      );
      let annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
      if (!annots) {
        annots = doc.context.obj([]);
        page.node.set(PDFName.of("Annots"), annots);
      }
      annots.push(annot);
    }
    return;
  }
  if (o.type === "line") {
    const color = hexToRgb(o.color);
    const opts = { thickness: o.width, color, opacity: o.opacity, lineCap: 1 as const };
    page.drawLine({ start: { x: o.x1, y: Y(o.y1) }, end: { x: o.x2, y: Y(o.y2) }, ...opts });
    if (o.kind === "arrow") {
      const ang = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
      const len = Math.max(8, o.width * 4);
      for (const s of [-1, 1]) {
        const a = ang + Math.PI + s * 0.45;
        page.drawLine({ start: { x: o.x2, y: Y(o.y2) }, end: { x: o.x2 + Math.cos(a) * len, y: Y(o.y2 + Math.sin(a) * len) }, ...opts });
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
    if (!o.text.trim()) return;
    const font = await fonts.get(o, o.text);
    const lines = o.text.split("\n");
    lines.forEach((line, i) => {
      if (!line) return;
      page.drawText(line, {
        x: o.x,
        y: Y(o.y + BASELINE[o.font] * o.size + i * o.size * LINE_HEIGHT),
        size: o.size,
        font,
        color: hexToRgb(o.color),
        opacity: o.opacity,
      });
    });
  }
}

export async function buildPdf(
  state: DocState,
  sources: Map<string, Source>,
  opts: ExportOptions,
  onProgress?: (msg: string) => void,
): Promise<Uint8Array> {
  const primary = [...sources.values()].find((s) => !s.rasterOnly);
  const out = primary ? await PDFDocument.load(primary.bytes, { updateMetadata: false }) : await PDFDocument.create();
  const fonts = makeFonts(out);

  // 1. Form values (and optional flattening) on the primary document.
  if (primary) {
    try {
      const form = out.getForm();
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
          } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
            if (value) field.select(String(value));
          }
        } catch {
          /* field missing or locked: skip it */
        }
      }
      if (needsUnicode) form.updateFieldAppearances(await fonts.noto());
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
        const r = await renderPageToJpeg(src.pdf, entry.srcIndex!, 2, 0.9, entry.baseRotation);
        const img = await out.embedJpg(r.bytes);
        page.drawImage(img, { x: 0, y: 0, width: entry.width, height: entry.height });
      }
      placed.push({ entry, page, toView: null });
    }
  }

  // Replace the page tree with the arranged pages.
  for (let i = out.getPageCount() - 1; i >= 0; i--) out.removePage(i);
  placed.forEach((p, i) => out.insertPage(i, p.page));
  const pageRefs = new Map<string, PDFPage>();
  placed.forEach((p, i) => pageRefs.set(`${i}`, p.page));

  // 3. Draw the user's objects in view space.
  const pageTotal = placed.length;
  for (let i = 0; i < placed.length; i++) {
    const { entry, page, toView } = placed[i];
    onProgress?.(`Writing page ${i + 1} of ${pageTotal}`);
    const H = entry.height;
    const flip: Matrix = [1, 0, 0, -1, 0, H];
    const toPdf = toView ? multiply(invert(toView), flip) : ([1, 0, 0, 1, 0, 0] as Matrix);
    const objs = state.objects.filter((o) => o.page === entry.key);
    const needsDraw = objs.length > 0 || opts.pageNumbers !== "none" || !!opts.watermark.trim();
    if (needsDraw) {
      if (toView) wrapExistingContent(page, out);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...toPdf));
      for (const o of objs) await drawObject(page, out, o, H, fonts, toPdf, pageRefs);
      if (opts.watermark.trim()) {
        const font = await fonts.get({ font: "Helvetica", bold: true, italic: false }, opts.watermark);
        const size = Math.min(entry.width, entry.height) / Math.max(4, opts.watermark.length * 0.55);
        const w = font.widthOfTextAtSize(opts.watermark, size);
        const ang = Math.atan2(H, entry.width);
        const cx = entry.width / 2;
        const cy = H / 2;
        page.drawText(opts.watermark, {
          x: cx - (Math.cos(ang) * w) / 2 + (Math.sin(ang) * size * 0.35),
          y: cy - (Math.sin(ang) * w) / 2 - (Math.cos(ang) * size * 0.35),
          size,
          font,
          color: rgb(0.55, 0.55, 0.6),
          opacity: opts.watermarkOpacity,
          rotate: degrees((ang * 180) / Math.PI),
        });
      }
      if (opts.pageNumbers !== "none") {
        const label =
          opts.pageNumberFormat === "n-of-total" ? `${i + 1} of ${pageTotal}` : opts.pageNumberFormat === "page-n" ? `Page ${i + 1}` : `${i + 1}`;
        const font = await fonts.get({ font: "Helvetica", bold: false, italic: false }, label);
        const size = 10;
        const w = font.widthOfTextAtSize(label, size);
        const margin = 28;
        const x =
          opts.pageNumbers === "bottom-center" ? entry.width / 2 - w / 2 : entry.width - margin - w;
        const y = opts.pageNumbers === "top-right" ? H - margin : margin - size / 2;
        page.drawText(label, { x, y, size, font, color: rgb(0.2, 0.2, 0.25) });
      }
      page.pushOperators(popGraphicsState());
    }
    // Pages we re-created (blank, photo, protected) already have the base rotation baked in.
    const total = (toView ? entry.baseRotation : 0) + entry.rotation;
    page.setRotation(degrees(((total % 360) + 360) % 360));
  }

  out.setProducer("abiolaonikoyi.com free PDF editor");
  out.setModificationDate(new Date());
  let bytes = await out.save({ useObjectStreams: true });

  // 4. Optional compression: re-draw every page as a JPEG (best for scans).
  if (opts.compress !== "none") {
    const settings = { high: [2, 0.82], medium: [1.5, 0.68], low: [1.1, 0.5] }[opts.compress];
    const pdfjs = await import("pdfjs-dist");
    const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    const small = await PDFDocument.create();
    for (let i = 0; i < doc.numPages; i++) {
      onProgress?.(`Compressing page ${i + 1} of ${doc.numPages}`);
      const r = await renderPageToJpeg(doc, i, settings[0], settings[1]);
      const img = await small.embedJpg(r.bytes);
      const p = small.addPage([r.width, r.height]);
      p.drawImage(img, { x: 0, y: 0, width: r.width, height: r.height });
    }
    await doc.loadingTask.destroy();
    const compressed = await small.save({ useObjectStreams: true });
    if (compressed.length < bytes.length) bytes = compressed;
  }
  return bytes;
}

export async function pdfToImagesZip(bytes: Uint8Array, baseName: string, onProgress?: (m: string) => void) {
  const pdfjs = await import("pdfjs-dist");
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  for (let i = 0; i < doc.numPages; i++) {
    onProgress?.(`Rendering image ${i + 1} of ${doc.numPages}`);
    const page = await doc.getPage(i + 1);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), "image/png"));
    zip.file(`${baseName}-page-${String(i + 1).padStart(3, "0")}.png`, blob);
  }
  await doc.loadingTask.destroy();
  return zip.generateAsync({ type: "blob" });
}
