// On-device text recognition for scanned pages (tesseract.js runs in a web worker;
// only the engine and language data are downloaded, the page image never leaves the browser).
import type { PDFDocumentProxy } from "pdfjs-dist";
import { renderEntry } from "./pdfdata";
import type { OcrWord, PageEntry, TextLine } from "./types";

type TWorker = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;
let workerPromise: Promise<TWorker> | null = null;

async function getWorker(onProgress?: (m: string) => void) {
  if (!workerPromise) {
    workerPromise = (async () => {
      onProgress?.("Loading the text recogniser (first time only)...");
      const T = await import("tesseract.js");
      return T.createWorker("eng");
    })();
    workerPromise.catch(() => (workerPromise = null));
  }
  return workerPromise;
}

export async function ocrPage(
  entry: PageEntry,
  pdf: PDFDocumentProxy | undefined,
  onProgress?: (m: string) => void,
): Promise<{ lines: TextLine[]; words: OcrWord[] }> {
  const worker = await getWorker(onProgress);
  const scale = 2.5;
  const canvas = document.createElement("canvas");
  await renderEntry(entry, pdf, canvas, scale);
  const res = await worker.recognize(canvas, {}, { blocks: true });
  canvas.width = canvas.height = 0;
  const lines: TextLine[] = [];
  const words: OcrWord[] = [];
  for (const block of res.data.blocks ?? []) {
    for (const para of block.paragraphs) {
      for (const line of para.lines) {
        const text = line.text.replace(/\s+$/, "");
        if (!text.trim() || line.confidence < 35) continue;
        const baseline = Math.max(line.baseline.y0, line.baseline.y1) / scale;
        const top = line.bbox.y0 / scale;
        const size = Math.max(4, ((baseline - top) / 0.74) * 1);
        lines.push({
          id: `${entry.key}:ocr${lines.length}`,
          page: entry.key,
          text,
          x: line.bbox.x0 / scale,
          baseline,
          w: (line.bbox.x1 - line.bbox.x0) / scale,
          size: Math.round(size * 2) / 2,
          font: "Helvetica",
          bold: false,
          italic: false,
        });
        for (const w of line.words) {
          if (!w.text.trim() || w.confidence < 30) continue;
          words.push({ text: w.text, x: w.bbox.x0 / scale, baseline, w: (w.bbox.x1 - w.bbox.x0) / scale, size });
        }
      }
    }
  }
  return { lines, words };
}
