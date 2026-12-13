"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { LINE_HEIGHT, cssFont, measureLine, measureTextObj } from "./fonts";
import { CHECK_PATH, CROSS_PATH } from "./export";
import { TEXT_PAD, canRotate, dashArray, objectBounds, rectsIntersect, translateObject, type Rect } from "./geometry";
import { renderEntry } from "./pdfdata";
import type { BoxObj, Dash, EditorObject, FormField, LineObj, PageEntry, TextLine, TextObj, Tool } from "./types";

export { objectBounds, translateObject };

export type ToolStyle = {
  color: string; // text colour
  size: number;
  font: TextObj["font"];
  bold: boolean;
  italic: boolean;
  align: "left" | "center" | "right";
  lineHeight: number;
  stroke: string;
  fill: string | null;
  strokeWidth: number;
  highlight: string;
  ink: string;
  inkWidth: number;
  dash: Dash;
};

export type Pending =
  | { data: string; w: number; h: number; role: "signature" | "image" }
  | { text: string }
  | { stamp: string; color: string }
  | null;

type Props = {
  entry: PageEntry;
  index: number;
  zoom: number;
  tool: Tool;
  pdf?: PDFDocumentProxy;
  objects: EditorObject[];
  selectedIds: Set<string>;
  editingId: string | null;
  lines?: TextLine[];
  fields?: FormField[];
  formValues: Record<string, string | boolean>;
  editedLines: Set<string>;
  hits?: Rect[];
  activeHit?: Rect | null;
  style: ToolStyle;
  pending: Pending;
  cropping: boolean;
  newId: () => string;
  onCanvas: (key: string, c: HTMLCanvasElement | null) => void;
  onCreate: (o: EditorObject, edit?: boolean) => void;
  onUpdate: (id: string, patch: Partial<EditorObject>, record: boolean) => void;
  onUpdateMany: (patches: Record<string, Partial<EditorObject>>, record: boolean) => void;
  onSelect: (id: string | null, additive?: boolean) => void;
  onSelectMany: (ids: string[]) => void;
  onEdit: (id: string | null) => void;
  onEditLine: (line: TextLine) => void;
  onFormChange: (name: string, value: string | boolean) => void;
  onPlaced: () => void;
  onContextMenu: (id: string, x: number, y: number) => void;
  onDropImage: (file: File, page: string, x: number, y: number) => void;
  onCrop: (key: string, rect: Rect | null) => void;
};

type Gesture =
  | { kind: "draw"; tool: Tool; x0: number; y0: number; pts: number[][] }
  | { kind: "marquee"; x0: number; y0: number; additive: boolean }
  | { kind: "move"; ids: string[]; x0: number; y0: number; origs: EditorObject[]; recorded: boolean; moved: boolean; clickId: string }
  | { kind: "resize"; id: string; handle: string; x0: number; y0: number; orig: EditorObject; recorded: boolean }
  | { kind: "rotate"; id: string; cx: number; cy: number; recorded: boolean }
  | null;

const DRAG_TOOLS: Tool[] = ["whiteout", "highlight", "underline", "strike", "rect", "ellipse", "line", "arrow", "link", "ink", "marker", "redact", "field-text", "field-check", "crop"];
const SNAP = 5; // screen pixels

function lineBox(l: TextLine): Rect {
  return { x: l.x, y: l.baseline - l.size * 0.9, w: l.w, h: l.size * 1.15 };
}

