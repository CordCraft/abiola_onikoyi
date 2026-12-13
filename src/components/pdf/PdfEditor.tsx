"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BASELINE, FONT_LABEL, loadEditorFonts } from "./fonts";
import { buildPdf, pdfToImagesZip, type Source } from "./export";
import { extractFields, extractLines, getPdfJs, renderEntry, sampleColors } from "./pdfdata";
import { PageView, objectBounds, translateObject, type Pending, type ToolStyle } from "./PageView";
import { SignatureModal } from "./SignatureModal";
import { Icon, type IconName } from "./icons";
import type { DocState, EditorObject, ExportOptions, FontKey, FormField, PageEntry, TextLine, TextObj, Tool } from "./types";

const EMPTY: DocState = { pages: [], objects: [], form: {} };
const A4 = { w: 595.28, h: 841.89 };
const SWATCHES = ["#111827", "#ffffff", "#e11d48", "#f97316", "#facc15", "#16a34a", "#0ea5e9", "#2563eb", "#7c3aed", "#6b7280"];
const HIGHLIGHTS = ["#fde047", "#86efac", "#7dd3fc", "#f9a8d4", "#fdba74"];

const DEFAULT_STYLE: ToolStyle = {
  color: "#111827",
  size: 12,
  font: "Helvetica",
  bold: false,
  italic: false,
  stroke: "#e11d48",
  fill: null,
  strokeWidth: 2,
  highlight: "#fde047",
  ink: "#1d4ed8",
  inkWidth: 2,
};

const DEFAULT_EXPORT: ExportOptions = {
  fileName: "document",
  pageRange: "",
  flattenForms: false,
  pageNumbers: "none",
  pageNumberFormat: "n",
  watermark: "",
  watermarkOpacity: 0.18,
  compress: "none",
};

type MenuItem = { tool?: Tool; label: string; icon: IconName; key?: string; action?: () => void };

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

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

function Thumb({ entry, pdf, index, active }: { entry: PageEntry; pdf?: Source["pdf"]; index: number; active: boolean }) {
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
    renderEntry(entry, pdf, ref.current, 110 / entry.width).catch(() => undefined);
    return () => {
      signal.cancelled = true;
    };
  }, [shown, entry, pdf]);
  return (
    <div className={`relative mx-auto grid h-[150px] w-[130px] place-items-center rounded-md ${active ? "ring-2 ring-teal-400" : ""}`}>
      <canvas
        ref={ref}
        className="max-h-[140px] max-w-[120px] bg-white shadow"
        style={{ transform: entry.rotation ? `rotate(${entry.rotation}deg)` : undefined }}
        aria-label={`Page ${index + 1}`}
      />
    </div>
  );
}

