"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BASELINE, FONT_LABEL, LINE_HEIGHT, baselineOffset, loadEditorFonts } from "./fonts";
import { buildPdf, pdfToImagesZip, pdfToText, renderPdfPageImage, splitPdf, type Source } from "./export";
import { extractFields, extractLines, getPdfJs, renderEntry, sampleColors } from "./pdfdata";
import { PageView, type Pending, type ToolStyle } from "./PageView";
import { objectBounds, translateObject, type Rect } from "./geometry";
import { SignatureModal } from "./SignatureModal";
import { Icon, type IconName } from "./icons";
import { DEFAULT_EXPORT, ExportDialog, PasswordPrompt, ShortcutsModal, formatBytes } from "./Dialogs";
import { Landing } from "./Landing";
import { clearSession, loadSession, saveSession, type SavedSession } from "./session";
import type { Dash, DocState, EditorObject, ExportOptions, FontKey, FormField, OcrWord, PageEntry, TextLine, TextObj, Tool } from "./types";

const EMPTY: DocState = { pages: [], objects: [], form: {} };
const A4 = { w: 595.28, h: 841.89 };
const SWATCHES = ["#111827", "#ffffff", "#e11d48", "#f97316", "#facc15", "#16a34a", "#0ea5e9", "#2563eb", "#7c3aed", "#6b7280"];
const HIGHLIGHTS = ["#fde047", "#86efac", "#7dd3fc", "#f9a8d4", "#fdba74"];
const STAMPS: [string, string][] = [
  ["Approved", "#15803d"],
  ["Paid", "#15803d"],
  ["Received", "#1d4ed8"],
  ["Draft", "#1d4ed8"],
  ["Copy", "#6b7280"],
  ["Confidential", "#b91c1c"],
  ["Rejected", "#b91c1c"],
  ["Void", "#b91c1c"],
];
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-400";
const STYLE_KEY = "pdfe-style";

const DEFAULT_STYLE: ToolStyle = {
  color: "#111827",
  size: 12,
  font: "Helvetica",
  bold: false,
  italic: false,
  align: "left",
  lineHeight: LINE_HEIGHT,
  stroke: "#e11d48",
  fill: null,
  strokeWidth: 2,
  highlight: "#fde047",
  ink: "#1d4ed8",
  inkWidth: 2,
  dash: "solid",
};

// The last text and pen style is remembered on this device.
function loadStyle(): ToolStyle {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STYLE_KEY) : null;
    if (raw) {
      const s = JSON.parse(raw) as Partial<ToolStyle>;
      if (s.font && !(s.font in FONT_LABEL)) delete s.font;
      return { ...DEFAULT_STYLE, ...s };
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_STYLE;
}

type MenuItem = { tool?: Tool; label: string; icon: IconName; key?: string; action?: () => void; danger?: boolean };

function readAsDataUrl(f: Blob) {
  return new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
}