function PageViewInner(p: Props) {
  const { entry, zoom } = p;
  const outerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [rendering, setRendering] = useState(true);
  const [draft, setDraft] = useState<{ tool: Tool; x0: number; y0: number; x1: number; y1: number; pts?: number[][] } | null>(null);
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  const gesture = useRef<Gesture>(null);
  const editRecorded = useRef<string | null>(null);
  const latest = useRef(p);
  const toPageRef = useRef<(x: number, y: number) => { x: number; y: number }>(() => ({ x: 0, y: 0 }));
  const finishDrawRef = useRef<((tool: Tool, x0: number, y0: number, x1: number, y1: number, pts: number[][]) => void) | null>(null);
  const snapRef = useRef<((b: Rect, ignore: Set<string>) => { dx: number; dy: number; gx: number[]; gy: number[] }) | null>(null);

  const rot = ((entry.rotation % 360) + 360) % 360;
  const innerW = entry.width * zoom;
  const innerH = entry.height * zoom;
  const swapped = rot === 90 || rot === 270;
  const outerW = swapped ? innerH : innerW;
  const outerH = swapped ? innerW : innerH;

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => setVisible(es.some((e) => e.isIntersecting)), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [entry.key]);

  useEffect(() => {
    if (!visible || !canvasRef.current) return;
    const signal = { cancelled: false };
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const t = setTimeout(() => {
      setRendering(true);
      renderEntry(entry, p.pdf, canvasRef.current!, zoom * dpr, { forms: !!p.fields?.length, signal })
        .catch(() => undefined)
        .finally(() => {
          if (!signal.cancelled) {
            setRendering(false);
            latest.current.onCanvas(entry.key, canvasRef.current);
          }
        });
    }, 60);
    return () => {
      signal.cancelled = true;
      clearTimeout(t);
    };
  }, [visible, zoom, entry, p.pdf, p.fields?.length]);

  useEffect(() => () => latest.current.onCanvas(entry.key, null), [entry.key]);

  const toPage = (clientX: number, clientY: number) => {
    const r = outerRef.current!.getBoundingClientRect();
    const dx = clientX - (r.left + r.width / 2);
    const dy = clientY - (r.top + r.height / 2);
    const a = (-rot * Math.PI) / 180;
    const x = dx * Math.cos(a) - dy * Math.sin(a);
    const y = dx * Math.sin(a) + dy * Math.cos(a);
    return { x: (x + innerW / 2) / zoom, y: (y + innerH / 2) / zoom };
  };

  // Snap a moving box to the page centre and edges and to other objects' edges and centres.
  function snapMove(b: Rect, ignore: Set<string>) {
    const cur = latest.current;
    const tol = SNAP / cur.zoom;
    const xs = [0, entry.width / 2, entry.width];
    const ys = [0, entry.height / 2, entry.height];
    for (const o of cur.objects) {
      if (ignore.has(o.id)) continue;
      const r = objectBounds(o);
      xs.push(r.x, r.x + r.w / 2, r.x + r.w);
      ys.push(r.y, r.y + r.h / 2, r.y + r.h);
    }
    let dx = 0;
    let dy = 0;
    let gx: number[] = [];
    let gy: number[] = [];
    let best = tol;
    for (const c of [b.x, b.x + b.w / 2, b.x + b.w]) {
      for (const t of xs) {
        if (Math.abs(t - c) < best) {
          best = Math.abs(t - c);
          dx = t - c;
          gx = [t];
        }
      }
    }
    best = tol;
    for (const c of [b.y, b.y + b.h / 2, b.y + b.h]) {
      for (const t of ys) {
        if (Math.abs(t - c) < best) {
          best = Math.abs(t - c);
          dy = t - c;
          gy = [t];
        }
      }
    }
    return { dx, dy, gx, gy };
  }

  // ---- gestures ------------------------------------------------------------
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const g = gesture.current;
      if (!g) return;
      const cur = latest.current;
      const pt = toPageRef.current(e.clientX, e.clientY);
      if (g.kind === "draw") {
        if (g.tool === "ink" || g.tool === "marker") g.pts.push([pt.x, pt.y]);
        setDraft({ tool: g.tool, x0: g.x0, y0: g.y0, x1: pt.x, y1: pt.y, pts: g.pts.slice() });
      } else if (g.kind === "marquee") {
        setDraft({ tool: "select", x0: g.x0, y0: g.y0, x1: pt.x, y1: pt.y });
      } else if (g.kind === "move") {
        let dx = pt.x - g.x0;
        let dy = pt.y - g.y0;
        if (!g.moved && Math.hypot(dx, dy) * cur.zoom < 3) return;
        g.moved = true;
        if (!e.altKey && snapRef.current) {
          const bs = g.origs.map(objectBounds);
          const x = Math.min(...bs.map((b) => b.x)) + dx;
          const y = Math.min(...bs.map((b) => b.y)) + dy;
          const w = Math.max(...bs.map((b) => b.x + b.w)) + dx - x;
          const h = Math.max(...bs.map((b) => b.y + b.h)) + dy - y;
          const s = snapRef.current({ x, y, w, h }, new Set(g.ids));
          dx += s.dx;
          dy += s.dy;
          setGuides({ x: s.gx, y: s.gy });
        }
        const patches: Record<string, Partial<EditorObject>> = {};
        g.origs.forEach((o) => (patches[o.id] = translateObject(o, dx, dy)));
        cur.onUpdateMany(patches, !g.recorded);
        g.recorded = true;
      } else if (g.kind === "rotate") {
        let deg = (Math.atan2(pt.y - g.cy, pt.x - g.cx) * 180) / Math.PI + 90;
        const step = e.shiftKey ? 15 : 90;
        const near = ((deg % 90) + 90) % 90;
        if (e.shiftKey || near < 3 || near > 87) deg = Math.round(deg / step) * step;
        deg = ((deg % 360) + 360) % 360;
        cur.onUpdate(g.id, { rotation: Math.round((deg > 180 ? deg - 360 : deg) * 10) / 10 }, !g.recorded);
        g.recorded = true;
      } else if (g.kind === "resize") {
        const o = g.orig;
        const dx = pt.x - g.x0;
        const dy = pt.y - g.y0;
        let patch: Partial<EditorObject> = {};
        if (o.type === "line") {
          patch = g.handle === "p1" ? { x1: o.x1 + dx, y1: o.y1 + dy } : { x2: o.x2 + dx, y2: o.y2 + dy };
        } else if (o.type === "text") {
          const b = objectBounds(o);
          const scale = Math.max(0.2, (b.w + dx) / b.w);
          patch = { size: Math.max(4, Math.round(o.size * scale * 2) / 2) };
        } else if (o.type === "box" || o.type === "image") {
          let { x, y, w, h } = o;
          if (g.handle.includes("e")) w = Math.max(4, o.w + dx);
          if (g.handle.includes("s")) h = Math.max(4, o.h + dy);
          if (g.handle.includes("w")) {
            w = Math.max(4, o.w - dx);
            x = o.x + o.w - w;
          }
          if (g.handle.includes("n")) {
            h = Math.max(4, o.h - dy);
            y = o.y + o.h - h;
          }
          const keepRatio = o.type === "image" || ["check", "cross", "dot", "stamp", "field-check"].includes(o.kind);
          if (keepRatio && !e.shiftKey) {
            const ratio = o.w / o.h;
            if (Math.abs(dx) > Math.abs(dy)) h = w / ratio;
            else w = h * ratio;
            if (g.handle.includes("w")) x = o.x + o.w - w;
            if (g.handle.includes("n")) y = o.y + o.h - h;
          }
          patch = { x, y, w, h };
        }
        cur.onUpdate(g.id, patch, !g.recorded);
        g.recorded = true;
      }
    };
    const up = (e: PointerEvent) => {
      const g = gesture.current;
      gesture.current = null;
      setGuides({ x: [], y: [] });
      if (!g) return;
      const cur = latest.current;
      if (g.kind === "draw") {
        setDraft(null);
        const pt = toPageRef.current(e.clientX, e.clientY);
        finishDrawRef.current?.(g.tool, g.x0, g.y0, pt.x, pt.y, g.pts);
      } else if (g.kind === "marquee") {
        setDraft(null);
        const pt = toPageRef.current(e.clientX, e.clientY);
        const r = { x: Math.min(g.x0, pt.x), y: Math.min(g.y0, pt.y), w: Math.abs(pt.x - g.x0), h: Math.abs(pt.y - g.y0) };
        if (r.w * cur.zoom < 4 && r.h * cur.zoom < 4) {
          if (!g.additive) cur.onSelect(null);
          return;
        }
        const ids = cur.objects.filter((o) => rectsIntersect(objectBounds(o), r)).map((o) => o.id);
        cur.onSelectMany(g.additive ? [...new Set([...cur.selectedIds, ...ids])] : ids);
      } else if (g.kind === "move" && !g.moved) {
        const o = g.origs.find((x) => x.id === g.clickId);
        if (o?.type === "text" && cur.tool === "text") cur.onEdit(o.id);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  function finishDraw(tool: Tool, x0: number, y0: number, x1: number, y1: number, pts: number[][]) {
    const cur = latest.current;
    const s = cur.style;
    const r = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
    const tiny = r.w < 3 && r.h < 3;
    const base = { page: entry.key };
    if (tool === "crop") {
      if (!tiny) cur.onCrop(entry.key, r);
      return;
    }
    if (tool === "ink" || tool === "marker") {
      if (pts.length < 1) return;
      const marker = tool === "marker";
      cur.onCreate({ ...base, id: cur.newId(), type: "ink", points: pts, color: marker ? s.highlight : s.ink, width: marker ? 12 : s.inkWidth, opacity: marker ? 0.4 : 1 });
      return;
    }
    if (tool === "line" || tool === "arrow") {
      if (tiny) return;
      cur.onCreate({ ...base, id: cur.newId(), type: "line", kind: tool, x1: x0, y1: y0, x2: x1, y2: y1, color: s.stroke, width: s.strokeWidth, opacity: 1, dash: s.dash });
      return;
    }
    if (tool === "highlight" || tool === "underline" || tool === "strike") {
      const hits = (cur.lines ?? []).filter((l) => {
        const b = lineBox(l);
        if (tiny) return x0 >= b.x && x0 <= b.x + b.w && y0 >= b.y && y0 <= b.y + b.h;
        return rectsIntersect(b, r);
      });
      const segs = hits.map((l) => {
        const b = lineBox(l);
        const sx = tiny || hits.length > 1 ? b.x : Math.max(b.x, r.x);
        const ex = tiny || hits.length > 1 ? b.x + b.w : Math.min(b.x + b.w, r.x + r.w);
        return { l, b, sx, ex };
      });
      if (!segs.length) {
        if (tiny) return;
        if (tool === "highlight") {
          cur.onCreate({ ...base, id: cur.newId(), type: "box", kind: "highlight", ...r, stroke: null, fill: s.highlight, strokeWidth: 0, opacity: 0.45 });
        } else {
          const y = tool === "underline" ? r.y + r.h : r.y + r.h / 2;
          cur.onCreate({ ...base, id: cur.newId(), type: "line", kind: tool, x1: r.x, y1: y, x2: r.x + r.w, y2: y, color: s.stroke, width: 1.2, opacity: 1 });
        }
        return;
      }
      for (const { l, b, sx, ex } of segs) {
        if (tool === "highlight") {
          cur.onCreate({ ...base, id: cur.newId(), type: "box", kind: "highlight", x: sx, y: b.y, w: ex - sx, h: b.h, stroke: null, fill: s.highlight, strokeWidth: 0, opacity: 0.45 });
        } else {
          const y = tool === "underline" ? l.baseline + l.size * 0.14 : l.baseline - l.size * 0.3;
          cur.onCreate({ ...base, id: cur.newId(), type: "line", kind: tool, x1: sx, y1: y, x2: ex, y2: y, color: s.stroke, width: Math.max(0.8, l.size * 0.07), opacity: 1 });
        }
      }
      return;
    }
    if (tool === "field-text" || tool === "field-check") {
      let rr: Rect;
      if (tool === "field-check") {
        const side = tiny ? 14 : Math.max(r.w, r.h);
        rr = tiny ? { x: x0 - 7, y: y0 - 7, w: 14, h: 14 } : { x: r.x, y: r.y, w: side, h: side };
      } else rr = tiny ? { x: x0, y: y0 - 10, w: 180, h: 20 } : r;
      cur.onCreate({ ...base, id: cur.newId(), type: "box", kind: tool, ...rr, stroke: "#2563eb", fill: null, strokeWidth: 1, opacity: 1, label: "" });
      return;
    }
    if (tiny) {
      if (tool === "whiteout") {
        cur.onCreate({ ...base, id: cur.newId(), type: "box", kind: "whiteout", x: x0 - 40, y: y0 - 8, w: 80, h: 16, stroke: null, fill: "#ffffff", strokeWidth: 0, opacity: 1 });
      }
      return;
    }
    const kind = tool as BoxObj["kind"];
    const obj: BoxObj = {
      ...base,
      id: cur.newId(),
      type: "box",
      kind,
      ...r,
      stroke: kind === "whiteout" || kind === "redact" ? null : kind === "link" ? "#2563eb" : s.stroke,
      fill: kind === "whiteout" ? "#ffffff" : kind === "redact" ? "#000000" : kind === "link" ? null : s.fill,
      strokeWidth: s.strokeWidth,
      opacity: 1,
      url: kind === "link" ? "https://" : undefined,
      dash: kind === "rect" || kind === "ellipse" ? s.dash : undefined,
    };
    cur.onCreate(obj);
  }

  useLayoutEffect(() => {
    latest.current = p;
    toPageRef.current = toPage;
    finishDrawRef.current = finishDraw;
    snapRef.current = snapMove;
  });

  const newText = (x: number, y: number, text: string): TextObj => {
    const s = latest.current.style;
    const o: TextObj = {
      id: latest.current.newId(),
      page: entry.key,
      type: "text",
      x,
      y: y - s.size * s.lineHeight * 0.5,
      text,
      size: s.size,
      font: s.font,
      bold: s.bold,
      italic: s.italic,
      color: s.color,
      opacity: 1,
    };
    if (s.align !== "left") o.align = s.align;
    if (s.lineHeight !== LINE_HEIGHT) o.lineHeight = s.lineHeight;
    return o;
  };

  const onBackgroundDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const pt = toPage(e.clientX, e.clientY);
    const cur = latest.current;
    if (cur.pending && "text" in cur.pending) {
      e.preventDefault();
      cur.onCreate(newText(pt.x, pt.y, cur.pending.text));
      cur.onPlaced();
      return;
    }
    if (cur.pending && "stamp" in cur.pending) {
      e.preventDefault();
      const label = cur.pending.stamp;
      const h = 34;
      const w = Math.max(90, label.length * 15 + 30);
      cur.onCreate({ id: cur.newId(), page: entry.key, type: "box", kind: "stamp", x: pt.x - w / 2, y: pt.y - h / 2, w, h, stroke: cur.pending.color, fill: null, strokeWidth: 2, opacity: 0.9, label, rotation: -6 });
      cur.onPlaced();
      return;
    }
    if (cur.pending) {
      e.preventDefault();
      const { w, h } = cur.pending;
      cur.onCreate({ id: cur.newId(), page: entry.key, type: "image", x: pt.x - w / 2, y: pt.y - h / 2, w, h, data: cur.pending.data, opacity: 1, role: cur.pending.role });
      cur.onPlaced();
      return;
    }
    if (cur.editingId) {
      cur.onEdit(null);
      if (cur.tool !== "text") return;
    }
    if (cur.cropping && cur.tool !== "crop") return;
    if (cur.tool === "select") {
      e.preventDefault();
      gesture.current = { kind: "marquee", x0: pt.x, y0: pt.y, additive: e.shiftKey || e.metaKey || e.ctrlKey };
      return;
    }
    if (cur.tool === "text") {
      e.preventDefault();
      cur.onCreate(newText(pt.x, pt.y, ""), true);
      return;
    }
    if (cur.tool === "note") {
      e.preventDefault();
      cur.onCreate({ id: cur.newId(), page: entry.key, type: "box", kind: "note", x: pt.x - 10, y: pt.y - 10, w: 20, h: 20, stroke: null, fill: "#fde047", strokeWidth: 0, opacity: 1, label: "" }, true);
      return;
    }
    if (cur.tool === "check" || cur.tool === "cross" || cur.tool === "dot") {
      e.preventDefault();
      const size = cur.tool === "dot" ? 8 : 16;
      cur.onCreate({
        id: cur.newId(),
        page: entry.key,
        type: "box",
        kind: cur.tool,
        x: pt.x - size / 2,
        y: pt.y - size / 2,
        w: size,
        h: size,
        stroke: cur.tool === "check" ? "#15803d" : cur.tool === "cross" ? "#b91c1c" : "#111827",
        fill: null,
        strokeWidth: 2.5,
        opacity: 1,
      });
      return;
    }
    if (DRAG_TOOLS.includes(cur.tool)) {
      e.preventDefault();
      gesture.current = { kind: "draw", tool: cur.tool, x0: pt.x, y0: pt.y, pts: [[pt.x, pt.y]] };
      setDraft({ tool: cur.tool, x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, pts: [[pt.x, pt.y]] });
    }
  };

  const interactive = (p.tool === "select" || p.tool === "text" || p.tool === "note") && !p.pending && !p.cropping;

  const startMove = (e: React.PointerEvent, o: EditorObject) => {
    if (e.button !== 0 || !interactive) return;
    e.stopPropagation();
    if (p.editingId === o.id) return;
    if (p.editingId) p.onEdit(null);
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      p.onSelect(o.id, true);
      return;
    }
    const group = p.selectedIds.has(o.id) && p.selectedIds.size > 1 ? p.objects.filter((x) => p.selectedIds.has(x.id)) : [o];
    if (!p.selectedIds.has(o.id)) p.onSelect(o.id);
    const pt = toPage(e.clientX, e.clientY);
    gesture.current = { kind: "move", ids: group.map((x) => x.id), x0: pt.x, y0: pt.y, origs: group, recorded: false, moved: false, clickId: o.id };
  };

  const onObjContext = (e: React.MouseEvent, o: EditorObject) => {
    e.preventDefault();
    e.stopPropagation();
    if (!p.selectedIds.has(o.id)) p.onSelect(o.id);
    p.onContextMenu(o.id, e.clientX, e.clientY);
  };

  const startResize = (e: React.PointerEvent, o: EditorObject, handle: string) => {
    e.stopPropagation();
    e.preventDefault();
    const pt = toPage(e.clientX, e.clientY);
    if (handle === "rot") {
      const b = objectBounds(o);
      gesture.current = { kind: "rotate", id: o.id, cx: b.x + b.w / 2, cy: b.y + b.h / 2, recorded: false };
      return;
    }
    gesture.current = { kind: "resize", id: o.id, handle, x0: pt.x, y0: pt.y, orig: o, recorded: false };
  };

  const z = zoom;
  const svgObjects = p.objects.filter((o) => o.type === "line" || o.type === "ink") as (LineObj | Extract<EditorObject, { type: "ink" }>)[];
  const htmlObjects = p.objects.filter((o) => o.type !== "line" && o.type !== "ink");
  const selectedHere = p.objects.filter((o) => p.selectedIds.has(o.id));

  const cursor = p.pending ? "copy" : p.tool === "select" ? "default" : p.tool === "text" ? "text" : "crosshair";
  const rotStyle = (o: EditorObject): React.CSSProperties => (o.rotation ? { transform: `rotate(${o.rotation}deg)`, transformOrigin: "center" } : {});

  return (
    <div
      ref={outerRef}
      data-page-key={entry.key}
      data-page-index={p.index}
      className="relative mx-auto shadow-[0_2px_18px_rgba(0,0,0,0.45)]"
      style={{ width: outerW, height: outerH }}
      onDragOver={(e) => {
        if ([...e.dataTransfer.items].some((i) => i.kind === "file" && i.type.startsWith("image/"))) e.preventDefault();
      }}
      onDrop={(e) => {
        const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/"));
        if (!f) return;
        e.preventDefault();
        e.stopPropagation();
        const pt = toPage(e.clientX, e.clientY);
        p.onDropImage(f, entry.key, pt.x, pt.y);
      }}
    >
      <div
        className="absolute select-none overflow-hidden bg-white"
        style={{
          width: innerW,
          height: innerH,
          left: (outerW - innerW) / 2,
          top: (outerH - innerH) / 2,
          transform: rot ? `rotate(${rot}deg)` : undefined,
          cursor,
          // Two-finger pinch is handled by the editor (zoom), so the browser only pans here.
          touchAction: interactive && !selectedHere.length ? "pan-x pan-y" : "none",
        }}
        onPointerDown={onBackgroundDown}
      >
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
        {rendering && visible && <div className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-zinc-400">Loading page...</div>}

        {/* Search results */}
        {p.hits?.map((h, i) => (
          <div
            key={`hit-${i}`}
            data-hit={p.activeHit === h ? "active" : "1"}
            className="pointer-events-none absolute rounded-[2px]"
            style={{ left: h.x * z, top: h.y * z, width: h.w * z, height: h.h * z, background: p.activeHit === h ? "rgba(249,115,22,0.45)" : "rgba(250,204,21,0.35)" }}
          />
        ))}

        {/* Existing text you can click to edit */}
        {p.tool === "text" &&
          !p.pending &&
          p.lines?.map((l) =>
            p.editedLines.has(l.id) ? null : (
              <div
                key={l.id}
                data-line={l.id}
                title="Click to edit this text"
                className="absolute rounded-[2px] outline-1 outline-teal-500/0 hover:bg-teal-400/10 hover:outline hover:outline-teal-500"
                style={{ left: l.x * z - 2, top: (l.baseline - l.size * 0.9) * z, width: l.w * z + 4, height: l.size * 1.15 * z, cursor: "text" }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  e.preventDefault();
                  if (p.editingId) p.onEdit(null);
                  p.onEditLine(l);
                }}
              />
            ),
          )}

        {/* Form fields */}
        {p.fields?.map((f) => {
          const v = f.name in p.formValues ? p.formValues[f.name] : f.value;
          const fs = Math.max(6, Math.min(f.h * 0.7, 14)) * z;
          const common = {
            "data-form-field": f.kind,
            "data-empty": f.kind === "text" || f.kind === "select" ? (!v ? "1" : "0") : undefined,
            "aria-label": f.name,
            className: "absolute bg-sky-100/60 text-black outline-none focus:bg-sky-100/90 focus:ring-2 focus:ring-sky-400",
            style: {
              left: f.x * z,
              top: f.y * z,
              width: f.w * z,
              height: f.h * z,
              fontSize: fs,
              pointerEvents: (interactive ? "auto" : "none") as React.CSSProperties["pointerEvents"],
            },
            disabled: f.readOnly,
            onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
            title: f.name,
          };
          if (f.kind === "text") {
            return f.multiline ? (
              <textarea key={f.id} {...common} value={String(v ?? "")} onChange={(e) => p.onFormChange(f.name, e.target.value)} style={{ ...common.style, resize: "none", padding: 2 * z }} />
            ) : (
              <input key={f.id} {...common} value={String(v ?? "")} onChange={(e) => p.onFormChange(f.name, e.target.value)} style={{ ...common.style, padding: `0 ${2 * z}px` }} />
            );
          }
          if (f.kind === "checkbox") {
            return (
              <button key={f.id} type="button" {...common} aria-pressed={!!v} onClick={() => p.onFormChange(f.name, !v)} className={`${common.className} grid place-items-center font-bold leading-none`}>
                {v ? "✓" : ""}
              </button>
            );
          }
          if (f.kind === "radio") {
            const on = v === f.exportValue;
            return (
              <button key={f.id} type="button" {...common} aria-pressed={on} onClick={() => p.onFormChange(f.name, f.exportValue ?? "")} className={`${common.className} grid place-items-center rounded-full`}>
                {on ? <span className="block rounded-full bg-black" style={{ width: f.h * z * 0.45, height: f.h * z * 0.45 }} /> : null}
              </button>
            );
          }
          return (
            <select key={f.id} {...common} value={String(v ?? "")} onChange={(e) => p.onFormChange(f.name, e.target.value)}>
              <option value="" />
              {f.options?.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          );
        })}

        {/* HTML objects */}
        {htmlObjects.map((o) => {
          if (o.type === "text") {
            const editing = p.editingId === o.id;
            const m = measureTextObj(o);
            const lh = o.lineHeight ?? LINE_HEIGHT;
            const deco = [o.underline ? "underline" : "", o.strike ? "line-through" : ""].filter(Boolean).join(" ");
            const textStyle: React.CSSProperties = {
              font: cssFont(o, z),
              lineHeight: lh,
              color: o.color,
              opacity: o.opacity,
              textAlign: o.align ?? "left",
              textDecoration: deco || undefined,
              whiteSpace: "pre",
            };
            const frame = o.bg || o.border;
            return (
              <div key={o.id}>
                {o.cover && (
                  <div className="pointer-events-none absolute" style={{ left: o.cover.x * z, top: o.cover.y * z, width: o.cover.w * z, height: o.cover.h * z, background: o.cover.color }} />
                )}
                {frame && (
                  <div
                    className="pointer-events-none absolute"
                    style={{
                      left: (o.x - TEXT_PAD) * z,
                      top: (o.y - TEXT_PAD) * z,
                      width: (m.w + TEXT_PAD * 2) * z,
                      height: (m.h + TEXT_PAD * 2) * z,
                      background: o.bg ?? undefined,
                      border: o.border ? `${Math.max(1, z)}px solid ${o.border}` : undefined,
                      opacity: o.opacity,
                      ...rotStyle(o),
                    }}
                  />
                )}
                {editing ? (
                  <textarea
                    autoFocus
                    spellCheck
                    value={o.text}
                    wrap="off"
                    placeholder="Type here"
                    aria-label="Text"
                    onPointerDown={(e) => e.stopPropagation()}
                    onFocus={(e) => {
                      const el = e.currentTarget;
                      el.setSelectionRange(el.value.length, el.value.length);
                    }}
                    onChange={(e) => {
                      const record = editRecorded.current !== o.id;
                      editRecorded.current = o.id;
                      p.onUpdate(o.id, { text: e.target.value }, record);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        p.onEdit(null);
                      }
                    }}
                    className="absolute z-20 resize-none overflow-hidden border-0 bg-transparent p-0 outline outline-2 outline-teal-500 placeholder:text-zinc-400"
                    style={{
                      left: o.x * z,
                      top: o.y * z,
                      width: (m.w + o.size * 1.5) * z,
                      height: m.h * z + 2,
                      ...textStyle,
                      textAlign: "left",
                      ...rotStyle(o),
                    }}
                  />
                ) : (
                  <div
                    data-obj={o.id}
                    onPointerDown={(e) => startMove(e, o)}
                    onDoubleClick={() => interactive && p.onEdit(o.id)}
                    onContextMenu={(e) => onObjContext(e, o)}
                    className="absolute"
                    style={{
                      left: o.x * z,
                      top: o.y * z,
                      width: m.w * z + 1,
                      ...textStyle,
                      pointerEvents: interactive ? "auto" : "none",
                      cursor: interactive ? (p.tool === "text" ? "text" : "move") : undefined,
                      minHeight: o.size * lh * z,
                      ...rotStyle(o),
                    }}
                  >
                    {o.text.split("\n").map((line, i) => (
                      <div key={i} style={{ width: !o.align || o.align === "left" ? measureLine(o, line) * z + 1 : undefined }}>
                        {line || " "}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          }
          const style: React.CSSProperties = {
            left: o.x * z,
            top: o.y * z,
            width: o.w * z,
            height: o.h * z,
            opacity: o.opacity,
            pointerEvents: interactive ? "auto" : "none",
            cursor: interactive ? "move" : undefined,
            ...rotStyle(o),
          };
          const handlers = { "data-obj": o.id, onPointerDown: (e: React.PointerEvent) => startMove(e, o), onContextMenu: (e: React.MouseEvent) => onObjContext(e, o) };
          if (o.type === "image") {
            // eslint-disable-next-line @next/next/no-img-element
            return <img key={o.id} src={o.data} alt="" draggable={false} {...handlers} className="absolute" style={style} />;
          }
          if (o.kind === "check" || o.kind === "cross") {
            return (
              <svg key={o.id} viewBox="0 0 24 24" className="absolute overflow-visible" style={style} {...handlers}>
                <rect x="0" y="0" width="24" height="24" fill="transparent" />
                <path d={o.kind === "check" ? CHECK_PATH : CROSS_PATH} fill="none" stroke={o.stroke ?? "#000"} strokeWidth={(o.strokeWidth * 24) / o.w} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            );
          }
          if (o.kind === "stamp") {
            const bw = Math.max(1.5, o.h * 0.07);
            const label = (o.label ?? "").toUpperCase();
            return (
              <div
                key={o.id}
                {...handlers}
                className="absolute grid place-items-center overflow-hidden whitespace-nowrap font-bold"
                style={{
                  ...style,
                  border: `${bw * z}px solid ${o.stroke ?? "#b91c1c"}`,
                  borderRadius: o.h * 0.18 * z,
                  color: o.stroke ?? "#b91c1c",
                  fontFamily: "Helvetica, Arial, sans-serif",
                  fontSize: Math.min(o.h * 0.5, (o.w - o.h * 0.5) / Math.max(1, label.length * 0.68)) * z,
                  lineHeight: 1,
                }}
              >
                {label}
              </div>
            );
          }
          if (o.kind === "note") {
            const open = (p.selectedIds.has(o.id) && p.selectedIds.size === 1) || p.editingId === o.id;
            return (
              <div key={o.id}>
                <div
                  {...handlers}
                  title={o.label || "Comment"}
                  className="absolute grid place-items-center rounded-sm bg-yellow-300 text-yellow-900 shadow"
                  style={{ ...style, width: 20 * z, height: 20 * z, fontSize: 12 * z, opacity: 1 }}
                >
                  ✎
                </div>
                {open && interactive && (
                  <textarea
                    autoFocus={p.editingId === o.id}
                    value={o.label ?? ""}
                    placeholder="Write a comment"
                    aria-label="Comment"
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const record = editRecorded.current !== o.id;
                      editRecorded.current = o.id;
                      p.onUpdate(o.id, { label: e.target.value }, record);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.currentTarget.blur();
                        p.onEdit(null);
                        p.onSelect(null);
                      }
                    }}
                    className="absolute z-30 rounded-md border border-yellow-400 bg-yellow-50 p-2 text-xs text-zinc-900 shadow-lg outline-none"
                    style={{ left: (o.x + 24) * z, top: o.y * z, width: 200, height: 90 }}
                  />
                )}
              </div>
            );
          }
          const box: React.CSSProperties = { ...style };
          const dash = o.dash === "dashed" ? "dashed" : o.dash === "dotted" ? "dotted" : "solid";
          if (o.kind === "whiteout") box.background = o.fill ?? "#fff";
          if (o.kind === "redact") {
            box.background = "#000";
            box.backgroundImage = "repeating-linear-gradient(45deg, rgba(255,255,255,0.1) 0 6px, transparent 6px 12px)";
          }
          if (o.kind === "highlight") {
            box.background = o.fill ?? "#fde047";
            box.mixBlendMode = "multiply";
          }
          if (o.kind === "rect" || o.kind === "ellipse") {
            box.background = o.fill ?? "transparent";
            box.border = o.stroke ? `${o.strokeWidth * z}px ${dash} ${o.stroke}` : undefined;
            if (o.kind === "ellipse") box.borderRadius = "50%";
          }
          if (o.kind === "dot") {
            box.background = o.stroke ?? "#000";
            box.borderRadius = "50%";
          }
          if (o.kind === "link") {
            box.background = "rgba(37,99,235,0.08)";
            box.border = "1px dashed #2563eb";
            box.opacity = 1;
          }
          if (o.kind === "field-text" || o.kind === "field-check") {
            box.background = "rgba(37,99,235,0.08)";
            box.border = "1px solid #2563eb";
            box.opacity = 1;
          }
          return (
            <div key={o.id} className="absolute" style={box} {...handlers} title={o.kind === "link" ? o.url : o.kind.startsWith("field") ? o.label || "New form field" : o.kind === "redact" ? "Redaction: removed for good when you save" : undefined}>
              {o.kind === "link" && <span className="pointer-events-none absolute -top-4 left-0 max-w-[220px] truncate rounded bg-blue-600 px-1 text-[10px] leading-4 text-white">{o.url}</span>}
              {o.kind === "field-text" && <span className="pointer-events-none absolute left-1 top-0 truncate text-[10px] leading-4 text-blue-700">{o.label || "Text field"}</span>}
            </div>
          );
        })}

        {/* Lines, arrows and ink */}
        <svg className="pointer-events-none absolute inset-0 overflow-visible" width={innerW} height={innerH} viewBox={`0 0 ${entry.width} ${entry.height}`}>
          {svgObjects.map((o) => {
            const ev = {
              "data-obj": o.id,
              onPointerDown: (e: React.PointerEvent) => startMove(e, o),
              onContextMenu: (e: React.MouseEvent) => onObjContext(e, o),
              style: { pointerEvents: (interactive ? "stroke" : "none") as React.CSSProperties["pointerEvents"], cursor: "move" },
            };
            if (o.type === "ink") {
              const d = o.points.map((pt, i) => `${i ? "L" : "M"}${pt[0]} ${pt[1]}`).join(" ") + (o.points.length === 1 ? " l0.1 0" : "");
              return (
                <g key={o.id} opacity={o.opacity}>
                  <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(o.width, 10 / z)} {...ev} />
                  <path d={d} fill="none" stroke={o.color} strokeWidth={o.width} strokeLinecap="round" strokeLinejoin="round" />
                </g>
              );
            }
            const ang = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
            const len = Math.max(8, o.width * 4);
            return (
              <g key={o.id} opacity={o.opacity}>
                <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke="transparent" strokeWidth={Math.max(o.width, 10 / z)} {...ev} />
                <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.color} strokeWidth={o.width} strokeLinecap="round" strokeDasharray={dashArray(o.dash, o.width)?.join(" ")} />
                {o.kind === "arrow" &&
                  [-1, 1].map((s) => {
                    const a = ang + Math.PI + s * 0.45;
                    return <line key={s} x1={o.x2} y1={o.y2} x2={o.x2 + Math.cos(a) * len} y2={o.y2 + Math.sin(a) * len} stroke={o.color} strokeWidth={o.width} strokeLinecap="round" />;
                  })}
              </g>
            );
          })}
          {draft && (draft.tool === "ink" || draft.tool === "marker") && draft.pts && (
            <path
              d={draft.pts.map((pt, i) => `${i ? "L" : "M"}${pt[0]} ${pt[1]}`).join(" ")}
              fill="none"
              stroke={draft.tool === "marker" ? p.style.highlight : p.style.ink}
              strokeOpacity={draft.tool === "marker" ? 0.4 : 1}
              strokeWidth={draft.tool === "marker" ? 12 : p.style.inkWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {draft && (draft.tool === "line" || draft.tool === "arrow") && (
            <line x1={draft.x0} y1={draft.y0} x2={draft.x1} y2={draft.y1} stroke={p.style.stroke} strokeWidth={p.style.strokeWidth} strokeLinecap="round" />
          )}
          {guides.x.map((x) => (
            <line key={`gx${x}`} x1={x} y1={0} x2={x} y2={entry.height} stroke="#ec4899" strokeWidth={1 / z} />
          ))}
          {guides.y.map((y) => (
            <line key={`gy${y}`} x1={0} y1={y} x2={entry.width} y2={y} stroke="#ec4899" strokeWidth={1 / z} />
          ))}
        </svg>

        {draft && !["ink", "marker", "line", "arrow"].includes(draft.tool) && (
          <div
            className="pointer-events-none absolute border border-dashed border-teal-500"
            style={{
              left: Math.min(draft.x0, draft.x1) * z,
              top: Math.min(draft.y0, draft.y1) * z,
              width: Math.abs(draft.x1 - draft.x0) * z,
              height: Math.abs(draft.y1 - draft.y0) * z,
              background:
                draft.tool === "whiteout" ? "#fff" : draft.tool === "redact" ? "rgba(0,0,0,0.7)" : draft.tool === "highlight" ? "rgba(253,224,71,0.4)" : "rgba(45,212,191,0.08)",
            }}
          />
        )}

        {(entry.crop || p.cropping) && <CropMask crop={entry.crop} w={entry.width} h={entry.height} z={z} active={p.cropping} />}

        {interactive &&
          selectedHere.map((o) => (p.editingId === o.id ? null : <SelectionFrame key={`sel-${o.id}`} o={o} z={z} single={selectedHere.length === 1} onResize={startResize} />))}
      </div>
    </div>
  );
}

function CropMask({ crop, w, h, z, active }: { crop?: Rect; w: number; h: number; z: number; active: boolean }) {
  const c = crop ?? { x: 0, y: 0, w, h };
  const shade = active ? "rgba(0,0,0,0.45)" : "rgba(39,39,42,0.9)";
  return (
    <div className="pointer-events-none absolute inset-0" data-crop={crop ? "1" : "0"}>
      <div className="absolute left-0 right-0 top-0" style={{ height: c.y * z, background: shade }} />
      <div className="absolute bottom-0 left-0 right-0" style={{ top: (c.y + c.h) * z, background: shade }} />
      <div className="absolute left-0" style={{ top: c.y * z, height: c.h * z, width: c.x * z, background: shade }} />
      <div className="absolute right-0" style={{ top: c.y * z, height: c.h * z, left: (c.x + c.w) * z, background: shade }} />
      {active && <div className="absolute border-2 border-dashed border-teal-400" style={{ left: c.x * z, top: c.y * z, width: c.w * z, height: c.h * z }} />}
    </div>
  );
}

function SelectionFrame({ o, z, single, onResize }: { o: EditorObject; z: number; single: boolean; onResize: (e: React.PointerEvent, o: EditorObject, h: string) => void }) {
  const handle = (h: string, x: number, y: number, cursor: string) => (
    <div
      key={h}
      data-handle={h}
      onPointerDown={(e) => onResize(e, o, h)}
      className={`absolute z-30 h-3 w-3 rounded-full border-2 border-white shadow ${h === "rot" ? "bg-pink-500" : "bg-teal-500"}`}
      style={{ left: x - 6, top: y - 6, cursor, pointerEvents: "auto", touchAction: "none" }}
      title={h === "rot" ? "Drag to rotate (hold Shift to snap to 15°)" : undefined}
    />
  );
  if (o.type === "line") {
    return single ? (
      <>
        {handle("p1", o.x1 * z, o.y1 * z, "crosshair")}
        {handle("p2", o.x2 * z, o.y2 * z, "crosshair")}
      </>
    ) : (
      <div
        className="pointer-events-none absolute z-20 border border-teal-500"
        style={{ left: Math.min(o.x1, o.x2) * z - 3, top: Math.min(o.y1, o.y2) * z - 3, width: Math.abs(o.x2 - o.x1) * z + 6, height: Math.abs(o.y2 - o.y1) * z + 6 }}
      />
    );
  }
  const b = objectBounds(o);
  const isNote = o.type === "box" && o.kind === "note";
  const pad = o.type === "text" && (o.bg || o.border) ? TEXT_PAD * z + 3 : 3;
  const w = (isNote ? 20 : b.w) * z + pad * 2;
  const h = (isNote ? 20 : b.h) * z + pad * 2;
  const resizable = single && (o.type === "image" || (o.type === "box" && !isNote));
  const rotatable = single && canRotate(o);
  return (
    <div
      className="pointer-events-none absolute z-20"
      style={{ left: b.x * z - pad, top: b.y * z - pad, width: w, height: h, transform: o.rotation ? `rotate(${o.rotation}deg)` : undefined, transformOrigin: "center" }}
    >
      <div className="absolute inset-0 border border-teal-500" />
      {resizable && [handle("nw", 0, 0, "nwse-resize"), handle("ne", w, 0, "nesw-resize"), handle("sw", 0, h, "nesw-resize"), handle("se", w, h, "nwse-resize")]}
      {single && o.type === "text" && handle("se", w, h, "nwse-resize")}
      {rotatable && (
        <>
          <div className="absolute left-1/2 w-px bg-pink-500" style={{ top: -18, height: 18 }} />
          {handle("rot", w / 2, -20, "grab")}
        </>
      )}
    </div>
  );
}

export const PageView = memo(PageViewInner);