export function PdfEditor() {
  const sources = useRef(new Map<string, Source>());
  const [, setSourceVersion] = useState(0);
  const [doc, setDoc] = useState<DocState>(EMPTY);
  const docRef = useRef(doc);
  docRef.current = doc;
  const past = useRef<DocState[]>([]);
  const future = useRef<DocState[]>([]);
  const [hist, setHist] = useState({ undo: 0, redo: 0 });
  const [tool, setTool] = useState<Tool>("select");
  const [style, setStyle] = useState<ToolStyle>(DEFAULT_STYLE);
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lines, setLines] = useState<Record<string, TextLine[]>>({});
  const [fields, setFields] = useState<Record<string, FormField[]>>({});
  const [pending, setPending] = useState<Pending>(null);
  const [sigOpen, setSigOpen] = useState<null | "signature" | "initials">(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportOpts, setExportOpts] = useState<ExportOptions>(DEFAULT_EXPORT);
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [hitIndex, setHitIndex] = useState(0);
  const [sidebar, setSidebar] = useState(true);
  const [currentPage, setCurrentPage] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [password, setPassword] = useState<{ name: string; resolve: (p: string | null) => void; wrong: boolean } | null>(null);
  const [dragThumb, setDragThumb] = useState<number | null>(null);
  const canvases = useRef(new Map<string, HTMLCanvasElement>());
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const idCounter = useRef(0);
  const clipboard = useRef<EditorObject | null>(null);
  const loadingLines = useRef(new Set<string>());

  const newId = useCallback(() => `o${Date.now().toString(36)}${(idCounter.current++).toString(36)}`, []);
  const hasDoc = doc.pages.length > 0;

  useEffect(() => {
    loadEditorFonts();
  }, []);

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

  const loadPdf = useCallback(async (file: File): Promise<{ source: Source; entries: PageEntry[] } | null> => {
    const pdfjs = await getPdfJs();
    const bytes = new Uint8Array(await file.arrayBuffer());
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
        const id = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        const source: Source = { id, name: file.name, bytes, pdf, rasterOnly };
        const entries: PageEntry[] = [];
        for (let i = 0; i < pdf.numPages; i++) {
          const page = await pdf.getPage(i + 1);
          const vp = page.getViewport({ scale: 1 });
          entries.push({ key: `${id}-${i}`, kind: "pdf", srcId: id, srcIndex: i, width: vp.width, height: vp.height, baseRotation: page.rotate, rotation: 0 });
        }
        return { source, entries };
      } catch (e) {
        const name = (e as { name?: string })?.name;
        if (name === "PasswordException") {
          const p = await askPassword(file.name, wrong);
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

  const openFiles = useCallback(
    async (files: File[], mode: "replace" | "append") => {
      if (!files.length) return;
      setError(null);
      setBusy("Opening...");
      try {
        const newEntries: PageEntry[] = [];
        const newSources: Source[] = [];
        let raster = false;
        for (const f of files) {
          if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
            const r = await loadPdf(f);
            if (!r) continue;
            newSources.push(r.source);
            newEntries.push(...r.entries);
            if (r.source.rasterOnly) raster = true;
          } else if (f.type.startsWith("image/")) {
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
          sources.current.forEach((s) => s.pdf.loadingTask.destroy());
          sources.current.clear();
          past.current = [];
          future.current = [];
          setLines({});
          setFields({});
          canvases.current.clear();
          setSelectedId(null);
          setEditingId(null);
          const first = files[0].name.replace(/\.[^.]+$/, "");
          setExportOpts((o) => ({ ...o, fileName: first ? `${first}-edited` : "document" }));
        }
        newSources.forEach((s) => sources.current.set(s.id, s));
        setSourceVersion((v) => v + 1);
        if (mode === "replace") {
          const next = { pages: newEntries, objects: [], form: {} };
          docRef.current = next;
          setDoc(next);
          setHist({ undo: 0, redo: 0 });
          setTool("select");
          const wide = window.innerWidth >= 768;
          setSidebar(wide);
          requestAnimationFrame(() => {
            const el = scroller.current;
            const maxW = Math.max(...newEntries.map((e) => e.width));
            if (el) setZoom(Math.max(0.4, Math.min(1.6, (el.clientWidth - 48) / maxW)));
          });
        } else {
          commit((d) => ({ ...d, pages: [...d.pages, ...newEntries] }));
        }
        if (raster)
          setNotice(
            "This PDF is protected. You can edit it, but its pages will be saved as images (text in the original will no longer be selectable).",
          );
      } catch (e) {
        console.error(e);
        setError("Sorry, that file could not be opened. It may be damaged or not a real PDF.");
      } finally {
        setBusy(null);
      }
    },
    [commit, loadPdf, newId],
  );

  const newBlank = () => {
    const entry: PageEntry = { key: newId(), kind: "blank", width: A4.w, height: A4.h, baseRotation: 0, rotation: 0 };
    sources.current.clear();
    past.current = [];
    future.current = [];
    const next = { pages: [entry], objects: [], form: {} };
    docRef.current = next;
    setDoc(next);
    setHist({ undo: 0, redo: 0 });
    setExportOpts((o) => ({ ...o, fileName: "new-document" }));
    setSidebar(window.innerWidth >= 768);
    requestAnimationFrame(() => {
      const el = scroller.current;
      if (el) setZoom(Math.max(0.4, Math.min(1.4, (el.clientWidth - 48) / A4.w)));
    });
  };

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

  const onVisible = useCallback(() => undefined, []);

  // ---- object operations -------------------------------------------------------
  const onCreate = useCallback(
    (o: EditorObject, edit?: boolean) => {
      commit((d) => ({ ...d, objects: [...d.objects, o] }));
      setSelectedId(o.id);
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
      if (id) setSelectedId(id);
    },
    [commit],
  );

  const onEditLine = useCallback(
    (l: TextLine) => {
      const entry = docRef.current.pages.find((p) => p.key === l.page)!;
      const cover = { x: l.x - 1, y: l.baseline - l.size * 0.95, w: l.w + 2, h: l.size * 1.22 };
      const colors = sampleColors(canvases.current.get(l.page), entry, cover);
      const font: FontKey = /[^\x00-\xff]/.test(l.text) ? "Noto" : l.font;
      const o: TextObj = {
        id: newId(),
        page: l.page,
        type: "text",
        x: l.x,
        y: l.baseline - BASELINE[font] * l.size,
        text: l.text,
        size: Math.round(l.size * 10) / 10,
        font,
        bold: l.bold,
        italic: l.italic,
        color: colors.fg,
        opacity: 1,
        lineId: l.id,
        cover: { ...cover, color: colors.bg },
      };
      onCreate(o, true);
    },
    [newId, onCreate],
  );

  const onFormChange = useCallback(
    (name: string, value: string | boolean) => {
      commit((d) => ({ ...d, form: { ...d.form, [name]: value } }));
    },
    [commit],
  );

  const onSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    setMenu(null);
  }, []);

  const onPlaced = useCallback(() => {
    setPending(null);
    setTool("select");
  }, []);

  const selected = doc.objects.find((o) => o.id === selectedId) ?? null;

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    commit((d) => ({ ...d, objects: d.objects.filter((o) => o.id !== selectedId) }));
    setSelectedId(null);
    setEditingId(null);
  }, [commit, selectedId]);

  const duplicate = useCallback(
    (o: EditorObject, page?: string) => {
      const copy = { ...o, ...translateObject(o, 12, 12), id: newId(), page: page ?? o.page } as EditorObject;
      if (copy.type === "text") {
        delete copy.cover;
        delete copy.lineId;
      }
      onCreate(copy);
    },
    [newId, onCreate],
  );

  const updateSelectedOrStyle = (patch: Partial<ToolStyle>, objPatch?: Partial<EditorObject>) => {
    setStyle((s) => ({ ...s, ...patch }));
    if (selected && objPatch) onUpdate(selected.id, objPatch, true);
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
          ...objects.filter((o) => o.page === e.key).map((o) => {
            const c = { ...o, id: newId(), page: key } as EditorObject;
            if (c.type === "text" && c.lineId) c.lineId = undefined;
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

  // Ctrl + wheel zoom
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => Math.max(0.25, Math.min(4, z * (e.deltaY < 0 ? 1.1 : 1 / 1.1))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [hasDoc]);

  const fitWidth = () => {
    const el = scroller.current;
    if (!el || !doc.pages.length) return;
    const maxW = Math.max(...doc.pages.map((e) => (e.rotation % 180 ? e.height : e.width)));
    setZoom(Math.max(0.25, Math.min(4, (el.clientWidth - 48) / maxW)));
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

  // ---- find & replace ------------------------------------------------------------
  const editedLines = useMemo(() => {
    const s = new Set<string>();
    for (const o of doc.objects) if (o.type === "text" && o.lineId) s.add(o.lineId);
    return s;
  }, [doc.objects]);

  const loadAllLines = useCallback(async () => {
    for (const p of docRef.current.pages) await ensurePageData(p.key, false);
  }, [ensurePageData]);

  useEffect(() => {
    if (findOpen) loadAllLines();
  }, [findOpen, loadAllLines]);

  type Hit = { page: string; rect: { x: number; y: number; w: number; h: number }; line?: TextLine; obj?: TextObj };
  const hits: Hit[] = useMemo(() => {
    const q = query;
    if (!findOpen || !q.trim()) return [];
    const out: Hit[] = [];
    const norm = (s: string) => (matchCase ? s : s.toLowerCase());
    const nq = norm(q);
    for (const p of doc.pages) {
      for (const l of lines[p.key] ?? []) {
        if (editedLines.has(l.id)) continue;
        const t = norm(l.text);
        let i = t.indexOf(nq);
        while (i >= 0) {
          const cw = l.w / Math.max(1, l.text.length);
          out.push({ page: p.key, line: l, rect: { x: l.x + cw * i, y: l.baseline - l.size * 0.9, w: cw * q.length, h: l.size * 1.15 } });
          i = t.indexOf(nq, i + nq.length);
        }
      }
      for (const o of doc.objects) {
        if (o.page !== p.key || o.type !== "text") continue;
        if (norm(o.text).includes(nq)) out.push({ page: p.key, obj: o, rect: objectBounds(o) });
      }
    }
    return out;
  }, [query, matchCase, findOpen, doc.pages, doc.objects, lines, editedLines]);

  const activeHit = hits.length ? hits[Math.min(hitIndex, hits.length - 1)] : null;
  const hitsByPage = useMemo(() => {
    const m: Record<string, Hit["rect"][]> = {};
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
    const flags = matchCase ? "g" : "gi";
    const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags);
    const doneLines = new Set<string>();
    const created: EditorObject[] = [];
    const updatedObjs = new Map<string, string>();
    for (const h of hits) {
      if (h.line && !doneLines.has(h.line.id)) {
        doneLines.add(h.line.id);
        const l = h.line;
        const entry = doc.pages.find((p) => p.key === l.page)!;
        const cover = { x: l.x - 1, y: l.baseline - l.size * 0.95, w: l.w + 2, h: l.size * 1.22 };
        const colors = sampleColors(canvases.current.get(l.page), entry, cover);
        const text = l.text.replace(re, replacement);
        const font: FontKey = /[^\x00-\xff]/.test(text) ? "Noto" : l.font;
        created.push({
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
        });
      }
      if (h.obj) updatedObjs.set(h.obj.id, h.obj.text.replace(re, replacement));
    }
    commit((d) => ({
      ...d,
      objects: [...d.objects.map((o) => (o.type === "text" && updatedObjs.has(o.id) ? { ...o, text: updatedObjs.get(o.id)! } : o)), ...created],
    }));
    setNotice(`Replaced ${hits.length} match${hits.length === 1 ? "" : "es"}.`);
  };

  // ---- export -----------------------------------------------------------------------
  const runExport = async (kind: "pdf" | "images") => {
    setError(null);
    setEditingId(null);
    setBusy("Building your PDF...");
    try {
      const bytes = await buildPdf(docRef.current, sources.current, exportOpts, (m) => setBusy(m));
      const name = (exportOpts.fileName.trim() || "document").replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "-");
      if (kind === "pdf") {
        download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${name}.pdf`);
      } else {
        const zip = await pdfToImagesZip(bytes, name, (m) => setBusy(m));
        download(zip, `${name}-images.zip`);
      }
      setExportOpen(false);
      setNotice("Done. Your file has downloaded. It was made on your device and never uploaded.");
    } catch (e) {
      console.error(e);
      setError(e instanceof Error && e.message.startsWith("No pages") ? e.message : "Something went wrong while saving. Please try again, or try with compression off.");
    } finally {
      setBusy(null);
    }
  };

  // ---- keyboard, paste, leave warning ---------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!docRef.current.pages.length) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
        return;
      }
      if (isTyping(e.target)) return;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      const sel = docRef.current.objects.find((o) => o.id === selectedId);
      if (mod && e.key.toLowerCase() === "c" && sel) {
        clipboard.current = sel;
        return;
      }
      if (mod && e.key.toLowerCase() === "v" && clipboard.current) {
        // Image paste is handled by the paste event; this pastes a copied object.
        const page = docRef.current.pages[currentPage];
        if (page) {
          e.preventDefault();
          duplicate(clipboard.current, page.key);
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "d" && sel) {
        e.preventDefault();
        duplicate(sel);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if (e.key === "Escape") {
        setPending(null);
        setSelectedId(null);
        setMenu(null);
        setTool("select");
        return;
      }
      if (sel && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0;
        const dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0;
        onUpdate(sel.id, translateObject(sel, dx, dy), true);
        return;
      }
      if (mod || e.altKey) return;
      const map: Record<string, Tool> = { v: "select", t: "text", w: "whiteout", h: "highlight", r: "rect", e: "ellipse", l: "line", a: "arrow", p: "ink", k: "link" };
      const t = map[e.key.toLowerCase()];
      if (t) {
        setTool(t);
        setPending(null);
      }
      if (e.key.toLowerCase() === "s") setSigOpen("signature");
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!docRef.current.pages.length || isTyping(e.target)) return;
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
      const f = item?.getAsFile();
      if (f) {
        e.preventDefault();
        clipboard.current = null;
        placeImageFile(f, "image", true);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, currentPage, undo, redo, deleteSelected, duplicate, onUpdate]);

  useEffect(() => {
    if (!hist.undo) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hist.undo]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice]);

  // ---- UI pieces ----------------------------------------------------------------------
  const chooseTool = (t: Tool) => {
    setTool(t);
    setPending(null);
    setMenu(null);
    setEditingId(null);
    if (t !== "select") setSelectedId(null);
  };

  const toolButton = ({ t, label, icon, hint }: { t: Tool; label: string; icon: IconName; hint?: string }) => (
    <button
      type="button"
      title={hint ? `${label} (${hint})` : label}
      onClick={() => chooseTool(t)}
      className={`flex shrink-0 flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium transition ${
        tool === t && !pending ? "bg-teal-500/15 text-teal-300" : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
      }`}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );

  const menuButton = ({ id, label, icon, items, active }: { id: string; label: string; icon: IconName; items: MenuItem[]; active?: boolean }) => (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={(e) => {
          // The toolbar scrolls sideways, which would clip a normal dropdown, so the menu is placed on screen coordinates.
          const r = e.currentTarget.getBoundingClientRect();
          setMenuPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 208)), top: r.bottom + 4 });
          setMenu(menu === id ? null : id);
        }}
        className={`flex flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium transition ${
          active ? "bg-teal-500/15 text-teal-300" : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
        }`}
        aria-expanded={menu === id}
      >
        <Icon name={icon} />
        <span>
          {label} <span className="text-[9px]">▾</span>
        </span>
      </button>
      {menu === id && (
        <div
          className="fixed z-[70] min-w-[200px] rounded-lg border border-zinc-700 bg-zinc-900 p-1 shadow-xl"
          style={{ left: menuPos.left, top: menuPos.top }}
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              onClick={() => {
                setMenu(null);
                if (it.action) it.action();
                else if (it.tool) chooseTool(it.tool);
              }}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${it.tool === tool ? "text-teal-300" : "text-zinc-200"} hover:bg-zinc-800`}
            >
              <Icon name={it.icon} />
              <span className="flex-1">{it.label}</span>
              {it.key && <kbd className="text-[10px] text-zinc-500">{it.key}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const annotateItems: MenuItem[] = [
    { tool: "highlight", label: "Highlight", icon: "highlight", key: "H" },
    { tool: "underline", label: "Underline", icon: "underline" },
    { tool: "strike", label: "Strikethrough", icon: "strike" },
    { tool: "marker", label: "Highlighter pen", icon: "marker" },
    { tool: "ink", label: "Freehand draw", icon: "pen", key: "P" },
  ];
  const shapeItems: MenuItem[] = [
    { tool: "rect", label: "Rectangle", icon: "rect", key: "R" },
    { tool: "ellipse", label: "Ellipse", icon: "ellipse", key: "E" },
    { tool: "line", label: "Line", icon: "line", key: "L" },
    { tool: "arrow", label: "Arrow", icon: "arrow", key: "A" },
  ];
  const today = () => new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const symbolItems: MenuItem[] = [
    { tool: "check", label: "Check mark", icon: "check" },
    { tool: "cross", label: "Cross", icon: "cross" },
    { tool: "dot", label: "Dot", icon: "dot" },
    { label: "Today's date", icon: "calendar", action: () => setPending({ text: today() }) },
  ];
  const signItems: MenuItem[] = [
    { label: "Add signature", icon: "sign", key: "S", action: () => setSigOpen("signature") },
    { label: "Add initials", icon: "initials", action: () => setSigOpen("initials") },
  ];

  const pendingLabel = pending ? ("text" in pending ? "Click on a page to place the date" : "Click on a page to place it") : null;

  // ---- properties bar --------------------------------------------------------------------
  const swatches = ({ value, onPick, list = SWATCHES }: { value: string | null; onPick: (c: string) => void; list?: string[] }) => (
    <div className="flex items-center gap-1">
      {list.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Colour ${c}`}
          onClick={() => onPick(c)}
          className={`h-5 w-5 rounded-full border ${value?.toLowerCase() === c ? "border-teal-300 ring-2 ring-teal-400/60" : "border-zinc-600"}`}
          style={{ background: c }}
        />
      ))}
      <label className="relative h-5 w-5 cursor-pointer overflow-hidden rounded-full border border-zinc-600" title="Custom colour" style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}>
        <input type="color" value={value ?? "#000000"} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 opacity-0" />
      </label>
    </div>
  );

  const textCtx = selected?.type === "text" ? selected : tool === "text" ? null : undefined;
  const showText = textCtx !== undefined;
  const t = selected?.type === "text" ? selected : null;
  const curFont = t?.font ?? style.font;
  const curSize = t?.size ?? style.size;
  const curBold = t?.bold ?? style.bold;
  const curItalic = t?.italic ?? style.italic;
  const curColor = t?.color ?? style.color;

  const strokeCtx =
    (selected?.type === "box" && ["rect", "ellipse", "check", "cross", "dot"].includes(selected.kind)) ||
    (selected?.type === "line") ||
    (!selected && ["rect", "ellipse", "line", "arrow", "underline", "strike"].includes(tool));
  const inkCtx = (selected?.type === "ink" && selected.opacity === 1) || (!selected && tool === "ink");
  const hlCtx =
    (selected?.type === "box" && selected.kind === "highlight") ||
    (selected?.type === "ink" && selected.opacity < 1) ||
    (!selected && (tool === "highlight" || tool === "marker"));

  const propsBar = (
    <div className="flex min-h-[44px] flex-wrap items-center gap-x-4 gap-y-2 border-b border-zinc-800 bg-zinc-900/95 px-3 py-1.5 text-sm text-zinc-200">
      {pendingLabel && (
        <span className="flex items-center gap-2 rounded-md bg-teal-500/15 px-2 py-1 text-teal-200">
          {pendingLabel}
          <button type="button" className="text-xs underline" onClick={() => setPending(null)}>
            Cancel
          </button>
        </span>
      )}
      {!pendingLabel && tool === "text" && !selected && (
        <span className="text-zinc-400">Click existing text to edit it, or click anywhere to add new text.</span>
      )}
      {!pendingLabel && tool === "whiteout" && <span className="text-zinc-400">Drag over anything to cover it in white (or another colour once placed).</span>}
      {!pendingLabel && tool === "link" && !selected && <span className="text-zinc-400">Drag a box over the area that should open a link.</span>}
      {!pendingLabel && (tool === "highlight" || tool === "underline" || tool === "strike") && !selected && (
        <span className="text-zinc-400">Drag across text. It snaps to the lines.</span>
      )}
      {showText && (
        <>
          <select
            value={curFont}
            onChange={(e) => updateSelectedOrStyle({ font: e.target.value as FontKey }, { font: e.target.value as FontKey })}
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
                updateSelectedOrStyle({ size: v }, { size: v });
              }}
              className="w-16 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1"
            />
          </label>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => updateSelectedOrStyle({ bold: !curBold }, { bold: !curBold })}
              className={`h-7 w-7 rounded-md font-bold ${curBold ? "bg-teal-500 text-zinc-950" : "bg-zinc-800"}`}
              aria-pressed={curBold}
              title="Bold"
            >
              B
            </button>
            <button
              type="button"
              onClick={() => updateSelectedOrStyle({ italic: !curItalic }, { italic: !curItalic })}
              className={`h-7 w-7 rounded-md italic ${curItalic ? "bg-teal-500 text-zinc-950" : "bg-zinc-800"}`}
              aria-pressed={curItalic}
              title="Italic"
            >
              I
            </button>
          </div>
          {swatches({ value: curColor, onPick: (c) => updateSelectedOrStyle({ color: c }, { color: c }) })}
        </>
      )}
      {strokeCtx && (
        <>
          {swatches({ value: selected?.type === "line" ? selected.color : selected?.type === "box" ? selected.stroke : style.stroke, onPick: (c) => updateSelectedOrStyle({ stroke: c }, selected?.type === "line" ? { color: c } : { stroke: c }) })}
          <label className="flex items-center gap-1">
            <span className="text-xs text-zinc-400">Width</span>
            <input
              type="range"
              min={0.5}
              max={12}
              step={0.5}
              value={selected?.type === "line" ? selected.width : selected?.type === "box" ? selected.strokeWidth : style.strokeWidth}
              onChange={(e) => {
                const v = Number(e.target.value);
                updateSelectedOrStyle({ strokeWidth: v }, selected?.type === "line" ? { width: v } : { strokeWidth: v });
              }}
            />
          </label>
          {(selected?.type === "box" ? ["rect", "ellipse"].includes(selected.kind) : ["rect", "ellipse"].includes(tool)) && (
            <label className="flex items-center gap-1.5">
              <span className="text-xs text-zinc-400">Fill</span>
              <button
                type="button"
                onClick={() => updateSelectedOrStyle({ fill: null }, { fill: null })}
                className={`rounded border px-1.5 text-xs ${(selected?.type === "box" ? selected.fill : style.fill) === null ? "border-teal-400 text-teal-300" : "border-zinc-600"}`}
              >
                None
              </button>
              {swatches({ list: ["#ffffff", "#fde68a", "#bfdbfe", "#bbf7d0", "#fecaca", "#111827"], value: selected?.type === "box" ? selected.fill : style.fill, onPick: (c) => updateSelectedOrStyle({ fill: c }, { fill: c }) })}
            </label>
          )}
        </>
      )}
      {inkCtx && (
        <>
          {swatches({ value: selected?.type === "ink" ? selected.color : style.ink, onPick: (c) => updateSelectedOrStyle({ ink: c }, { color: c }) })}
          <label className="flex items-center gap-1">
            <span className="text-xs text-zinc-400">Width</span>
            <input
              type="range"
              min={0.5}
              max={10}
              step={0.5}
              value={selected?.type === "ink" ? selected.width : style.inkWidth}
              onChange={(e) => updateSelectedOrStyle({ inkWidth: Number(e.target.value) }, { width: Number(e.target.value) })}
            />
          </label>
        </>
      )}
      {hlCtx &&
        swatches({
          list: HIGHLIGHTS,
          value: selected?.type === "box" ? selected.fill : selected?.type === "ink" ? selected.color : style.highlight,
          onPick: (c) => updateSelectedOrStyle({ highlight: c }, selected?.type === "ink" ? { color: c } : { fill: c }),
        })}
      {selected?.type === "box" && selected.kind === "whiteout" && (
        <label className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">Cover colour</span>
          {swatches({ list: ["#ffffff", "#f4f4f5", "#fef9c3", "#111827"], value: selected.fill, onPick: (c) => onUpdate(selected.id, { fill: c }, true) })}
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
          />
        </label>
      )}
      {selected && selected.type !== "ink" && selected.type !== "text" && !(selected.type === "box" && ["whiteout", "link"].includes(selected.kind)) && (
        <label className="flex items-center gap-1">
          <span className="text-xs text-zinc-400">Opacity</span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={selected.opacity}
            onChange={(e) => onUpdate(selected.id, { opacity: Number(e.target.value) }, false)}
          />
        </label>
      )}
      {selected && (
        <div className="ml-auto flex items-center gap-1">
          {selected.type === "text" && editingId !== selected.id && (
            <button type="button" onClick={() => onEdit(selected.id)} className="rounded-md px-2 py-1 text-xs hover:bg-zinc-800">
              Edit text
            </button>
          )}
          <button type="button" onClick={() => duplicate(selected)} className="rounded-md px-2 py-1 text-xs hover:bg-zinc-800" title="Duplicate (Ctrl+D)">
            Duplicate
          </button>
          <button type="button" onClick={deleteSelected} className="rounded-md px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/15" title="Delete (Del)">
            Delete
          </button>
        </div>
      )}
    </div>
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
        <main className="mx-auto max-w-5xl px-6 pb-20">
          <section className="pt-8 text-center">
            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
              Free <span className="gradient-text">PDF editor</span>
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-zinc-400">
              Edit the text that is already in your PDF, fill in forms, sign, highlight, add images, cover things up and rearrange pages. It is free, has no
              watermark and no page limits, and your file never leaves your device.
            </p>
          </section>

          <section
            className={`mx-auto mt-10 max-w-3xl rounded-2xl border-2 border-dashed p-10 text-center transition ${
              dragOver ? "border-teal-400 bg-teal-500/10" : "border-zinc-700 bg-zinc-900/50"
            }`}
          >
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-teal-500/15 text-teal-300">
              <Icon name="upload" size={26} />
            </div>
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="mt-5 rounded-lg bg-teal-500 px-6 py-3 text-base font-semibold text-zinc-950 shadow-lg shadow-teal-500/20 hover:bg-teal-400"
            >
              Choose a PDF to edit
            </button>
            <p className="mt-3 text-sm text-zinc-500">or drop it anywhere on this page</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
              <button type="button" onClick={newBlank} className="rounded-md border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:border-teal-400 hover:text-white">
                Start from a blank page
              </button>
              <button
                type="button"
                onClick={() => {
                  if (fileInput.current) {
                    fileInput.current.accept = "image/*";
                    fileInput.current.click();
                    fileInput.current.accept = "application/pdf,.pdf,image/*";
                  }
                }}
                className="rounded-md border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:border-teal-400 hover:text-white"
              >
                Turn photos into a PDF
              </button>
            </div>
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
            {busy && <p className="mt-4 text-sm text-teal-300">{busy}</p>}
            {error && <p className="mt-4 text-sm text-rose-300">{error}</p>}
          </section>

          <section className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["edit", "Edit existing text", "Click any line to change it. The font, size and colour are matched, and you can search and replace across the whole file."],
              ["form", "Fill in forms", "Type straight into PDF form fields, tick boxes and pick options. Flatten the form when you are done if you like."],
              ["sign", "Sign documents", "Type, draw or upload your signature and initials. They are remembered on your device only, never on a server."],
              ["highlight", "Annotate", "Highlight, underline and strike through text, draw freehand, and add rectangles, ellipses, lines and arrows."],
              ["image", "Images and links", "Add photos and logos, paste images straight from your clipboard, and add clickable web or page links."],
              ["whiteout", "Whiteout", "Cover up anything on the page in white or any colour, then write over it."],
              ["pages", "Organise pages", "Reorder by dragging, rotate, duplicate, delete, insert blank pages and merge more PDFs or photos in."],
              ["download", "Export your way", "Page numbers, a watermark, compression, extract a page range, or save every page as an image."],
              ["lock", "Private by design", "Everything happens in your browser. Nothing is uploaded, stored or seen by anyone. It even works offline once loaded."],
            ].map(([icon, title, body]) => (
              <div key={title} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
                <div className="flex items-center gap-2 text-teal-300">
                  <Icon name={icon as IconName} />
                  <h2 className="font-semibold text-zinc-100">{title}</h2>
                </div>
                <p className="mt-2 text-sm leading-6 text-zinc-400">{body}</p>
              </div>
            ))}
          </section>

          <section className="mx-auto mt-16 max-w-3xl space-y-6 text-sm leading-7 text-zinc-400">
            <h2 className="text-xl font-semibold text-zinc-100">Questions</h2>
            <div>
              <h3 className="font-medium text-zinc-200">Is it really free?</h3>
              <p>Yes. There are no accounts, no daily limits, no file size caps and no watermark. I built it because everyone should be able to fix a PDF without paying.</p>
            </div>
            <div>
              <h3 className="font-medium text-zinc-200">Are my files safe?</h3>
              <p>Your PDF is opened and saved by your own browser. It is never uploaded to a server, so there is nothing to leak or delete afterwards.</p>
            </div>
            <div>
              <h3 className="font-medium text-zinc-200">Can I edit scanned documents?</h3>
              <p>
                A scan is a picture, so there is no text to click on. You can still use Whiteout to cover parts of it and type new text on top, sign it and add images.
              </p>
            </div>
            <div>
              <h3 className="font-medium text-zinc-200">What about password protected PDFs?</h3>
              <p>If you know the password you can open and edit them. The pages are saved as images in that case, because the protection cannot be removed in the browser.</p>
            </div>
            <p className="pt-4 text-xs text-zinc-500">
              Built by <Link href="/" className="underline hover:text-zinc-300">Abiola Onikoyi</Link>.
            </p>
          </section>
        </main>
        {password && (
          <PasswordPrompt
            name={password.name}
            wrong={password.wrong}
            onSubmit={(p) => password.resolve(p)}
            onCancel={() => password.resolve(null)}
          />
        )}
      </div>
    );
  }

  // ---- editor --------------------------------------------------------------------------
  const pageList = doc.pages;
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-zinc-950 text-zinc-100" onClick={() => menu && setMenu(null)}>
      {/* Top bar */}
      <div className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-900 px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => setSidebar((s) => !s)} className="rounded-md p-2 text-zinc-300 hover:bg-zinc-800" title="Pages panel" aria-label="Toggle pages panel">
          <Icon name="pages" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
          {toolButton({ t: "select", label: "Select", icon: "cursor", hint: "V" })}
          {toolButton({ t: "text", label: "Text", icon: "text", hint: "T" })}
          {menuButton({ id: "sign", label: "Sign", icon: "sign", items: signItems })}
          <button
            type="button"
            onClick={() => imageInput.current?.click()}
            className="flex shrink-0 flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white"
            title="Add image"
          >
            <Icon name="image" />
            <span>Image</span>
          </button>
          {toolButton({ t: "whiteout", label: "Whiteout", icon: "whiteout", hint: "W" })}
          {menuButton({ id: "annotate", label: "Annotate", icon: "highlight", items: annotateItems, active: annotateItems.some((i) => i.tool === tool) })}
          {menuButton({ id: "shapes", label: "Shapes", icon: "rect", items: shapeItems, active: shapeItems.some((i) => i.tool === tool) })}
          {menuButton({ id: "symbols", label: "Symbols", icon: "check", items: symbolItems, active: ["check", "cross", "dot"].includes(tool) })}
          {toolButton({ t: "link", label: "Link", icon: "link", hint: "K" })}
          <span className="mx-1 h-8 w-px shrink-0 bg-zinc-800" />
          <button type="button" onClick={undo} disabled={!hist.undo} className="shrink-0 rounded-md p-2 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30" title="Undo (Ctrl+Z)" aria-label="Undo">
            <Icon name="undo" />
          </button>
          <button type="button" onClick={redo} disabled={!hist.redo} className="shrink-0 rounded-md p-2 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30" title="Redo (Ctrl+Y)" aria-label="Redo">
            <Icon name="redo" />
          </button>
          <button
            type="button"
            onClick={() => setFindOpen((f) => !f)}
            className={`shrink-0 rounded-md p-2 hover:bg-zinc-800 ${findOpen ? "text-teal-300" : "text-zinc-300"}`}
            title="Find and replace (Ctrl+F)"
            aria-label="Find and replace"
          >
            <Icon name="search" />
          </button>
        </div>
        <div className="hidden items-center gap-1 sm:flex">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.25, z / 1.2))} className="rounded-md px-2 py-1 text-zinc-300 hover:bg-zinc-800" aria-label="Zoom out">
            −
          </button>
          <button type="button" onClick={fitWidth} className="w-14 rounded-md py-1 text-xs text-zinc-300 hover:bg-zinc-800" title="Fit to width">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.min(4, z * 1.2))} className="rounded-md px-2 py-1 text-zinc-300 hover:bg-zinc-800" aria-label="Zoom in">
            +
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setExportOpen(true);
          }}
          className="flex shrink-0 items-center gap-1.5 rounded-lg bg-teal-500 px-3 py-2 text-sm font-semibold text-zinc-950 hover:bg-teal-400"
        >
          <Icon name="download" />
          <span className="hidden sm:inline">Apply changes</span>
          <span className="sm:hidden">Save</span>
        </button>
      </div>
      <div onClick={(e) => e.stopPropagation()}>{propsBar}</div>

      {findOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-900 px-3 py-2 text-sm" onClick={(e) => e.stopPropagation()}>
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHitIndex(0);
            }}
            onKeyDown={(e) => e.key === "Enter" && gotoHit(hitIndex + (e.shiftKey ? -1 : 1))}
            placeholder="Find"
            className="w-48 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1"
          />
          <input value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder="Replace with" className="w-48 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1" />
          <label className="flex items-center gap-1 text-xs text-zinc-400">
            <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Match case
          </label>
          <span className="text-xs text-zinc-400">{query ? `${hits.length ? Math.min(hitIndex, hits.length - 1) + 1 : 0} of ${hits.length}` : ""}</span>
          <button type="button" onClick={() => gotoHit(hitIndex - 1)} className="rounded-md px-2 py-1 hover:bg-zinc-800" aria-label="Previous match">
            ↑
          </button>
          <button type="button" onClick={() => gotoHit(hitIndex + 1)} className="rounded-md px-2 py-1 hover:bg-zinc-800" aria-label="Next match">
            ↓
          </button>
          <button type="button" disabled={!hits.length} onClick={replaceAll} className="rounded-md bg-zinc-800 px-2 py-1 hover:bg-zinc-700 disabled:opacity-40">
            Replace all
          </button>
          <button type="button" onClick={() => setFindOpen(false)} className="ml-auto rounded-md px-2 py-1 text-zinc-400 hover:text-white" aria-label="Close find">
            ✕
          </button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        {sidebar && (
          <aside className="absolute inset-y-0 left-0 z-30 flex w-[168px] flex-col border-r border-zinc-800 bg-zinc-900 sm:static" onClick={(e) => e.stopPropagation()}>
            <div className="flex-1 space-y-3 overflow-y-auto p-2">
              {pageList.map((entry, i) => {
                const src = entry.srcId ? sources.current.get(entry.srcId) : undefined;
                return (
                  <div
                    key={entry.key}
                    draggable
                    onDragStart={(e) => {
                      setDragThumb(i);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (dragThumb !== null) {
                        const r = e.currentTarget.getBoundingClientRect();
                        const after = e.clientY > r.top + r.height / 2;
                        movePage(dragThumb, i + (after ? 1 : 0));
                      }
                      setDragThumb(null);
                    }}
                    className={`group relative cursor-pointer rounded-lg p-1 ${dragThumb === i ? "opacity-40" : ""} hover:bg-zinc-800/70`}
                    onClick={() => scrollToPage(i)}
                  >
                    <Thumb entry={entry} pdf={src?.pdf} index={i} active={i === currentPage} />
                    <div className="mt-1 text-center text-xs text-zinc-400">{i + 1}</div>
                    <div className="absolute right-1 top-1 hidden flex-col gap-1 group-hover:flex" onClick={(e) => e.stopPropagation()}>
                      {(
                        [
                          ["rotL", "rotL", "Rotate left"],
                          ["rotR", "rotR", "Rotate right"],
                          ["dup", "copy", "Duplicate page"],
                          ["blank", "plus", "Insert blank page after"],
                          ["up", "up", "Move up"],
                          ["down", "down", "Move down"],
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
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="space-y-1 border-t border-zinc-800 p-2">
              <button type="button" onClick={() => addInput.current?.click()} className="flex w-full items-center justify-center gap-1.5 rounded-md bg-zinc-800 px-2 py-1.5 text-xs hover:bg-zinc-700">
                <Icon name="plus" size={14} /> Add PDF or images
              </button>
              <button
                type="button"
                onClick={() => {
                  if (hist.undo && !window.confirm("Open a different file? Changes you have not downloaded will be lost.")) return;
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
                    selectedId={selectedId}
                    editingId={editingId}
                    lines={lines[entry.key]}
                    fields={fields[entry.key]}
                    formValues={doc.form}
                    editedLines={editedLines}
                    hits={hitsByPage[entry.key]}
                    activeHit={activeHit?.page === entry.key ? activeHit.rect : null}
                    style={style}
                    pending={pending}
                    newId={newId}
                    onCanvas={onCanvas}
                    onVisible={onVisible}
                    onCreate={onCreate}
                    onUpdate={onUpdate}
                    onSelect={onSelect}
                    onEdit={onEdit}
                    onEditLine={onEditLine}
                    onFormChange={onFormChange}
                    onPlaced={onPlaced}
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
          openFiles([...(e.target.files ?? [])], "append");
          e.target.value = "";
        }}
      />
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

      {sigOpen && (
        <SignatureModal
          title={sigOpen === "initials" ? "Add your initials" : "Add your signature"}
          onClose={() => setSigOpen(null)}
          onPick={(d) => pickSignature(d, sigOpen)}
        />
      )}

      {exportOpen && (
        <ExportDialog
          opts={exportOpts}
          setOpts={setExportOpts}
          pageCount={pageList.length}
          hasForms={Object.keys(fields).length > 0}
          busy={!!busy}
          onClose={() => setExportOpen(false)}
          onRun={runExport}
        />
      )}

      {password && (
        <PasswordPrompt name={password.name} wrong={password.wrong} onSubmit={(p) => password.resolve(p)} onCancel={() => password.resolve(null)} />
      )}

      {busy && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/50">
          <div className="flex items-center gap-3 rounded-xl bg-zinc-900 px-5 py-4 text-sm shadow-2xl">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-400 border-t-transparent" />
            {busy}
          </div>
        </div>
      )}

      {(error || notice) && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-[95] w-[min(92vw,560px)] -translate-x-1/2">
          <div
            className={`pointer-events-auto flex items-start gap-3 rounded-lg px-4 py-3 text-sm shadow-2xl ${error ? "bg-rose-950 text-rose-100" : "bg-zinc-900 text-zinc-100 ring-1 ring-teal-500/40"}`}
          >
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

function PasswordPrompt({ name, wrong, onSubmit, onCancel }: { name: string; wrong: boolean; onSubmit: (p: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="fixed inset-0 z-[96] grid place-items-center bg-black/60 p-4">
      <form
        className="w-full max-w-sm rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(value);
        }}
      >
        <h2 className="font-semibold">This PDF needs a password</h2>
        <p className="mt-1 truncate text-sm text-zinc-400">{name}</p>
        <input
          autoFocus
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="mt-4 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-teal-400"
          placeholder="Password"
        />
        {wrong && <p className="mt-2 text-xs text-rose-300">That password did not work. Try again.</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded-md px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800">
            Cancel
          </button>
          <button type="submit" className="rounded-md bg-teal-500 px-3 py-1.5 text-sm font-semibold text-zinc-950">
            Open
          </button>
        </div>
      </form>
    </div>
  );
}

function ExportDialog({
  opts,
  setOpts,
  pageCount,
  hasForms,
  busy,
  onClose,
  onRun,
}: {
  opts: ExportOptions;
  setOpts: (fn: (o: ExportOptions) => ExportOptions) => void;
  pageCount: number;
  hasForms: boolean;
  busy: boolean;
  onClose: () => void;
  onRun: (kind: "pdf" | "images") => void;
}) {
  const set = <K extends keyof ExportOptions>(k: K, v: ExportOptions[K]) => setOpts((o) => ({ ...o, [k]: v }));
  const field = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-teal-400";
  return (
    <div className="fixed inset-0 z-[85] grid place-items-center bg-black/60 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Download" className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Download your PDF</h2>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="mt-4 grid gap-4 text-sm">
          <label className="grid gap-1">
            <span className="text-zinc-400">File name</span>
            <div className="flex items-center gap-1">
              <input value={opts.fileName} onChange={(e) => set("fileName", e.target.value)} className={`${field} flex-1`} />
              <span className="text-zinc-500">.pdf</span>
            </div>
          </label>
          <label className="grid gap-1">
            <span className="text-zinc-400">Pages (leave empty for all {pageCount})</span>
            <input value={opts.pageRange} onChange={(e) => set("pageRange", e.target.value)} placeholder="e.g. 1-3, 5" className={field} />
            <span className="text-xs text-zinc-500">Use this to split or extract pages.</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1">
              <span className="text-zinc-400">Page numbers</span>
              <select value={opts.pageNumbers} onChange={(e) => set("pageNumbers", e.target.value as ExportOptions["pageNumbers"])} className={field}>
                <option value="none">None</option>
                <option value="bottom-center">Bottom centre</option>
                <option value="bottom-right">Bottom right</option>
                <option value="top-right">Top right</option>
              </select>
            </label>
            <label className="grid gap-1">
              <span className="text-zinc-400">Format</span>
              <select
                value={opts.pageNumberFormat}
                disabled={opts.pageNumbers === "none"}
                onChange={(e) => set("pageNumberFormat", e.target.value as ExportOptions["pageNumberFormat"])}
                className={`${field} disabled:opacity-40`}
              >
                <option value="n">1</option>
                <option value="page-n">Page 1</option>
                <option value="n-of-total">1 of {pageCount}</option>
              </select>
            </label>
          </div>
          <label className="grid gap-1">
            <span className="text-zinc-400">Watermark text (optional)</span>
            <input value={opts.watermark} onChange={(e) => set("watermark", e.target.value)} placeholder="e.g. CONFIDENTIAL" className={field} />
          </label>
          <label className="grid gap-1">
            <span className="text-zinc-400">Compression</span>
            <select value={opts.compress} onChange={(e) => set("compress", e.target.value as ExportOptions["compress"])} className={field}>
              <option value="none">None (keeps text selectable)</option>
              <option value="high">Light (high quality images)</option>
              <option value="medium">Medium</option>
              <option value="low">Strong (smallest file)</option>
            </select>
            {opts.compress !== "none" && (
              <span className="text-xs text-amber-300/90">Compression turns each page into an image. Best for scans and photos. Text will no longer be selectable.</span>
            )}
          </label>
          {hasForms && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={opts.flattenForms} onChange={(e) => set("flattenForms", e.target.checked)} />
              <span>Flatten form fields (answers can no longer be changed)</span>
            </label>
          )}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => onRun("images")} className="rounded-md px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">
            Save pages as images (.zip)
          </button>
          <button type="button" disabled={busy} onClick={() => onRun("pdf")} className="rounded-md bg-teal-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-teal-400 disabled:opacity-40">
            Download PDF
          </button>
        </div>
      </div>
    </div>
  );
}