// Normalise any image to a PNG/JPEG data URL no larger than `max` pixels on its long side.
async function normaliseImage(file: Blob, max = 2400): Promise<{ data: string; w: number; h: number }> {
  const url = await readAsDataUrl(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const isJpeg = /^data:image\/jpe?g/.test(url);
  const isPng = /^data:image\/png/.test(url);
  if (scale === 1 && (isJpeg || isPng)) return { data: url, w: img.naturalWidth, h: img.naturalHeight };
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return { data: isJpeg ? c.toDataURL("image/jpeg", 0.9) : c.toDataURL("image/png"), w: c.width, h: c.height };
}

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

function printBytes(bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const f = document.createElement("iframe");
  f.setAttribute("aria-hidden", "true");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
  f.src = url;
  f.onload = () => {
    try {
      f.contentWindow?.focus();
      f.contentWindow?.print();
    } catch {
      window.open(url, "_blank");
    }
    setTimeout(() => {
      f.remove();
      URL.revokeObjectURL(url);
    }, 120_000);
  };
  document.body.appendChild(f);
}

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

function safeName(n: string) {
  return (n.trim() || "document").replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "-");
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function searchRegex(q: string, matchCase: boolean, wholeWord: boolean) {
  const body = escapeRe(q);
  return new RegExp(wholeWord ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body, matchCase ? "gu" : "giu");
}

function dateText(fmt: string) {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  switch (fmt) {
    case "dmy":
      return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
    case "mdy":
      return `${p(d.getMonth() + 1)}/${p(d.getDate())}/${d.getFullYear()}`;
    case "iso":
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    case "short":
      return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    case "time":
      return `${d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
    default:
      return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  }
}

function Thumb({ entry, pdf, index, active, picked }: { entry: PageEntry; pdf?: Source["pdf"]; index: number; active: boolean; picked: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setShown(true), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!shown || !ref.current) return;
    const signal = { cancelled: false };
    renderEntry(entry, pdf, ref.current, 110 / entry.width, { signal }).catch(() => undefined);
    return () => {
      signal.cancelled = true;
    };
  }, [shown, entry, pdf]);
  return (
    <div className={`relative mx-auto grid h-[150px] w-[130px] place-items-center rounded-md ${picked ? "bg-teal-500/20 ring-2 ring-teal-300" : active ? "ring-2 ring-teal-400/70" : ""}`}>
      <canvas
        ref={ref}
        className="max-h-[140px] max-w-[120px] bg-white shadow"
        style={{ transform: entry.rotation ? `rotate(${entry.rotation}deg)` : undefined }}
        aria-label={`Page ${index + 1}`}
      />
      {entry.crop && <span className="absolute bottom-1 left-1 rounded bg-zinc-950/80 px-1 text-[9px] text-zinc-300">cropped</span>}
    </div>
  );
}

export function PdfEditor() {
  const sources = useRef(new Map<string, Source>());
  const [, setSourceVersion] = useState(0);
  const [doc, setDoc] = useState<DocState>(EMPTY);
  const docRef = useRef(doc);
  const past = useRef<DocState[]>([]);
  const future = useRef<DocState[]>([]);
  const [hist, setHist] = useState({ undo: 0, redo: 0 });
  const [dirty, setDirty] = useState(false);
  const [tool, setTool] = useState<Tool>("select");
  const [style, setStyle] = useState<ToolStyle>(loadStyle);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(zoom);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lines, setLines] = useState<Record<string, TextLine[]>>({});
  const [ocrLines, setOcrLines] = useState<Record<string, TextLine[]>>({});
  const [ocrWords, setOcrWords] = useState<Record<string, OcrWord[]>>({});
  const [fields, setFields] = useState<Record<string, FormField[]>>({});
  const [pending, setPending] = useState<Pending>(null);
  const [sigOpen, setSigOpen] = useState<null | "signature" | "initials">(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const [ctx, setCtx] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportOpts, setExportOpts] = useState<ExportOptions>(DEFAULT_EXPORT);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [hitIndex, setHitIndex] = useState(0);
  const [sidebar, setSidebar] = useState(true);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageSel, setPageSel] = useState<Set<string>>(new Set());
  const lastPagePick = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [password, setPassword] = useState<{ name: string; resolve: (p: string | null) => void; wrong: boolean } | null>(null);
  const [dragThumb, setDragThumb] = useState<number | null>(null);
  const [dropMark, setDropMark] = useState<number | null>(null);
  const [resume, setResume] = useState<SavedSession | null>(null);
  const canvases = useRef(new Map<string, HTMLCanvasElement>());
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const insertAt = useRef<number | null>(null);
  const idCounter = useRef(0);
  const clipboard = useRef<EditorObject[] | null>(null);
  const loadingLines = useRef(new Set<string>());

  useLayoutEffect(() => {
    docRef.current = doc;
    zoomRef.current = zoom;
  });

  const newId = useCallback(() => `o${Date.now().toString(36)}${(idCounter.current++).toString(36)}`, []);
  const hasDoc = doc.pages.length > 0;

  useEffect(() => {
    loadEditorFonts();
    loadSession().then((s) => s && setResume(s));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STYLE_KEY, JSON.stringify(style));
    } catch {
      /* ignore */
    }
  }, [style]);

  // ---- history ---------------------------------------------------------------
  const commit = useCallback((fn: (d: DocState) => DocState, record = true) => {
    const prev = docRef.current;
    const next = fn(prev);
    if (next === prev) return;
    if (record) {
      past.current.push(prev);
      if (past.current.length > 200) past.current.shift();
      future.current = [];
    }
    docRef.current = next;
    setDoc(next);
    setDirty(true);
    setHist({ undo: past.current.length, redo: future.current.length });
  }, []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(docRef.current);
    docRef.current = prev;
    setDoc(prev);
    setEditingId(null);
    setHist({ undo: past.current.length, redo: future.current.length });
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(docRef.current);
    docRef.current = next;
    setDoc(next);
    setEditingId(null);
    setHist({ undo: past.current.length, redo: future.current.length });
  }, []);

  // ---- loading ---------------------------------------------------------------
  const askPassword = (name: string, wrong: boolean) => new Promise<string | null>((resolve) => setPassword({ name, resolve, wrong }));

  const openPdfBytes = useCallback(async (name: string, bytes: Uint8Array, keepId?: string): Promise<{ source: Source; entries: PageEntry[] } | null> => {
    const pdfjs = await getPdfJs();
    let pw: string | undefined;
    let wrong = false;
    for (;;) {
      try {
        const pdf = await pdfjs.getDocument({ data: bytes.slice(), password: pw }).promise;
        let rasterOnly = !!pw;
        if (!rasterOnly) {
          try {
            const { PDFDocument } = await import("pdf-lib");
            await PDFDocument.load(bytes, { updateMetadata: false });
          } catch {
            rasterOnly = true;
          }
        }
        const id = keepId ?? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        const source: Source = { id, name, bytes, pdf, rasterOnly, password: pw };
        const entries: PageEntry[] = [];
        for (let i = 0; i < pdf.numPages; i++) {
          const page = await pdf.getPage(i + 1);
          const vp = page.getViewport({ scale: 1 });
          entries.push({ key: `${id}-${i}`, kind: "pdf", srcId: id, srcIndex: i, width: vp.width, height: vp.height, baseRotation: page.rotate, rotation: 0 });
        }
        return { source, entries };
      } catch (e) {
        const n = (e as { name?: string })?.name;
        if (n === "PasswordException") {
          const p = await askPassword(name, wrong);
          setPassword(null);
          if (p === null) return null;
          pw = p;
          wrong = true;
          continue;
        }
        throw e;
      }
    }
  }, []);

  const resetView = useCallback((pages: PageEntry[]) => {
    setTool("select");
    setSidebar(window.innerWidth >= 768);
    requestAnimationFrame(() => {
      const el = scroller.current;
      const maxW = Math.max(...pages.map((e) => e.width));
      if (el) setZoom(Math.max(0.4, Math.min(1.6, (el.clientWidth - 48) / maxW)));
    });
  }, []);

  const clearAll = useCallback(() => {
    sources.current.forEach((s) => s.pdf.loadingTask.destroy());
    sources.current.clear();
    past.current = [];
    future.current = [];
    setLines({});
    setOcrLines({});
    setOcrWords({});
    setFields({});
    loadingLines.current.clear();
    canvases.current.clear();
    setSelectedIds(new Set());
    setEditingId(null);
    setPageSel(new Set());
    setHist({ undo: 0, redo: 0 });
    setDirty(false);
  }, []);

  const openFiles = useCallback(
    async (files: File[], mode: "replace" | "append" | "insert", at?: number) => {
      if (!files.length) return;
      setError(null);
      setBusy("Opening...");
      try {
        const newEntries: PageEntry[] = [];
        const newSources: Source[] = [];
        let raster = false;
        for (const f of files) {
          if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
            const r = await openPdfBytes(f.name, new Uint8Array(await f.arrayBuffer()));
            if (!r) continue;
            newSources.push(r.source);
            newEntries.push(...r.entries);
            if (r.source.rasterOnly) raster = true;
          } else if (f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic)$/i.test(f.name)) {
            const img = await normaliseImage(f);
            const fit = Math.min(A4.w / img.w, A4.h / img.h, 1);
            const w = img.w * Math.max(fit, 0.75 * Math.min(1, A4.w / img.w));
            const h = (img.h / img.w) * w;
            newEntries.push({ key: newId(), kind: "image", imageData: img.data, width: w, height: h, baseRotation: 0, rotation: 0 });
          }
        }
        if (!newEntries.length) {
          if (files.length) setError("That file type is not supported. Open a PDF or an image (JPG, PNG, WebP).");
          return;
        }
        if (mode === "replace") {
          clearAll();
          const first = files[0].name.replace(/\.[^.]+$/, "");
          setExportOpts({ ...DEFAULT_EXPORT, fileName: first ? `${first}-edited` : "document" });
        }
        newSources.forEach((s) => sources.current.set(s.id, s));
        setSourceVersion((v) => v + 1);
        if (mode === "replace") {
          const next = { pages: newEntries, objects: [], form: {} };
          docRef.current = next;
          setDoc(next);
          setResume(null);
          resetView(newEntries);
        } else {
          commit((d) => {
            const pages = d.pages.slice();
            const idx = mode === "insert" && at !== undefined ? Math.max(0, Math.min(at, pages.length)) : pages.length;
            pages.splice(idx, 0, ...newEntries);
            return { ...d, pages };
          });
          setNotice(`Added ${newEntries.length} page${newEntries.length === 1 ? "" : "s"}.`);
        }
        if (raster) setNotice("This PDF is protected. You can edit it, but its pages will be saved as images (text in the original will no longer be selectable).");
      } catch (e) {
        console.error(e);
        setError("Sorry, that file could not be opened. It may be damaged or not a real PDF.");
      } finally {
        setBusy(null);
      }
    },
    [commit, openPdfBytes, newId, clearAll, resetView],
  );

  const newBlank = () => {
    const entry: PageEntry = { key: newId(), kind: "blank", width: A4.w, height: A4.h, baseRotation: 0, rotation: 0 };
    clearAll();
    const next = { pages: [entry], objects: [], form: {} };
    docRef.current = next;
    setDoc(next);
    setExportOpts({ ...DEFAULT_EXPORT, fileName: "new-document" });
    setResume(null);
    resetView([entry]);
  };

  const resumeSession = async () => {
    const s = resume;
    if (!s) return;
    setBusy("Restoring your work...");
    try {
      clearAll();
      const missing = new Set<string>();
      for (const ss of s.sources) {
        const r = await openPdfBytes(ss.name, ss.bytes, ss.id).catch(() => null);
        if (r) sources.current.set(ss.id, r.source);
        else missing.add(ss.id);
      }
      const pages = s.doc.pages.filter((p) => !(p.srcId && missing.has(p.srcId)));
      const keys = new Set(pages.map((p) => p.key));
      const next: DocState = { pages, objects: s.doc.objects.filter((o) => keys.has(o.page)), form: s.doc.form ?? {} };
      if (!pages.length) {
        setError("That saved work could not be restored.");
        return;
      }
      setSourceVersion((v) => v + 1);
      docRef.current = next;
      setDoc(next);
      setOcrLines(s.ocrLines ?? {});
      setOcrWords(s.ocrWords ?? {});
      setExportOpts({ ...DEFAULT_EXPORT, ...s.exportOpts });
      setResume(null);
      setDirty(true);
      resetView(pages);
    } finally {
      setBusy(null);
    }
  };

  // ---- autosave (this browser only) --------------------------------------------
  useEffect(() => {
    if (!hasDoc) return;
    const t = setTimeout(() => {
      saveSession({
        savedAt: Date.now(),
        fileName: exportOpts.fileName,
        doc,
        sources: [...sources.current.values()].map((s) => ({ id: s.id, name: s.name, bytes: s.bytes, rasterOnly: s.rasterOnly })),
        exportOpts: { fileName: exportOpts.fileName },
        ocrLines,
        ocrWords,
      });
    }, 1200);
    return () => clearTimeout(t);
  }, [doc, hasDoc, exportOpts.fileName, ocrLines, ocrWords]);

  // ---- text lines / form fields per page --------------------------------------
  const primaryId = useMemo(() => [...sources.current.values()].find((s) => !s.rasterOnly)?.id, [doc.pages]); // eslint-disable-line react-hooks/exhaustive-deps

  const ensurePageData = useCallback(
    async (key: string, withFields = true) => {
      if (loadingLines.current.has(key)) return;
      const entry = docRef.current.pages.find((p) => p.key === key);
      if (!entry || entry.kind !== "pdf") return;
      const src = sources.current.get(entry.srcId!);
      if (!src) return;
      loadingLines.current.add(key);
      try {
        const page = await src.pdf.getPage(entry.srcIndex! + 1);
        const l = await extractLines(page, entry);
        setLines((m) => ({ ...m, [key]: l }));
        if (withFields && !src.rasterOnly && src.id === primaryId) {
          const f = await extractFields(page, entry);
          if (f.length) setFields((m) => ({ ...m, [key]: f }));
        }
      } catch {
        loadingLines.current.delete(key);
      }
    },
    [primaryId],
  );

  const onCanvas = useCallback(
    (key: string, c: HTMLCanvasElement | null) => {
      if (c) {
        canvases.current.set(key, c);
        ensurePageData(key);
      } else canvases.current.delete(key);
    },
    [ensurePageData],
  );

  const allLines = useMemo(() => {
    const m: Record<string, TextLine[]> = { ...lines };
    for (const [k, v] of Object.entries(ocrLines)) m[k] = [...(m[k] ?? []), ...v];
    return m;
  }, [lines, ocrLines]);

  // ---- selection -----------------------------------------------------------------
  const selectedObjs = useMemo(() => doc.objects.filter((o) => selectedIds.has(o.id)), [doc.objects, selectedIds]);
  const selected = selectedObjs.length === 1 ? selectedObjs[0] : null;

  const onSelect = useCallback((id: string | null, additive?: boolean) => {
    setSelectedIds((prev) => {
      if (!id) return prev.size ? new Set() : prev;
      if (additive) {
        const n = new Set(prev);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }
      return prev.size === 1 && prev.has(id) ? prev : new Set([id]);
    });
    setMenu(null);
    setCtx(null);
  }, []);

  const onSelectMany = useCallback((ids: string[]) => {
    setSelectedIds(new Set(ids));
    setMenu(null);
  }, []);

  // ---- object operations -------------------------------------------------------
  const onCreate = useCallback(
    (o: EditorObject, edit?: boolean) => {
      commit((d) => ({ ...d, objects: [...d.objects, o] }));
      setSelectedIds(new Set([o.id]));
      if (edit) setEditingId(o.id);
    },
    [commit],
  );

  const onUpdate = useCallback(
    (id: string, patch: Partial<EditorObject>, record: boolean) => {
      commit((d) => ({ ...d, objects: d.objects.map((o) => (o.id === id ? ({ ...o, ...patch } as EditorObject) : o)) }), record);
    },
    [commit],
  );

  const onUpdateMany = useCallback(
    (patches: Record<string, Partial<EditorObject>>, record: boolean) => {
      commit((d) => ({ ...d, objects: d.objects.map((o) => (patches[o.id] ? ({ ...o, ...patches[o.id] } as EditorObject) : o)) }), record);
    },
    [commit],
  );

  const onEdit = useCallback(
    (id: string | null) => {
      setEditingId((prev) => {
        if (prev && prev !== id) {
          const o = docRef.current.objects.find((x) => x.id === prev);
          // Drop empty new text boxes when the user clicks away.
          if (o && o.type === "text" && !o.text.trim() && !o.cover) {
            commit((d) => ({ ...d, objects: d.objects.filter((x) => x.id !== prev) }), false);
          }
        }
        return id;
      });
      if (id) setSelectedIds(new Set([id]));
    },
    [commit],
  );

  const textFromLine = useCallback(
    (l: TextLine, text: string): TextObj => {
      const entry = docRef.current.pages.find((p) => p.key === l.page)!;
      const cover = { x: l.x - 1, y: l.baseline - l.size * 0.95, w: l.w + 2, h: l.size * 1.22 };
      const colors = sampleColors(canvases.current.get(l.page), entry, cover);
      const font: FontKey = /[^\x00-\xff]/.test(text) ? "Noto" : l.font;
      return {
        id: newId(),
        page: l.page,
        type: "text",
        x: l.x,
        y: l.baseline - BASELINE[font] * l.size,
        text,
        size: Math.round(l.size * 10) / 10,
        font,
        bold: l.bold,
        italic: l.italic,
        color: colors.fg,
        opacity: 1,
        lineId: l.id,
        cover: { ...cover, color: colors.bg },
      };
    },
    [newId],
  );

  const onEditLine = useCallback((l: TextLine) => onCreate(textFromLine(l, l.text), true), [onCreate, textFromLine]);

  const onFormChange = useCallback((name: string, value: string | boolean) => commit((d) => ({ ...d, form: { ...d.form, [name]: value } })), [commit]);

  const onPlaced = useCallback(() => {
    setPending(null);
    setTool("select");
  }, []);

  const deleteSelected = useCallback(() => {
    if (!selectedIds.size) return;
    commit((d) => ({ ...d, objects: d.objects.filter((o) => !selectedIds.has(o.id)) }));
    setSelectedIds(new Set());
    setEditingId(null);
  }, [commit, selectedIds]);

  const cleanCopy = useCallback(
    (o: EditorObject, page: string, dx: number, dy: number) => {
      const copy = { ...o, ...translateObject(o, dx, dy), id: newId(), page } as EditorObject;
      if (copy.type === "text") {
        delete copy.cover;
        delete copy.lineId;
        delete copy.lineIds;
      }
      return copy;
    },
    [newId],
  );

  const duplicate = useCallback(
    (objs: EditorObject[], page?: string) => {
      if (!objs.length) return;
      const copies = objs.map((o) => cleanCopy(o, page ?? o.page, 12, 12));
      commit((d) => ({ ...d, objects: [...d.objects, ...copies] }));
      setSelectedIds(new Set(copies.map((c) => c.id)));
    },
    [cleanCopy, commit],
  );

  const reorder = (where: "front" | "back") => {
    if (!selectedIds.size) return;
    commit((d) => {
      const picked = d.objects.filter((o) => selectedIds.has(o.id));
      const rest = d.objects.filter((o) => !selectedIds.has(o.id));
      return { ...d, objects: where === "front" ? [...rest, ...picked] : [...picked, ...rest] };
    });
  };

  const repeatOnAllPages = () => {
    if (!selectedObjs.length) return;
    const copies: EditorObject[] = [];
    for (const p of docRef.current.pages) {
      for (const o of selectedObjs) if (o.page !== p.key) copies.push(cleanCopy(o, p.key, 0, 0));
    }
    commit((d) => ({ ...d, objects: [...d.objects, ...copies] }));
    setNotice(`Copied to ${docRef.current.pages.length - 1} other page${docRef.current.pages.length === 2 ? "" : "s"}.`);
  };

  const updateSelectedOrStyle = (patch: Partial<ToolStyle>, objPatch?: Partial<EditorObject>, only?: (o: EditorObject) => boolean) => {
    setStyle((s) => ({ ...s, ...patch }));
    if (!objPatch || !selectedObjs.length) return;
    const patches: Record<string, Partial<EditorObject>> = {};
    for (const o of selectedObjs) if (!only || only(o)) patches[o.id] = objPatch;
    onUpdateMany(patches, true);
  };

  // ---- paragraph editing -----------------------------------------------------------
  const editedLines = useMemo(() => {
    const s = new Set<string>();
    for (const o of doc.objects) {
      if (o.type !== "text") continue;
      if (o.lineId) s.add(o.lineId);
      o.lineIds?.forEach((id) => s.add(id));
    }
    return s;
  }, [doc.objects]);

  const paragraphFor = (o: TextObj): TextLine[] | null => {
    if (!o.lineId) return null;
    const pageLines = allLines[o.page] ?? [];
    const l0 = pageLines.find((l) => l.id === o.lineId);
    if (!l0) return null;
    const mine = new Set(o.lineIds ?? [o.lineId]);
    const col = pageLines
      .filter((l) => l.x < l0.x + l0.w && l.x + l.w > l0.x && (!editedLines.has(l.id) || mine.has(l.id)))
      .sort((a, b) => a.baseline - b.baseline);
    const i = col.findIndex((l) => l.id === l0.id);
    const ok = (a: TextLine, b: TextLine) => {
      const gap = b.baseline - a.baseline;
      return Math.abs(a.size - b.size) < Math.max(0.6, a.size * 0.1) && Math.abs(a.x - b.x) < a.size * 3 && gap > a.size * 0.9 && gap < a.size * 2;
    };
    let s = i;
    let e = i;
    while (s > 0 && ok(col[s - 1], col[s])) s--;
    while (e < col.length - 1 && ok(col[e], col[e + 1])) e++;
    return e > s ? col.slice(s, e + 1) : null;
  };

  const expandParagraph = (o: TextObj) => {
    const ls = paragraphFor(o);
    if (!ls) return;
    const entry = doc.pages.find((p) => p.key === o.page)!;
    const size = o.size;
    const first = ls[0];
    const last = ls[ls.length - 1];
    const lh = Math.round(((last.baseline - first.baseline) / (ls.length - 1) / size) * 100) / 100;
    const text = ls.map((l) => (l.id === o.lineId ? o.text : l.text)).join("\n");
    const font: FontKey = /[^\x00-\xff]/.test(text) ? "Noto" : o.font;
    const x = Math.min(...ls.map((l) => l.x));
    const right = Math.max(...ls.map((l) => l.x + l.w));
    const cover = { x: x - 1, y: first.baseline - size * 0.95, w: right - x + 2, h: last.baseline + size * 0.27 - (first.baseline - size * 0.95) };
    const colors = sampleColors(canvases.current.get(o.page), entry, cover);
    onUpdate(
      o.id,
      { x, y: first.baseline - baselineOffset(font, lh) * size, text, font, lineHeight: lh, lineIds: ls.map((l) => l.id), cover: { ...cover, color: colors.bg } },
      true,
    );
    setEditingId(o.id);
  };

  // ---- pages ---------------------------------------------------------------------
  const pageOp = (i: number, op: "rotL" | "rotR" | "delete" | "dup" | "blank" | "up" | "down") => {
    commit((d) => {
      const pages = d.pages.slice();
      const e = pages[i];
      let objects = d.objects;
      if (op === "rotL" || op === "rotR") pages[i] = { ...e, rotation: (e.rotation + (op === "rotR" ? 90 : 270)) % 360 };
      if (op === "delete") {
        if (pages.length === 1) return d;
        pages.splice(i, 1);
        objects = objects.filter((o) => o.page !== e.key);
      }
      if (op === "dup") {
        const key = newId();
        pages.splice(i + 1, 0, { ...e, key });
        objects = [
          ...objects,
          ...objects
            .filter((o) => o.page === e.key)
            .map((o) => {
              const c = { ...o, id: newId(), page: key } as EditorObject;
              if (c.type === "text") {
                c.lineId = undefined;
                c.lineIds = undefined;
              }
              return c;
            }),
        ];
      }
      if (op === "blank") pages.splice(i + 1, 0, { key: newId(), kind: "blank", width: e.width || A4.w, height: e.height || A4.h, baseRotation: 0, rotation: 0 });
      if (op === "up" && i > 0) [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]];
      if (op === "down" && i < pages.length - 1) [pages[i + 1], pages[i]] = [pages[i], pages[i + 1]];
      return { ...d, pages, objects };
    });
  };

  const bulkPages = (op: "rotR" | "delete") => {
    const keys = pageSel;
    if (!keys.size) return;
    commit((d) => {
      if (op === "rotR") return { ...d, pages: d.pages.map((p) => (keys.has(p.key) ? { ...p, rotation: (p.rotation + 90) % 360 } : p)) };
      if (keys.size >= d.pages.length) return d;
      return { ...d, pages: d.pages.filter((p) => !keys.has(p.key)), objects: d.objects.filter((o) => !keys.has(o.page)) };
    });
    if (op === "delete") setPageSel(new Set());
  };

  const movePage = (from: number, to: number) => {
    if (from === to) return;
    commit((d) => {
      const pages = d.pages.slice();
      const [p] = pages.splice(from, 1);
      pages.splice(to > from ? to - 1 : to, 0, p);
      return { ...d, pages };
    });
  };

  const scrollToPage = (i: number) => {
    const key = docRef.current.pages[i]?.key;
    const el = key ? scroller.current?.querySelector(`[data-page-key="${key}"]`) : null;
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const pickPage = (i: number, e: React.MouseEvent) => {
    const key = doc.pages[i].key;
    if (e.shiftKey && lastPagePick.current !== null) {
      const [a, b] = [Math.min(lastPagePick.current, i), Math.max(lastPagePick.current, i)];
      setPageSel(new Set(doc.pages.slice(a, b + 1).map((p) => p.key)));
    } else if (e.ctrlKey || e.metaKey) {
      setPageSel((s) => {
        const n = new Set(s);
        if (n.has(key)) n.delete(key);
        else n.add(key);
        return n;
      });
      lastPagePick.current = i;
    } else {
      setPageSel(new Set([key]));
      lastPagePick.current = i;
      scrollToPage(i);
    }
  };

  const onCrop = useCallback(
    (key: string, rect: Rect | null) => {
      commit((d) => ({ ...d, pages: d.pages.map((p) => (p.key === key ? { ...p, crop: rect ?? undefined } : p)) }));
    },
    [commit],
  );

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => {
      const mid = el.getBoundingClientRect().top + el.clientHeight / 3;
      const nodes = el.querySelectorAll<HTMLElement>("[data-page-key]");
      let idx = 0;
      nodes.forEach((n, i) => {
        if (n.getBoundingClientRect().top <= mid) idx = i;
      });
      setCurrentPage(idx);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [hasDoc]);

  // Ctrl + wheel and two-finger pinch zoom
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const clamp = (z: number) => Math.max(0.25, Math.min(4, z));
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => clamp(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    };
    let pinch: { d: number; z: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const ts = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch = { d: dist(e.touches), z: zoomRef.current };
    };
    const tm = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const z = clamp((pinch.z * dist(e.touches)) / pinch.d);
      if (Math.abs(z - zoomRef.current) / zoomRef.current > 0.04) setZoom(z);
    };
    const te = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", ts, { passive: true });
    el.addEventListener("touchmove", tm, { passive: false });
    el.addEventListener("touchend", te);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", ts);
      el.removeEventListener("touchmove", tm);
      el.removeEventListener("touchend", te);
    };
  }, [hasDoc]);

  const fit = (mode: "width" | "page") => {
    const el = scroller.current;
    if (!el || !doc.pages.length) return;
    const ws = doc.pages.map((e) => (e.rotation % 180 ? e.height : e.width));
    const hs = doc.pages.map((e) => (e.rotation % 180 ? e.width : e.height));
    const zw = (el.clientWidth - 48) / Math.max(...ws);
    const zh = (el.clientHeight - 60) / Math.max(...hs);
    setZoom(Math.max(0.25, Math.min(4, mode === "width" ? zw : Math.min(zw, zh))));
  };

  // ---- placing images ------------------------------------------------------------
  const placeImageFile = async (f: Blob, role: "image" | "signature" = "image", direct = false) => {
    try {
      const img = await normaliseImage(f, 1800);
      const page = docRef.current.pages[currentPage] ?? docRef.current.pages[0];
      const maxW = (page?.width ?? A4.w) * 0.5;
      const w = Math.min(maxW, img.w * 0.75);
      const h = (img.h / img.w) * w;
      if (direct && page) {
        onCreate({ id: newId(), page: page.key, type: "image", x: (page.width - w) / 2, y: (page.height - h) / 2, w, h, data: img.data, opacity: 1, role });
        setTool("select");
      } else {
        setPending({ data: img.data, w, h, role });
      }
    } catch {
      setError("That image could not be read.");
    }
  };

  const onDropImage = useCallback(
    async (f: File, page: string, x: number, y: number) => {
      try {
        const entry = docRef.current.pages.find((p) => p.key === page);
        const img = await normaliseImage(f, 1800);
        const w = Math.min((entry?.width ?? A4.w) * 0.5, img.w * 0.75);
        const h = (img.h / img.w) * w;
        onCreate({ id: newId(), page, type: "image", x: x - w / 2, y: y - h / 2, w, h, data: img.data, opacity: 1, role: "image" });
      } catch {
        setError("That image could not be read.");
      }
    },
    [newId, onCreate],
  );

  const pickSignature = async (data: string, kind: "signature" | "initials") => {
    setSigOpen(null);
    setTool("select");
    const img = new Image();
    img.src = data;
    await img.decode().catch(() => undefined);
    const targetH = kind === "initials" ? 26 : 40;
    const w = Math.min(220, (img.naturalWidth / Math.max(1, img.naturalHeight)) * targetH);
    const h = (img.naturalHeight / Math.max(1, img.naturalWidth)) * w;
    setPending({ data, w, h, role: "signature" });
  };

  // ---- forms -----------------------------------------------------------------------
  const loadAllPageData = useCallback(
    async (withFields: boolean) => {
      for (const p of docRef.current.pages) await ensurePageData(p.key, withFields);
    },
    [ensurePageData],
  );

  const clearForm = () => {
    commit((d) => {
      const form: Record<string, string | boolean> = {};
      for (const list of Object.values(fields)) for (const f of list) form[f.name] = f.kind === "checkbox" ? false : "";
      return { ...d, form };
    });
    setNotice("Form cleared.");
  };

  const nextEmptyField = async () => {
    await loadAllPageData(true);
    setTimeout(() => {
      const els = [...(scroller.current?.querySelectorAll<HTMLElement>('[data-empty="1"]') ?? [])];
      if (!els.length) {
        setNotice("Every form field on this document is filled in.");
        return;
      }
      const active = document.activeElement;
      const next = els.find((el) => active && active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) ?? els[0];
      next.scrollIntoView({ behavior: "smooth", block: "center" });
      next.focus({ preventScroll: true });
    }, 150);
  };

  // ---- OCR -------------------------------------------------------------------------
  const runOcr = async (which: "page" | "all") => {
    const targets = which === "page" ? [doc.pages[currentPage]].filter(Boolean) : doc.pages;
    let found = 0;
    let skipped = 0;
    setError(null);
    try {
      const { ocrPage } = await import("./ocr");
      for (let i = 0; i < targets.length; i++) {
        const entry = targets[i];
        const src = entry.srcId ? sources.current.get(entry.srcId) : undefined;
        if (entry.kind === "pdf" && src) {
          const page = await src.pdf.getPage(entry.srcIndex! + 1);
          const existing = await extractLines(page, entry);
          if (existing.length >= 3) {
            skipped++;
            continue;
          }
        }
        setBusy(targets.length > 1 ? `Reading text on page ${i + 1} of ${targets.length}...` : "Reading the text on this page...");
        const r = await ocrPage(entry, src?.pdf, (m) => setBusy(m));
        found += r.lines.length;
        setOcrLines((m) => ({ ...m, [entry.key]: r.lines }));
        setOcrWords((m) => ({ ...m, [entry.key]: r.words }));
      }
      setTool("text");
      setNotice(
        found
          ? `Found ${found} line${found === 1 ? "" : "s"} of text. Click any of them to edit it. Your saved PDF will also be searchable.${skipped ? ` ${skipped} page${skipped === 1 ? " already has" : "s already have"} real text and ${skipped === 1 ? "was" : "were"} skipped.` : ""}`
          : skipped
            ? "This page already has real text, so it can be edited without OCR. Choose Text and click a line."
            : "No text was found. Try a sharper scan.",
      );
    } catch (e) {
      console.error(e);
      setError("Text recognition could not start. Check your connection the first time you use it (the recogniser is downloaded once), then try again.");
    } finally {
      setBusy(null);
    }
  };

  // ---- find & replace ------------------------------------------------------------
  useEffect(() => {
    if (findOpen) loadAllPageData(false);
  }, [findOpen, loadAllPageData]);

  type Hit = { page: string; rect: Rect; line?: TextLine; obj?: TextObj };
  const hits: Hit[] = useMemo(() => {
    if (!findOpen || !query.trim()) return [];
    const out: Hit[] = [];
    const re = searchRegex(query, matchCase, wholeWord);
    for (const p of doc.pages) {
      for (const l of allLines[p.key] ?? []) {
        if (editedLines.has(l.id)) continue;
        const cw = l.w / Math.max(1, l.text.length);
        for (const m of l.text.matchAll(re)) {
          out.push({ page: p.key, line: l, rect: { x: l.x + cw * (m.index ?? 0), y: l.baseline - l.size * 0.9, w: cw * m[0].length, h: l.size * 1.15 } });
        }
      }
      for (const o of doc.objects) {
        if (o.page !== p.key || o.type !== "text") continue;
        re.lastIndex = 0;
        if (re.test(o.text)) out.push({ page: p.key, obj: o, rect: objectBounds(o) });
      }
    }
    return out;
  }, [query, matchCase, wholeWord, findOpen, doc.pages, doc.objects, allLines, editedLines]);

  const activeHit = hits.length ? hits[Math.min(hitIndex, hits.length - 1)] : null;
  const hitsByPage = useMemo(() => {
    const m: Record<string, Rect[]> = {};
    for (const h of hits) (m[h.page] ??= []).push(h.rect);
    return m;
  }, [hits]);

  const gotoHit = (i: number) => {
    if (!hits.length) return;
    const n = ((i % hits.length) + hits.length) % hits.length;
    setHitIndex(n);
    const idx = doc.pages.findIndex((p) => p.key === hits[n].page);
    if (idx >= 0) scrollToPage(idx);
  };

  const replaceAll = () => {
    if (!hits.length || !query) return;
    const re = searchRegex(query, matchCase, wholeWord);
    const doneLines = new Set<string>();
    const created: EditorObject[] = [];
    const updatedObjs = new Map<string, string>();
    for (const h of hits) {
      if (h.line && !doneLines.has(h.line.id)) {
        doneLines.add(h.line.id);
        created.push(textFromLine(h.line, h.line.text.replace(re, replacement)));
      }
      if (h.obj) updatedObjs.set(h.obj.id, h.obj.text.replace(re, replacement));
    }
    commit((d) => ({
      ...d,
      objects: [...d.objects.map((o) => (o.type === "text" && updatedObjs.has(o.id) ? { ...o, text: updatedObjs.get(o.id)! } : o)), ...created],
    }));
    setNotice(`Replaced ${hits.length} match${hits.length === 1 ? "" : "es"}.`);
  };

  const highlightAll = () => {
    const boxes: EditorObject[] = hits.map((h) => ({ id: newId(), page: h.page, type: "box", kind: "highlight", ...h.rect, stroke: null, fill: style.highlight, strokeWidth: 0, opacity: 0.45 }));
    if (!boxes.length) return;
    commit((d) => ({ ...d, objects: [...d.objects, ...boxes] }));
    setNotice(`Highlighted ${boxes.length} match${boxes.length === 1 ? "" : "es"}.`);
  };

  // ---- export -----------------------------------------------------------------------
  const sourceSize = useMemo(() => {
    let n = 0;
    sources.current.forEach((s) => (n += s.bytes.length));
    return n;
  }, [doc.pages]); // eslint-disable-line react-hooks/exhaustive-deps

  const runExport = async (kind: "pdf" | "images" | "text" | "print", override?: Partial<ExportOptions>) => {
    setError(null);
    setEditingId(null);
    setBusy(kind === "print" ? "Preparing to print..." : "Building your PDF...");
    try {
      const opts = { ...exportOpts, ...override };
      const { bytes, redactedPages } = await buildPdf(docRef.current, sources.current, opts, (m) => setBusy(m), ocrWords);
      const name = safeName(opts.fileName);
      let msg = "";
      if (kind === "print") {
        printBytes(bytes);
      } else if (kind === "text") {
        const text = await pdfToText(bytes);
        download(new Blob([text], { type: "text/plain;charset=utf-8" }), `${name}.txt`);
        msg = `Saved ${name}.txt.`;
      } else if (kind === "images") {
        const zip = await pdfToImagesZip(bytes, name, (m) => setBusy(m));
        download(zip, `${name}-images.zip`);
        msg = `Saved ${name}-images.zip (${formatBytes(zip.size)}).`;
      } else if (opts.split !== "none") {
        setBusy("Splitting...");
        const zip = await splitPdf(bytes, opts.split === "each" ? 1 : opts.splitEvery, name);
        download(zip, `${name}-split.zip`);
        msg = `Saved ${name}-split.zip (${formatBytes(zip.size)}).`;
        setDirty(false);
      } else {
        download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${name}.pdf`);
        msg = `Saved ${name}.pdf (${formatBytes(bytes.length)}${sourceSize ? `, was ${formatBytes(sourceSize)}` : ""}).`;
        setDirty(false);
      }
      setExportOpen(false);
      if (msg) setNotice(`${msg}${redactedPages ? ` ${redactedPages} redacted page${redactedPages === 1 ? " was" : "s were"} flattened so the hidden content is gone.` : ""} It was made on your device and never uploaded.`);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error && e.message.startsWith("No pages") ? e.message : "Something went wrong while saving. Please try again, or try with compression off.");
    } finally {
      setBusy(null);
    }
  };

  const savePageImage = async (i: number, type: "png" | "jpeg") => {
    setBusy("Making the image...");
    try {
      const { bytes } = await buildPdf(docRef.current, sources.current, { ...exportOpts, pageRange: String(i + 1), split: "none", pageSize: "keep", compress: "none", grayscale: false }, undefined, ocrWords);
      const blob = await renderPdfPageImage(bytes, 0, type);
      download(blob, `${safeName(exportOpts.fileName)}-page-${i + 1}.${type === "png" ? "png" : "jpg"}`);
    } catch (e) {
      console.error(e);
      setError("That page could not be saved as an image.");
    } finally {
      setBusy(null);
    }
  };

  const extractPages = (keys: string[]) => {
    const idx = doc.pages.map((p, i) => (keys.includes(p.key) ? i + 1 : 0)).filter(Boolean);
    if (idx.length) runExport("pdf", { pageRange: idx.join(","), split: "none" });
  };

  // ---- context menus ------------------------------------------------------------------
  const objectMenu = (id: string, x: number, y: number) => {
    const o = docRef.current.objects.find((ob) => ob.id === id);
    if (!o) return;
    const objs = selectedIds.has(id) ? selectedObjs : [o];
    const items: MenuItem[] = [];
    if (o.type === "text" && objs.length === 1) items.push({ label: "Edit text", icon: "edit", action: () => onEdit(o.id) });
    if (o.type === "text" && o.lineId && objs.length === 1 && paragraphFor(o)) items.push({ label: "Edit whole paragraph", icon: "text2", action: () => expandParagraph(o) });
    items.push(
      { label: "Duplicate", icon: "copy", key: "Ctrl+D", action: () => duplicate(objs) },
      { label: "Copy", icon: "copy", key: "Ctrl+C", action: () => (clipboard.current = objs) },
      { label: "Bring to front", icon: "front", action: () => reorder("front") },
      { label: "Send to back", icon: "back", action: () => reorder("back") },
      { label: "Repeat on every page", icon: "pages", action: repeatOnAllPages },
      { label: "Delete", icon: "trash", key: "Del", danger: true, action: deleteSelected },
    );
    setCtx({ x, y, items });
  };

  const pageMenu = (i: number, x: number, y: number) => {
    const keys = pageSel.size > 1 && pageSel.has(doc.pages[i].key) ? [...pageSel] : [doc.pages[i].key];
    const items: MenuItem[] =
      keys.length > 1
        ? [
            { label: `Rotate ${keys.length} pages`, icon: "rotR", action: () => bulkPages("rotR") },
            { label: `Extract ${keys.length} pages as a PDF`, icon: "download", action: () => extractPages(keys) },
            { label: `Delete ${keys.length} pages`, icon: "trash", danger: true, action: () => bulkPages("delete") },
          ]
        : [
            { label: "Rotate left", icon: "rotL", action: () => pageOp(i, "rotL") },
            { label: "Rotate right", icon: "rotR", action: () => pageOp(i, "rotR") },
            { label: "Duplicate page", icon: "copy", action: () => pageOp(i, "dup") },
            { label: "Insert blank page after", icon: "plus", action: () => pageOp(i, "blank") },
            {
              label: "Insert PDF or images here",
              icon: "upload",
              action: () => {
                insertAt.current = i + 1;
                addInput.current?.click();
              },
            },
            { label: "Save page as PNG", icon: "image", action: () => savePageImage(i, "png") },
            { label: "Save page as JPG", icon: "image", action: () => savePageImage(i, "jpeg") },
            { label: "Extract this page as a PDF", icon: "download", action: () => extractPages(keys) },
            { label: "Delete page", icon: "trash", danger: true, action: () => pageOp(i, "delete") },
          ];
    setCtx({ x, y, items });
  };

  // ---- keyboard, paste, leave warning ---------------------------------------------------
  const keyState = useRef({ selectedObjs, currentPage, deleteSelected, duplicate, onUpdateMany, runExport });
  useLayoutEffect(() => {
    keyState.current = { selectedObjs, currentPage, deleteSelected, duplicate, onUpdateMany, runExport };
  });
  const placeImageRef = useRef(placeImageFile);
  useLayoutEffect(() => {
    placeImageRef.current = placeImageFile;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!docRef.current.pages.length) return;
      const k = keyState.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === "f") {
        e.preventDefault();
        setFindOpen(true);
        return;
      }
      if (mod && key === "s") {
        e.preventDefault();
        setEditingId(null);
        setExportOpen(true);
        return;
      }
      if (mod && key === "p") {
        e.preventDefault();
        k.runExport("print");
        return;
      }
      if (e.key === "Escape") {
        setPending(null);
        setMenu(null);
        setCtx(null);
        if (!isTyping(e.target)) {
          setSelectedIds(new Set());
          setTool("select");
        }
        return;
      }
      // Ctrl+] / Ctrl+[ change text size, also while typing in a text box.
      if (mod && (e.key === "]" || e.key === "[")) {
        e.preventDefault();
        const d = e.key === "]" ? 1 : -1;
        const texts = k.selectedObjs.filter((o): o is TextObj => o.type === "text");
        if (texts.length) {
          const patches: Record<string, Partial<EditorObject>> = {};
          texts.forEach((t) => (patches[t.id] = { size: Math.max(4, Math.min(200, t.size + d)) }));
          k.onUpdateMany(patches, true);
        } else setStyle((s) => ({ ...s, size: Math.max(4, Math.min(200, s.size + d)) }));
        return;
      }
      if (isTyping(e.target)) return;
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === "a") {
        e.preventDefault();
        const page = docRef.current.pages[k.currentPage];
        if (page) setSelectedIds(new Set(docRef.current.objects.filter((o) => o.page === page.key).map((o) => o.id)));
        setTool("select");
        return;
      }
      if (mod && key === "c" && k.selectedObjs.length) {
        clipboard.current = k.selectedObjs;
        return;
      }
      if (mod && key === "v" && clipboard.current?.length) {
        // Image paste is handled by the paste event; this pastes copied objects.
        const page = docRef.current.pages[k.currentPage];
        if (page) {
          e.preventDefault();
          k.duplicate(clipboard.current, page.key);
        }
        return;
      }
      if (mod && key === "d" && k.selectedObjs.length) {
        e.preventDefault();
        k.duplicate(k.selectedObjs);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && k.selectedObjs.length) {
        e.preventDefault();
        k.deleteSelected();
        return;
      }
      if (k.selectedObjs.length && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0;
        const dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0;
        const patches: Record<string, Partial<EditorObject>> = {};
        k.selectedObjs.forEach((o) => (patches[o.id] = translateObject(o, dx, dy)));
        k.onUpdateMany(patches, true);
        return;
      }
      if (e.key === "?") {
        setShortcutsOpen(true);
        return;
      }
      if (mod || e.altKey) return;
      const map: Record<string, Tool> = { v: "select", t: "text", w: "whiteout", x: "redact", h: "highlight", n: "note", r: "rect", e: "ellipse", l: "line", a: "arrow", p: "ink", k: "link" };
      const t = map[key];
      if (t) {
        setTool(t);
        setPending(null);
        if (t !== "select") setSelectedIds(new Set());
      }
      if (key === "s") setSigOpen("signature");
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!docRef.current.pages.length || isTyping(e.target)) return;
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
      const f = item?.getAsFile();
      if (f) {
        e.preventDefault();
        clipboard.current = null;
        placeImageRef.current(f, "image", true);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
    };
  }, [undo, redo]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  // ---- UI pieces ----------------------------------------------------------------------
  const chooseTool = (t: Tool) => {
    setTool(t);
    setPending(null);
    setMenu(null);
    setEditingId(null);
    if (t !== "select") setSelectedIds(new Set());
  };

  const toolButton = ({ t, label, icon, hint }: { t: Tool; label: string; icon: IconName; hint?: string }) => (
    <button
      type="button"
      title={hint ? `${label} (${hint})` : label}
      aria-pressed={tool === t && !pending}
      onClick={() => chooseTool(t)}
      className={`flex shrink-0 flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium transition ${FOCUS} ${
        tool === t && !pending ? "bg-teal-500/15 text-teal-300" : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
      }`}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );

  const openMenuAt = (id: string, el: HTMLElement, width = 208) => {
    // The toolbar scrolls sideways, which would clip a normal dropdown, so menus are placed on screen coordinates.
    const r = el.getBoundingClientRect();
    setMenuPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - width)), top: r.bottom + 4 });
    setMenu(menu === id ? null : id);
  };

  const menuList = (items: MenuItem[], close: () => void) =>
    items.map((it) => (
      <button
        key={it.label}
        type="button"
        role="menuitem"
        onClick={() => {
          close();
          if (it.action) it.action();
          else if (it.tool) chooseTool(it.tool);
        }}
        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${FOCUS} ${it.danger ? "text-rose-300" : it.tool && it.tool === tool ? "text-teal-300" : "text-zinc-200"} hover:bg-zinc-800`}
      >
        <Icon name={it.icon} />
        <span className="flex-1">{it.label}</span>
        {it.key && <kbd className="text-[10px] text-zinc-500">{it.key}</kbd>}
      </button>
    ));

  const menuButton = ({ id, label, icon, items, active }: { id: string; label: string; icon: IconName; items: MenuItem[]; active?: boolean }) => (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={(e) => openMenuAt(id, e.currentTarget)}
        className={`flex flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium transition ${FOCUS} ${
          active ? "bg-teal-500/15 text-teal-300" : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
        }`}
        aria-expanded={menu === id}
        aria-haspopup="menu"
      >
        <Icon name={icon} />
        <span>
          {label} <span className="text-[9px]">▾</span>
        </span>
      </button>
      {menu === id && (
        <div role="menu" aria-label={label} className="fixed z-[70] min-w-[200px] rounded-lg border border-zinc-700 bg-zinc-900 p-1 shadow-xl" style={{ left: menuPos.left, top: menuPos.top }}>
          {menuList(items, () => setMenu(null))}
        </div>
      )}
    </div>
  );

  const annotateItems: MenuItem[] = [
    { tool: "highlight", label: "Highlight", icon: "highlight", key: "H" },
    { tool: "underline", label: "Underline", icon: "underline" },
    { tool: "strike", label: "Strikethrough", icon: "strike" },
    { tool: "note", label: "Comment (sticky note)", icon: "note", key: "N" },
    { tool: "marker", label: "Highlighter pen", icon: "marker" },
    { tool: "ink", label: "Freehand draw", icon: "pen", key: "P" },
  ];
  const shapeItems: MenuItem[] = [
    { tool: "rect", label: "Rectangle", icon: "rect", key: "R" },
    { tool: "ellipse", label: "Ellipse", icon: "ellipse", key: "E" },
    { tool: "line", label: "Line", icon: "line", key: "L" },
    { tool: "arrow", label: "Arrow", icon: "arrow", key: "A" },
  ];
  const stampItems: MenuItem[] = STAMPS.map(([label, color]) => ({ label, icon: "stamp", action: () => setPending({ stamp: label, color }) }));
  const symbolItems: MenuItem[] = [
    { tool: "check", label: "Check mark", icon: "check" },
    { tool: "cross", label: "Cross", icon: "cross" },
    { tool: "dot", label: "Dot", icon: "dot" },
    ...(["long", "short", "dmy", "mdy", "iso"] as const).map((f) => ({ label: `Date: ${dateText(f)}`, icon: "calendar" as IconName, action: () => setPending({ text: dateText(f) }) })),
    { label: "Date and time", icon: "calendar", action: () => setPending({ text: dateText("time") }) },
  ];
  const signItems: MenuItem[] = [
    { label: "Add signature", icon: "sign", key: "S", action: () => setSigOpen("signature") },
    { label: "Add initials", icon: "initials", action: () => setSigOpen("initials") },
  ];
  const formItems: MenuItem[] = [
    { tool: "field-text", label: "Add a text field", icon: "field" },
    { tool: "field-check", label: "Add a checkbox", icon: "check" },
    { label: "Go to next empty field", icon: "down", action: nextEmptyField },
    { label: "Clear all answers", icon: "trash", action: clearForm },
  ];
  const moreItems: MenuItem[] = [
    { label: "Make scanned text editable (this page)", icon: "scan", action: () => runOcr("page") },
    { label: "Make scanned text editable (all pages)", icon: "scan", action: () => runOcr("all") },
    { tool: "crop", label: "Crop pages", icon: "crop" },
    { label: "Print", icon: "print", key: "Ctrl+P", action: () => runExport("print") },
    { label: "Keyboard shortcuts", icon: "keyboard", key: "?", action: () => setShortcutsOpen(true) },
  ];
  const zoomItems: MenuItem[] = [
    { label: "Fit width", icon: "pages", action: () => fit("width") },
    { label: "Fit page", icon: "pages", action: () => fit("page") },
    ...[0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((z) => ({ label: `${z * 100}%`, icon: "search" as IconName, action: () => setZoom(z) })),
  ];

  const pendingLabel = pending
    ? "text" in pending
      ? "Click on a page to place the date"
      : "stamp" in pending
        ? `Click on a page to place the ${pending.stamp.toUpperCase()} stamp`
        : "Click on a page to place it"
    : null;

  // ---- properties bar --------------------------------------------------------------------
  const swatches = ({ value, onPick, list = SWATCHES, label = "Colour" }: { value: string | null | undefined; onPick: (c: string) => void; list?: string[]; label?: string }) => (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      {list.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`${label} ${c}`}
          onClick={() => onPick(c)}
          className={`h-5 w-5 rounded-full border ${FOCUS} ${value?.toLowerCase() === c ? "border-teal-300 ring-2 ring-teal-400/60" : "border-zinc-600"}`}
          style={{ background: c }}
        />
      ))}
      <label className="relative h-5 w-5 cursor-pointer overflow-hidden rounded-full border border-zinc-600" title="Custom colour" style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}>
        <input type="color" value={value ?? "#000000"} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 opacity-0" aria-label={`Custom ${label.toLowerCase()}`} />
      </label>
    </div>
  );

  const toggle = (on: boolean, label: string, content: React.ReactNode, onClick: () => void, extra = "") => (
    <button type="button" onClick={onClick} className={`h-7 min-w-7 rounded-md px-1.5 ${FOCUS} ${extra} ${on ? "bg-teal-500 text-zinc-950" : "bg-zinc-800"}`} aria-pressed={on} title={label} aria-label={label}>
      {content}
    </button>
  );

  const texts = selectedObjs.filter((o): o is TextObj => o.type === "text");
  const t = texts[0] ?? null;
  const showText = texts.length > 0 || (tool === "text" && !selectedObjs.length);
  const onlyText = (o: EditorObject) => o.type === "text";
  const curFont = t?.font ?? style.font;
  const curSize = t?.size ?? style.size;
  const curBold = t?.bold ?? style.bold;
  const curItalic = t?.italic ?? style.italic;
  const curColor = t?.color ?? style.color;
  const curAlign = t ? (t.align ?? "left") : style.align;
  const curLh = t ? (t.lineHeight ?? LINE_HEIGHT) : style.lineHeight;

  const strokeCtx =
    (selected?.type === "box" && ["rect", "ellipse", "check", "cross", "dot"].includes(selected.kind)) ||
    selected?.type === "line" ||
    (!selectedObjs.length && ["rect", "ellipse", "line", "arrow", "underline", "strike"].includes(tool));
  const dashCtx =
    (selected?.type === "box" && ["rect", "ellipse"].includes(selected.kind)) || (selected?.type === "line" && ["line", "arrow"].includes(selected.kind)) || (!selectedObjs.length && ["rect", "ellipse", "line", "arrow"].includes(tool));
  const inkCtx = (selected?.type === "ink" && selected.opacity === 1) || (!selectedObjs.length && tool === "ink");
  const hlCtx = (selected?.type === "box" && selected.kind === "highlight") || (selected?.type === "ink" && selected.opacity < 1) || (!selectedObjs.length && (tool === "highlight" || tool === "marker"));
  const curDash: Dash = (selected?.type === "box" || selected?.type === "line" ? selected.dash : undefined) ?? (selected ? "solid" : style.dash);
  const geom = selected && selected.type !== "line" && selected.type !== "ink" ? selected : null;
  const para = t && texts.length === 1 && t.lineId ? paragraphFor(t) : null;
  const numIn = "w-14 rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-xs";

  const hint = (() => {
    if (pendingLabel || selectedObjs.length) return null;
    switch (tool) {
      case "text":
        return "Click existing text to edit it, or click anywhere to add new text.";
      case "whiteout":
        return "Drag over anything to cover it in white (or another colour once placed).";
      case "redact":
        return "Drag over anything private. It is removed for good when you save, not just covered.";
      case "link":
        return "Drag a box over the area that should open a link.";
      case "note":
        return "Click where the comment should go, then type it.";
      case "field-text":
        return "Drag a box where people should type. Give it a name once placed.";
      case "field-check":
        return "Click or drag where the checkbox should go.";
      case "highlight":
      case "underline":
      case "strike":
        return "Drag across text. It snaps to the lines.";
      default:
        return null;
    }
  })();

  const cropPage = doc.pages[currentPage];

  const propsBar = (
    <div className="flex min-h-[44px] flex-wrap items-center gap-x-4 gap-y-2 border-b border-zinc-800 bg-zinc-900/95 px-3 py-1.5 text-sm text-zinc-200" role="toolbar" aria-label="Properties">
      {pendingLabel && (
        <span className="flex items-center gap-2 rounded-md bg-teal-500/15 px-2 py-1 text-teal-200" role="status">
          {pendingLabel}
          <button type="button" className="text-xs underline" onClick={() => setPending(null)}>
            Cancel
          </button>
        </span>
      )}
      {hint && <span className="text-zinc-400">{hint}</span>}
      {tool === "crop" && (
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-zinc-400">Drag a box over the part of the page to keep.</span>
          {cropPage?.crop && (
            <>
              <button type="button" className="rounded-md bg-zinc-800 px-2 py-1 text-xs hover:bg-zinc-700" onClick={() => onCrop(cropPage.key, null)}>
                Reset this page
              </button>
              <button
                type="button"
                className="rounded-md bg-zinc-800 px-2 py-1 text-xs hover:bg-zinc-700"
                onClick={() => {
                  const c = cropPage.crop!;
                  commit((d) => ({ ...d, pages: d.pages.map((p) => ({ ...p, crop: { x: c.x, y: c.y, w: Math.min(c.w, p.width - c.x), h: Math.min(c.h, p.height - c.y) } })) }));
                }}
              >
                Use on every page
              </button>
            </>
          )}
          <button type="button" className="rounded-md bg-teal-500 px-2 py-1 text-xs font-semibold text-zinc-950" onClick={() => chooseTool("select")}>
            Done
          </button>
        </span>
      )}
      {selectedObjs.length > 1 && <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300">{selectedObjs.length} selected</span>}
      {showText && (
        <>
          <select
            value={curFont}
            onChange={(e) => updateSelectedOrStyle({ font: e.target.value as FontKey }, { font: e.target.value as FontKey }, onlyText)}
            className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm"
            aria-label="Font"
          >
            {(Object.keys(FONT_LABEL) as FontKey[]).map((f) => (
              <option key={f} value={f}>
                {FONT_LABEL[f]}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1">
            <span className="text-xs text-zinc-400">Size</span>
            <input
              type="number"
              min={4}
              max={200}
              step={0.5}
              value={curSize}
              onChange={(e) => {
                const v = Math.max(4, Math.min(200, Number(e.target.value) || 12));
                updateSelectedOrStyle({ size: v }, { size: v }, onlyText);
              }}
              className="w-16 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1"
              aria-label="Font size"
            />
          </label>
          <div className="flex gap-1">
            {toggle(curBold, "Bold", <b>B</b>, () => updateSelectedOrStyle({ bold: !curBold }, { bold: !curBold }, onlyText))}
            {toggle(curItalic, "Italic", <i>I</i>, () => updateSelectedOrStyle({ italic: !curItalic }, { italic: !curItalic }, onlyText))}
            {toggle(!!t?.underline, "Underline", <u>U</u>, () => t && updateSelectedOrStyle({}, { underline: !t.underline }, onlyText), t ? "" : "opacity-40")}
            {toggle(!!t?.strike, "Strikethrough", <s>S</s>, () => t && updateSelectedOrStyle({}, { strike: !t.strike }, onlyText), t ? "" : "opacity-40")}
          </div>
          <div className="flex gap-1" role="group" aria-label="Alignment">
            {(["left", "center", "right"] as const).map((a) => (
              <span key={a}>
                {toggle(
                  curAlign === a,
                  `Align ${a}`,
                  <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d={a === "left" ? "M1 3h12M1 7h8M1 11h10" : a === "center" ? "M1 3h12M3 7h8M2 11h10" : "M1 3h12M5 7h8M3 11h10"} />
                  </svg>,
                  () => updateSelectedOrStyle({ align: a }, { align: a }, onlyText),
                )}
              </span>
            ))}
          </div>
          <label className="flex items-center gap-1">
            <span className="text-xs text-zinc-400">Spacing</span>
            <select
              value={String(curLh)}
              onChange={(e) => updateSelectedOrStyle({ lineHeight: Number(e.target.value) }, { lineHeight: Number(e.target.value) }, onlyText)}
              className="rounded-md border border-zinc-700 bg-zinc-950 px-1 py-1 text-xs"
              aria-label="Line spacing"
            >
              {[...new Set([1, 1.15, 1.2, 1.5, 2, 2.5, curLh])]
                .sort((a, b) => a - b)
                .map((v) => (
                  <option key={v} value={v}>
                    {v === 1.2 ? "Normal" : v}
                  </option>
                ))}
            </select>
          </label>
          {swatches({ value: curColor, onPick: (c) => updateSelectedOrStyle({ color: c }, { color: c }, onlyText), label: "Text colour" })}
          {t && (
            <>
              <span className="flex items-center gap-1 text-xs text-zinc-400">
                Fill
                <button type="button" onClick={() => updateSelectedOrStyle({}, { bg: null }, onlyText)} className={`rounded border px-1 ${!t.bg ? "border-teal-400 text-teal-300" : "border-zinc-600"}`}>
                  None
                </button>
                {swatches({ list: ["#ffffff", "#fef08a", "#dbeafe", "#dcfce7", "#111827"], value: t.bg, onPick: (c) => updateSelectedOrStyle({}, { bg: c }, onlyText), label: "Text background" })}
              </span>
              <span className="flex items-center gap-1 text-xs text-zinc-400">
                Border
                <button type="button" onClick={() => updateSelectedOrStyle({}, { border: null }, onlyText)} className={`rounded border px-1 ${!t.border ? "border-teal-400 text-teal-300" : "border-zinc-600"}`}>
                  None
                </button>
                {swatches({ list: ["#111827", "#e11d48", "#2563eb"], value: t.border, onPick: (c) => updateSelectedOrStyle({}, { border: c }, onlyText), label: "Text border" })}
              </span>
            </>
          )}
          {para && t && (
            <button type="button" onClick={() => expandParagraph(t)} className="rounded-md bg-zinc-800 px-2 py-1 text-xs hover:bg-zinc-700" title="Edit every line of this paragraph as one block">
              Edit whole paragraph ({para.length} lines)
            </button>
          )}
        </>
      )}
      {strokeCtx && (
        <>
          {swatches({
            value: selected?.type === "line" ? selected.color : selected?.type === "box" ? selected.stroke : style.stroke,
            onPick: (c) => updateSelectedOrStyle({ stroke: c }, selected?.type === "line" ? { color: c } : { stroke: c }),
            label: "Line colour",
          })}
          <label className="flex items-center gap-1">
            <span className="text-xs text-zinc-400">Width</span>
            <input
              type="range"
              min={0.5}
              max={12}
              step={0.5}
              aria-label="Line width"
              value={selected?.type === "line" ? selected.width : selected?.type === "box" ? selected.strokeWidth : style.strokeWidth}
              onChange={(e) => {
                const v = Number(e.target.value);
                updateSelectedOrStyle({ strokeWidth: v }, selected?.type === "line" ? { width: v } : { strokeWidth: v });
              }}
            />
          </label>
          {dashCtx && (
            <select value={curDash} onChange={(e) => updateSelectedOrStyle({ dash: e.target.value as Dash }, { dash: e.target.value as Dash })} className="rounded-md border border-zinc-700 bg-zinc-950 px-1 py-1 text-xs" aria-label="Line style">
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          )}
          {(selected?.type === "box" ? ["rect", "ellipse"].includes(selected.kind) : ["rect", "ellipse"].includes(tool)) && (
            <span className="flex items-center gap-1.5">
              <span className="text-xs text-zinc-400">Fill</span>
              <button
                type="button"
                onClick={() => updateSelectedOrStyle({ fill: null }, { fill: null })}
                className={`rounded border px-1.5 text-xs ${(selected?.type === "box" ? selected.fill : style.fill) === null ? "border-teal-400 text-teal-300" : "border-zinc-600"}`}
              >
                None
              </button>
              {swatches({ list: ["#ffffff", "#fde68a", "#bfdbfe", "#bbf7d0", "#fecaca", "#111827"], value: selected?.type === "box" ? selected.fill : style.fill, onPick: (c) => updateSelectedOrStyle({ fill: c }, { fill: c }), label: "Fill" })}
            </span>
          )}
        </>
      )}
      {inkCtx && (
        <>
          {swatches({ value: selected?.type === "ink" ? selected.color : style.ink, onPick: (c) => updateSelectedOrStyle({ ink: c }, { color: c }), label: "Pen colour" })}
          <label className="flex items-center gap-1">
            <span className="text-xs text-zinc-400">Width</span>
            <input type="range" min={0.5} max={10} step={0.5} aria-label="Pen width" value={selected?.type === "ink" ? selected.width : style.inkWidth} onChange={(e) => updateSelectedOrStyle({ inkWidth: Number(e.target.value) }, { width: Number(e.target.value) })} />
          </label>
        </>
      )}
      {hlCtx &&
        swatches({
          list: HIGHLIGHTS,
          value: selected?.type === "box" ? selected.fill : selected?.type === "ink" ? selected.color : style.highlight,
          onPick: (c) => updateSelectedOrStyle({ highlight: c }, selected?.type === "ink" ? { color: c } : { fill: c }),
          label: "Highlight colour",
        })}
      {selected?.type === "box" && selected.kind === "whiteout" && (
        <span className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">Cover colour</span>
          {swatches({ list: ["#ffffff", "#f4f4f5", "#fef9c3", "#111827"], value: selected.fill, onPick: (c) => onUpdate(selected.id, { fill: c }, true), label: "Cover colour" })}
        </span>
      )}
      {selected?.type === "box" && selected.kind === "stamp" && (
        <>
          <input value={selected.label ?? ""} onChange={(e) => onUpdate(selected.id, { label: e.target.value }, false)} className="w-36 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm uppercase" aria-label="Stamp text" />
          {swatches({ list: ["#15803d", "#1d4ed8", "#b91c1c", "#6b7280", "#111827"], value: selected.stroke, onPick: (c) => onUpdate(selected.id, { stroke: c }, true), label: "Stamp colour" })}
        </>
      )}
      {selected?.type === "box" && (selected.kind === "field-text" || selected.kind === "field-check") && (
        <label className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">Field name</span>
          <input
            value={selected.label ?? ""}
            onChange={(e) => onUpdate(selected.id, { label: e.target.value }, false)}
            placeholder={selected.kind === "field-text" ? "e.g. Full name" : "e.g. Agree"}
            className="w-40 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1"
            aria-label="Field name"
          />
        </label>
      )}
      {selected?.type === "box" && selected.kind === "link" && (
        <label className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">Link to</span>
          <input
            autoFocus={selected.url === "https://"}
            value={selected.url ?? ""}
            onChange={(e) => onUpdate(selected.id, { url: e.target.value }, false)}
            placeholder="https://example.com or #page=2"
            className="w-64 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1"
            aria-label="Link address"
          />
        </label>
      )}
      {selected && selected.type !== "ink" && selected.type !== "text" && !(selected.type === "box" && ["whiteout", "link", "redact", "note", "field-text", "field-check"].includes(selected.kind)) && (
        <label className="flex items-center gap-1">
          <span className="text-xs text-zinc-400">Opacity</span>
          <input type="range" min={0.1} max={1} step={0.05} aria-label="Opacity" value={selected.opacity} onChange={(e) => onUpdate(selected.id, { opacity: Number(e.target.value) }, false)} />
        </label>
      )}
      {geom && (
        <span className="flex items-center gap-1 text-xs text-zinc-400" role="group" aria-label="Position and size">
          {(geom.type === "text" ? (["x", "y"] as const) : (["x", "y", "w", "h"] as const)).map((k) => (
            <label key={k} className="flex items-center gap-0.5">
              {k.toUpperCase()}
              <input
                type="number"
                className={numIn}
                aria-label={k.toUpperCase()}
                value={Math.round((geom as unknown as Record<string, number>)[k])}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && (k === "x" || k === "y" || v > 0)) onUpdate(geom.id, { [k]: v } as Partial<EditorObject>, true);
                }}
              />
            </label>
          ))}
          <label className="flex items-center gap-0.5" title="Rotation in degrees">
            ↻
            <input type="number" className={numIn} aria-label="Rotation" value={Math.round(geom.rotation ?? 0)} onChange={(e) => onUpdate(geom.id, { rotation: Number(e.target.value) || 0 }, true)} />
          </label>
        </span>
      )}
      {selectedObjs.length > 0 && (
        <div className="ml-auto flex items-center gap-1">
          {selected?.type === "text" && editingId !== selected.id && (
            <button type="button" onClick={() => onEdit(selected.id)} className="rounded-md px-2 py-1 text-xs hover:bg-zinc-800">
              Edit text
            </button>
          )}
          <button type="button" onClick={() => reorder("front")} className="rounded-md p-1 hover:bg-zinc-800" title="Bring to front" aria-label="Bring to front">
            <Icon name="front" size={16} />
          </button>
          <button type="button" onClick={() => reorder("back")} className="rounded-md p-1 hover:bg-zinc-800" title="Send to back" aria-label="Send to back">
            <Icon name="back" size={16} />
          </button>
          {doc.pages.length > 1 && (
            <button type="button" onClick={repeatOnAllPages} className="rounded-md px-2 py-1 text-xs hover:bg-zinc-800" title="Put a copy on every page">
              Every page
            </button>
          )}
          <button type="button" onClick={() => duplicate(selectedObjs)} className="rounded-md px-2 py-1 text-xs hover:bg-zinc-800" title="Duplicate (Ctrl+D)">
            Duplicate
          </button>
          <button type="button" onClick={deleteSelected} className="rounded-md px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/15" title="Delete (Del)">
            Delete
          </button>
        </div>
      )}
    </div>
  );

  const hiddenInputs = (
    <>
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          openFiles([...(e.target.files ?? [])], "replace");
          e.target.value = "";
        }}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          openFiles([...(e.target.files ?? [])], hasDoc ? "append" : "replace");
          e.target.value = "";
        }}
      />
      {password && <PasswordPrompt name={password.name} wrong={password.wrong} onSubmit={(p) => password.resolve(p)} onCancel={() => password.resolve(null)} />}
    </>
  );

  // ---- landing ---------------------------------------------------------------------------
  if (!hasDoc) {
    return (
      <div
        className="min-h-screen bg-[#05060a] text-zinc-100"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          openFiles([...e.dataTransfer.files], "replace");
        }}
      >
        <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
          <Link href="/" className="text-sm font-medium text-zinc-400 hover:text-white">
            ← abiolaonikoyi.com
          </Link>
          <span className="rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-300">Free forever. No sign-up.</span>
        </header>
        <Landing
          busy={busy}
          error={error}
          dragOver={dragOver}
          resume={resume ? { name: resume.fileName || resume.sources[0]?.name || "Untitled", savedAt: resume.savedAt, pages: resume.doc.pages.length } : null}
          onOpen={() => fileInput.current?.click()}
          onBlank={newBlank}
          onPhotos={() => {
            if (fileInput.current) {
              fileInput.current.accept = "image/*";
              fileInput.current.click();
              fileInput.current.accept = "application/pdf,.pdf,image/*";
            }
          }}
          onCamera={() => cameraInput.current?.click()}
          onResume={resumeSession}
          onDiscard={() => {
            clearSession();
            setResume(null);
          }}
        />
        {hiddenInputs}
      </div>
    );
  }

  // ---- editor --------------------------------------------------------------------------
  const pageList = doc.pages;
  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-zinc-950 text-zinc-100"
      onClick={() => {
        if (menu) setMenu(null);
        if (ctx) setCtx(null);
      }}
    >
      {/* Top bar */}
      <div className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-900 px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => setSidebar((s) => !s)} className={`rounded-md p-2 text-zinc-300 hover:bg-zinc-800 ${FOCUS}`} title="Pages panel" aria-label="Toggle pages panel" aria-expanded={sidebar}>
          <Icon name="pages" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]" role="toolbar" aria-label="Tools">
          {toolButton({ t: "select", label: "Select", icon: "cursor", hint: "V" })}
          {toolButton({ t: "text", label: "Text", icon: "text", hint: "T" })}
          {menuButton({ id: "sign", label: "Sign", icon: "sign", items: signItems })}
          <button
            type="button"
            onClick={() => imageInput.current?.click()}
            className={`flex shrink-0 flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white ${FOCUS}`}
            title="Add image"
          >
            <Icon name="image" />
            <span>Image</span>
          </button>
          {toolButton({ t: "whiteout", label: "Whiteout", icon: "whiteout", hint: "W" })}
          {toolButton({ t: "redact", label: "Redact", icon: "redact", hint: "X" })}
          {menuButton({ id: "annotate", label: "Annotate", icon: "highlight", items: annotateItems, active: annotateItems.some((i) => i.tool === tool) })}
          {menuButton({ id: "shapes", label: "Shapes", icon: "rect", items: shapeItems, active: shapeItems.some((i) => i.tool === tool) })}
          {menuButton({ id: "stamps", label: "Stamps", icon: "stamp", items: stampItems, active: !!pending && "stamp" in pending })}
          {menuButton({ id: "symbols", label: "Symbols", icon: "check", items: symbolItems, active: ["check", "cross", "dot"].includes(tool) })}
          {menuButton({ id: "forms", label: "Forms", icon: "form", items: formItems, active: tool === "field-text" || tool === "field-check" })}
          {toolButton({ t: "link", label: "Link", icon: "link", hint: "K" })}
          {menuButton({ id: "more", label: "More", icon: "more", items: moreItems, active: tool === "crop" })}
          <span className="mx-1 h-8 w-px shrink-0 bg-zinc-800" />
          <button type="button" onClick={undo} disabled={!hist.undo} className={`shrink-0 rounded-md p-2 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 ${FOCUS}`} title="Undo (Ctrl+Z)" aria-label="Undo">
            <Icon name="undo" />
          </button>
          <button type="button" onClick={redo} disabled={!hist.redo} className={`shrink-0 rounded-md p-2 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 ${FOCUS}`} title="Redo (Ctrl+Y)" aria-label="Redo">
            <Icon name="redo" />
          </button>
          <button
            type="button"
            onClick={() => setFindOpen((f) => !f)}
            className={`shrink-0 rounded-md p-2 hover:bg-zinc-800 ${FOCUS} ${findOpen ? "text-teal-300" : "text-zinc-300"}`}
            title="Find and replace (Ctrl+F)"
            aria-label="Find and replace"
            aria-pressed={findOpen}
          >
            <Icon name="search" />
          </button>
        </div>
        <label className="hidden min-w-0 items-center gap-1 xl:flex" title={dirty ? "You have changes that are not downloaded yet (they are autosaved in this browser)" : "All changes downloaded"}>
          <span className={`h-2 w-2 shrink-0 rounded-full ${dirty ? "bg-amber-400" : "bg-zinc-600"}`} aria-hidden="true" data-dirty={dirty ? "1" : "0"} />
          <input
            value={exportOpts.fileName}
            onChange={(e) => setExportOpts((o) => ({ ...o, fileName: e.target.value }))}
            className="w-40 truncate rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm text-zinc-200 hover:border-zinc-700 focus:border-teal-400 focus:outline-none"
            aria-label={`File name${dirty ? " (unsaved changes)" : ""}`}
          />
        </label>
        <div className="hidden items-center gap-1 md:flex">
          <span className="flex items-center gap-1 text-xs text-zinc-400">
            <input
              key={`${currentPage}-${pageList.length}`}
              type="number"
              min={1}
              max={pageList.length}
              defaultValue={currentPage + 1}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const n = Number((e.target as HTMLInputElement).value);
                  if (n >= 1 && n <= pageList.length) scrollToPage(n - 1);
                }
              }}
              className="w-11 rounded-md border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-center text-zinc-200"
              aria-label="Go to page"
            />
            / {pageList.length}
          </span>
          <button type="button" onClick={() => setZoom((z) => Math.max(0.25, z / 1.2))} className={`rounded-md px-2 py-1 text-zinc-300 hover:bg-zinc-800 ${FOCUS}`} aria-label="Zoom out">
            −
          </button>
          <div className="relative">
            <button type="button" onClick={(e) => openMenuAt("zoom", e.currentTarget, 160)} className={`w-14 rounded-md py-1 text-xs text-zinc-300 hover:bg-zinc-800 ${FOCUS}`} title="Zoom presets" aria-haspopup="menu" aria-expanded={menu === "zoom"}>
              {Math.round(zoom * 100)}%
            </button>
            {menu === "zoom" && (
              <div role="menu" aria-label="Zoom" className="fixed z-[70] min-w-[150px] rounded-lg border border-zinc-700 bg-zinc-900 p-1 shadow-xl" style={{ left: menuPos.left, top: menuPos.top }}>
                {menuList(zoomItems, () => setMenu(null))}
              </div>
            )}
          </div>
          <button type="button" onClick={() => setZoom((z) => Math.min(4, z * 1.2))} className={`rounded-md px-2 py-1 text-zinc-300 hover:bg-zinc-800 ${FOCUS}`} aria-label="Zoom in">
            +
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setExportOpen(true);
          }}
          className={`flex shrink-0 items-center gap-1.5 rounded-lg bg-teal-500 px-3 py-2 text-sm font-semibold text-zinc-950 hover:bg-teal-400 ${FOCUS}`}
        >
          <Icon name="download" />
          <span className="hidden sm:inline">Apply changes</span>
          <span className="sm:hidden">Save</span>
        </button>
      </div>
      <div onClick={(e) => e.stopPropagation()}>{propsBar}</div>

      {findOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-900 px-3 py-2 text-sm" onClick={(e) => e.stopPropagation()} role="search">
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHitIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") gotoHit(hitIndex + (e.shiftKey ? -1 : 1));
              if (e.key === "Escape") setFindOpen(false);
            }}
            placeholder="Find"
            aria-label="Find"
            className="w-48 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1"
          />
          <input value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder="Replace with" aria-label="Replace with" className="w-48 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1" />
          <label className="flex items-center gap-1 text-xs text-zinc-400">
            <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Match case
          </label>
          <label className="flex items-center gap-1 text-xs text-zinc-400">
            <input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> Whole words
          </label>
          <span className="text-xs text-zinc-400" aria-live="polite">
            {query ? `${hits.length ? Math.min(hitIndex, hits.length - 1) + 1 : 0} of ${hits.length}` : ""}
          </span>
          <button type="button" onClick={() => gotoHit(hitIndex - 1)} className="rounded-md px-2 py-1 hover:bg-zinc-800" aria-label="Previous match">
            ↑
          </button>
          <button type="button" onClick={() => gotoHit(hitIndex + 1)} className="rounded-md px-2 py-1 hover:bg-zinc-800" aria-label="Next match">
            ↓
          </button>
          <button type="button" disabled={!hits.length} onClick={replaceAll} className="rounded-md bg-zinc-800 px-2 py-1 hover:bg-zinc-700 disabled:opacity-40">
            Replace all
          </button>
          <button type="button" disabled={!hits.length} onClick={highlightAll} className="rounded-md bg-zinc-800 px-2 py-1 hover:bg-zinc-700 disabled:opacity-40">
            Highlight all
          </button>
          <button type="button" onClick={() => setFindOpen(false)} className="ml-auto rounded-md px-2 py-1 text-zinc-400 hover:text-white" aria-label="Close find">
            ✕
          </button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        {sidebar && (
          <aside className="absolute inset-y-0 left-0 z-30 flex w-[168px] flex-col border-r border-zinc-800 bg-zinc-900 sm:static" onClick={(e) => e.stopPropagation()} aria-label="Pages">
            {pageSel.size > 1 && (
              <div className="space-y-1 border-b border-zinc-800 p-2 text-xs">
                <div className="flex items-center justify-between text-zinc-300">
                  <span>{pageSel.size} pages</span>
                  <button type="button" onClick={() => setPageSel(new Set())} className="text-zinc-500 hover:text-white">
                    Clear
                  </button>
                </div>
                <div className="flex gap-1">
                  <button type="button" onClick={() => bulkPages("rotR")} className="flex-1 rounded bg-zinc-800 py-1 hover:bg-zinc-700" title="Rotate selected pages">
                    Rotate
                  </button>
                  <button type="button" onClick={() => extractPages([...pageSel])} className="flex-1 rounded bg-zinc-800 py-1 hover:bg-zinc-700" title="Download only these pages">
                    Extract
                  </button>
                  <button type="button" onClick={() => bulkPages("delete")} disabled={pageSel.size >= pageList.length} className="flex-1 rounded bg-zinc-800 py-1 text-rose-300 hover:bg-rose-500/20 disabled:opacity-30">
                    Delete
                  </button>
                </div>
              </div>
            )}
            <div className="flex-1 space-y-3 overflow-y-auto p-2">
              {pageList.map((entry, i) => {
                const src = entry.srcId ? sources.current.get(entry.srcId) : undefined;
                return (
                  <div
                    key={entry.key}
                    draggable
                    data-thumb={i}
                    onDragStart={(e) => {
                      setDragThumb(i);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      setDragThumb(null);
                      setDropMark(null);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      setDropMark(i + (e.clientY > r.top + r.height / 2 ? 1 : 0));
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      const at = i + (e.clientY > r.top + r.height / 2 ? 1 : 0);
                      const files = [...e.dataTransfer.files];
                      if (files.length) openFiles(files, "insert", at);
                      else if (dragThumb !== null) movePage(dragThumb, at);
                      setDragThumb(null);
                      setDropMark(null);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      pageMenu(i, e.clientX, e.clientY);
                    }}
                    className={`group relative cursor-pointer rounded-lg p-1 ${FOCUS} ${dragThumb === i ? "opacity-40" : ""} hover:bg-zinc-800/70`}
                    onClick={(e) => pickPage(i, e)}
                    role="button"
                    tabIndex={0}
                    aria-label={`Page ${i + 1}${pageSel.size > 1 && pageSel.has(entry.key) ? ", selected" : ""}`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") scrollToPage(i);
                    }}
                  >
                    {dropMark === i && <div className="absolute -top-2 left-1 right-1 h-1 rounded bg-teal-400" />}
                    {dropMark === i + 1 && i === pageList.length - 1 && <div className="absolute -bottom-2 left-1 right-1 h-1 rounded bg-teal-400" />}
                    <Thumb entry={entry} pdf={src?.pdf} index={i} active={i === currentPage} picked={pageSel.size > 1 && pageSel.has(entry.key)} />
                    <div className="mt-1 text-center text-xs text-zinc-400">{i + 1}</div>
                    <div className="absolute right-1 top-1 hidden flex-col gap-1 group-focus-within:flex group-hover:flex" onClick={(e) => e.stopPropagation()}>
                      {(
                        [
                          ["rotL", "rotL", "Rotate left"],
                          ["rotR", "rotR", "Rotate right"],
                          ["dup", "copy", "Duplicate page"],
                          ["blank", "plus", "Insert blank page after"],
                          ["delete", "trash", "Delete page"],
                        ] as const
                      ).map(([op, icon, label]) => (
                        <button
                          key={op}
                          type="button"
                          title={label}
                          aria-label={`${label}, page ${i + 1}`}
                          disabled={op === "delete" && pageList.length === 1}
                          onClick={() => pageOp(i, op)}
                          className={`grid h-6 w-6 place-items-center rounded bg-zinc-950/90 text-zinc-200 shadow hover:bg-teal-500 hover:text-zinc-950 disabled:opacity-30 ${op === "delete" ? "hover:bg-rose-500" : ""}`}
                        >
                          <Icon name={icon} size={13} />
                        </button>
                      ))}
                      <button
                        type="button"
                        title="More page actions"
                        aria-label={`More actions, page ${i + 1}`}
                        onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          pageMenu(i, r.right, r.bottom);
                        }}
                        className="grid h-6 w-6 place-items-center rounded bg-zinc-950/90 text-zinc-200 shadow hover:bg-teal-500 hover:text-zinc-950"
                      >
                        <Icon name="more" size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="space-y-1 border-t border-zinc-800 p-2">
              <p className="px-1 text-[10px] leading-4 text-zinc-500">Ctrl or Shift click to pick several pages. Right click for more.</p>
              <button
                type="button"
                onClick={() => {
                  insertAt.current = null;
                  addInput.current?.click();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-zinc-800 px-2 py-1.5 text-xs hover:bg-zinc-700"
              >
                <Icon name="plus" size={14} /> Add PDF or images
              </button>
              <button type="button" onClick={() => cameraInput.current?.click()} className="flex w-full items-center justify-center gap-1.5 rounded-md bg-zinc-800 px-2 py-1.5 text-xs hover:bg-zinc-700">
                <Icon name="camera" size={14} /> Scan with camera
              </button>
              <button
                type="button"
                onClick={() => {
                  if (dirty && !window.confirm("Open a different file? Changes you have not downloaded will be lost.")) return;
                  fileInput.current?.click();
                }}
                className="w-full rounded-md px-2 py-1 text-xs text-zinc-400 hover:text-white"
              >
                Open another file
              </button>
            </div>
          </aside>
        )}

        <div
          ref={scroller}
          className="min-w-0 flex-1 overflow-auto bg-zinc-800/60"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const files = [...e.dataTransfer.files];
            if (files.length) openFiles(files, "append");
          }}
        >
          <div className="flex min-w-max flex-col items-center gap-6 px-6 py-6">
            {pageList.map((entry, i) => {
              const src = entry.srcId ? sources.current.get(entry.srcId) : undefined;
              return (
                <div key={entry.key} className="flex flex-col items-center gap-1">
                  <PageView
                    entry={entry}
                    index={i}
                    zoom={zoom}
                    tool={tool}
                    pdf={src?.pdf}
                    objects={doc.objects.filter((o) => o.page === entry.key)}
                    selectedIds={selectedIds}
                    editingId={editingId}
                    lines={allLines[entry.key]}
                    fields={fields[entry.key]}
                    formValues={doc.form}
                    editedLines={editedLines}
                    hits={hitsByPage[entry.key]}
                    activeHit={activeHit?.page === entry.key ? activeHit.rect : null}
                    style={style}
                    pending={pending}
                    cropping={tool === "crop"}
                    newId={newId}
                    onCanvas={onCanvas}
                    onCreate={onCreate}
                    onUpdate={onUpdate}
                    onUpdateMany={onUpdateMany}
                    onSelect={onSelect}
                    onSelectMany={onSelectMany}
                    onEdit={onEdit}
                    onEditLine={onEditLine}
                    onFormChange={onFormChange}
                    onPlaced={onPlaced}
                    onContextMenu={objectMenu}
                    onDropImage={onDropImage}
                    onCrop={onCrop}
                  />
                  <span className="text-xs text-zinc-500">
                    Page {i + 1} of {pageList.length}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <input
        ref={addInput}
        type="file"
        accept="application/pdf,.pdf,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const at = insertAt.current;
          openFiles([...(e.target.files ?? [])], at === null ? "append" : "insert", at ?? undefined);
          insertAt.current = null;
          e.target.value = "";
        }}
      />
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) placeImageFile(f);
          e.target.value = "";
        }}
      />
      {hiddenInputs}

      {ctx && (
        <div
          role="menu"
          aria-label="Actions"
          className="fixed z-[75] min-w-[210px] rounded-lg border border-zinc-700 bg-zinc-900 p-1 shadow-xl"
          style={{ left: Math.max(8, Math.min(ctx.x, window.innerWidth - 220)), top: Math.max(8, Math.min(ctx.y, window.innerHeight - ctx.items.length * 34 - 12)) }}
          onClick={(e) => e.stopPropagation()}
        >
          {menuList(ctx.items, () => setCtx(null))}
        </div>
      )}

      {sigOpen && (
        <SignatureModal
          title={sigOpen === "initials" ? "Add your initials" : "Add your signature"}
          initials={sigOpen === "initials"}
          onClose={() => setSigOpen(null)}
          onPick={(d) => pickSignature(d, sigOpen)}
        />
      )}

      {exportOpen && (
        <ExportDialog
          opts={exportOpts}
          setOpts={setExportOpts}
          pageCount={pageList.length}
          hasForms={Object.keys(fields).length > 0 || doc.objects.some((o) => o.type === "box" && o.kind.startsWith("field"))}
          hasRedactions={doc.objects.some((o) => o.type === "box" && o.kind === "redact")}
          originalSize={sourceSize}
          busy={!!busy}
          onClose={() => setExportOpen(false)}
          onRun={(k) => runExport(k)}
        />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}

      {busy && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/50">
          <div className="flex items-center gap-3 rounded-xl bg-zinc-900 px-5 py-4 text-sm shadow-2xl" role="status">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-400 border-t-transparent" />
            {busy}
          </div>
        </div>
      )}

      {(error || notice) && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-[95] w-[min(92vw,560px)] -translate-x-1/2">
          <div className={`pointer-events-auto flex items-start gap-3 rounded-lg px-4 py-3 text-sm shadow-2xl ${error ? "bg-rose-950 text-rose-100" : "bg-zinc-900 text-zinc-100 ring-1 ring-teal-500/40"}`} role={error ? "alert" : "status"}>
            <span className="flex-1">{error ?? notice}</span>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
              }}
              className="text-zinc-400 hover:text-white"
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
