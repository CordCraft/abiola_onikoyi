"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { BASELINE, FONT_CSS, LINE_HEIGHT, cssFont, measureTextObj } from "./fonts";
import { CHECK_PATH, CROSS_PATH } from "./export";
import { renderEntry } from "./pdfdata";
import type { BoxObj, EditorObject, FormField, LineObj, PageEntry, TextLine, TextObj, Tool } from "./types";

export type ToolStyle = {
  color: string; // text colour
  size: number;
  font: TextObj["font"];
  bold: boolean;
  italic: boolean;
  stroke: string;
  fill: string | null;
  strokeWidth: number;
  highlight: string;
  ink: string;
  inkWidth: number;
};

export type Pending = { data: string; w: number; h: number; role: "signature" | "image" } | { text: string } | null;

type Rect = { x: number; y: number; w: number; h: number };

type Props = {
  entry: PageEntry;
  index: number;
  zoom: number;
  tool: Tool;
  pdf?: PDFDocumentProxy;
  objects: EditorObject[];
  selectedId: string | null;
  editingId: string | null;
  lines?: TextLine[];
  fields?: FormField[];
  formValues: Record<string, string | boolean>;
  editedLines: Set<string>;
  hits?: Rect[];
  activeHit?: Rect | null;
  style: ToolStyle;
  pending: Pending;
  newId: () => string;
  onCanvas: (key: string, c: HTMLCanvasElement | null) => void;
  onVisible: (key: string) => void;
  onCreate: (o: EditorObject, edit?: boolean) => void;
  onUpdate: (id: string, patch: Partial<EditorObject>, record: boolean) => void;
  onSelect: (id: string | null) => void;
  onEdit: (id: string | null) => void;
  onEditLine: (line: TextLine) => void;
  onFormChange: (name: string, value: string | boolean) => void;
  onPlaced: () => void;
};

type Gesture =
  | { kind: "draw"; tool: Tool; x0: number; y0: number; pts: number[][] }
  | { kind: "move"; id: string; x0: number; y0: number; orig: EditorObject; recorded: boolean; moved: boolean }
  | { kind: "resize"; id: string; handle: string; x0: number; y0: number; orig: EditorObject; recorded: boolean }
  | null;

const DRAG_TOOLS: Tool[] = ["whiteout", "highlight", "underline", "strike", "rect", "ellipse", "line", "arrow", "link", "ink", "marker"];

export function objectBounds(o: EditorObject): Rect {
  if (o.type === "line") {
    return { x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) };
  }
  if (o.type === "ink") {
    const xs = o.points.map((p) => p[0]);
    const ys = o.points.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  if (o.type === "text") {
    const m = measureTextObj(o);
    return { x: o.x, y: o.y, w: m.w, h: m.h };
  }
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}

export function translateObject(o: EditorObject, dx: number, dy: number): Partial<EditorObject> {
  if (o.type === "line") return { x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy } as Partial<LineObj>;
  if (o.type === "ink") return { points: o.points.map((p) => [p[0] + dx, p[1] + dy]) };
  return { x: o.x + dx, y: o.y + dy } as Partial<EditorObject>;
}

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
  const gesture = useRef<Gesture>(null);
  const editRecorded = useRef<string | null>(null);
  const latest = useRef(p);
  const toPageRef = useRef<(x: number, y: number) => { x: number; y: number }>(() => ({ x: 0, y: 0 }));
  const finishDrawRef = useRef<((tool: Tool, x0: number, y0: number, x1: number, y1: number, pts: number[][]) => void) | null>(null);

  const rot = ((entry.rotation % 360) + 360) % 360;
  const innerW = entry.width * zoom;
  const innerH = entry.height * zoom;
  const swapped = rot === 90 || rot === 270;
  const outerW = swapped ? innerH : innerW;
  const outerH = swapped ? innerW : innerH;

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) => {
        const v = es.some((e) => e.isIntersecting);
        setVisible(v);
        if (v) latest.current.onVisible(entry.key);
      },
      { rootMargin: "600px 0px" },
    );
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
      } else if (g.kind === "move") {
        const dx = pt.x - g.x0;
        const dy = pt.y - g.y0;
        if (!g.moved && Math.hypot(dx, dy) * cur.zoom < 3) return;
        g.moved = true;
        cur.onUpdate(g.id, translateObject(g.orig, dx, dy), !g.recorded);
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
          const keepRatio = o.type === "image" || o.kind === "check" || o.kind === "cross" || o.kind === "dot";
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
      if (!g) return;
      if (g.kind === "draw") {
        setDraft(null);
        const pt = toPageRef.current(e.clientX, e.clientY);
        finishDrawRef.current?.(g.tool, g.x0, g.y0, pt.x, pt.y, g.pts);
      } else if (g.kind === "move" && !g.moved && g.orig.type === "text" && latest.current.tool === "text") {
        latest.current.onEdit(g.id);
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
    if (tool === "ink" || tool === "marker") {
      if (pts.length < 1) return;
      const marker = tool === "marker";
      cur.onCreate({ ...base, id: cur.newId(), type: "ink", points: pts, color: marker ? s.highlight : s.ink, width: marker ? 12 : s.inkWidth, opacity: marker ? 0.4 : 1 });
      return;
    }
    if (tool === "line" || tool === "arrow") {
      if (tiny) return;
      cur.onCreate({ ...base, id: cur.newId(), type: "line", kind: tool, x1: x0, y1: y0, x2: x1, y2: y1, color: s.stroke, width: s.strokeWidth, opacity: 1 });
      return;
    }
    if (tool === "highlight" || tool === "underline" || tool === "strike") {
      const hits = (cur.lines ?? []).filter((l) => {
        const b = lineBox(l);
        if (tiny) return x0 >= b.x && x0 <= b.x + b.w && y0 >= b.y && y0 <= b.y + b.h;
        return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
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
      stroke: kind === "whiteout" ? null : kind === "link" ? "#2563eb" : s.stroke,
      fill: kind === "whiteout" ? "#ffffff" : kind === "link" ? null : s.fill,
      strokeWidth: s.strokeWidth,
      opacity: 1,
      url: kind === "link" ? "https://" : undefined,
    };
    cur.onCreate(obj);
  }

  useLayoutEffect(() => {
    latest.current = p;
    toPageRef.current = toPage;
    finishDrawRef.current = finishDraw;
  });

  const onBackgroundDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const pt = toPage(e.clientX, e.clientY);
    const cur = latest.current;
    if (cur.pending && "text" in cur.pending) {
      e.preventDefault();
      const s = cur.style;
      cur.onCreate({ id: cur.newId(), page: entry.key, type: "text", x: pt.x, y: pt.y - s.size * LINE_HEIGHT * 0.5, text: cur.pending.text, size: s.size, font: s.font, bold: s.bold, italic: s.italic, color: s.color, opacity: 1 });
      cur.onPlaced();
      return;
    }
    if (cur.pending) {
      e.preventDefault();
      const w = cur.pending.w;
      const h = cur.pending.h;
      cur.onCreate({ id: cur.newId(), page: entry.key, type: "image", x: pt.x - w / 2, y: pt.y - h / 2, w, h, data: cur.pending.data, opacity: 1, role: cur.pending.role });
      cur.onPlaced();
      return;
    }
    if (cur.editingId) {
      cur.onEdit(null);
      if (cur.tool !== "text") return;
    }
    if (cur.tool === "select") {
      cur.onSelect(null);
      return;
    }
    if (cur.tool === "text") {
      e.preventDefault();
      const s = cur.style;
      cur.onCreate(
        {
          id: cur.newId(),
          page: entry.key,
          type: "text",
          x: pt.x,
          y: pt.y - s.size * LINE_HEIGHT * 0.5,
          text: "",
          size: s.size,
          font: s.font,
          bold: s.bold,
          italic: s.italic,
          color: s.color,
          opacity: 1,
        },
        true,
      );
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

  const interactive = (p.tool === "select" || p.tool === "text") && !p.pending;

  const startMove = (e: React.PointerEvent, o: EditorObject) => {
    if (e.button !== 0 || !interactive) return;
    e.stopPropagation();
    if (p.editingId === o.id) return;
    if (p.editingId) p.onEdit(null);
    p.onSelect(o.id);
    const pt = toPage(e.clientX, e.clientY);
    gesture.current = { kind: "move", id: o.id, x0: pt.x, y0: pt.y, orig: o, recorded: false, moved: false };
  };

  const startResize = (e: React.PointerEvent, o: EditorObject, handle: string) => {
    e.stopPropagation();
    e.preventDefault();
    const pt = toPage(e.clientX, e.clientY);
    gesture.current = { kind: "resize", id: o.id, handle, x0: pt.x, y0: pt.y, orig: o, recorded: false };
  };

  const z = zoom;
  const svgObjects = p.objects.filter((o) => o.type === "line" || o.type === "ink") as (LineObj | Extract<EditorObject, { type: "ink" }>)[];
  const htmlObjects = p.objects.filter((o) => o.type !== "line" && o.type !== "ink");
  const selected = p.objects.find((o) => o.id === p.selectedId) ?? null;

  const cursor = p.pending
    ? "copy"
    : p.tool === "select"
      ? "default"
      : p.tool === "text"
        ? "text"
        : "crosshair";

  return (
    <div
      ref={outerRef}
      data-page-key={entry.key}
      className="relative mx-auto shadow-[0_2px_18px_rgba(0,0,0,0.45)]"
      style={{ width: outerW, height: outerH }}
    >
      <div
        className="absolute select-none bg-white"
        style={{
          width: innerW,
          height: innerH,
          left: (outerW - innerW) / 2,
          top: (outerH - innerH) / 2,
          transform: rot ? `rotate(${rot}deg)` : undefined,
          cursor,
          touchAction: interactive ? "pan-x pan-y pinch-zoom" : "none",
        }}
        onPointerDown={onBackgroundDown}
      >
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
        {rendering && visible && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-zinc-400">Loading page...</div>
        )}

        {/* Search results */}
        {p.hits?.map((h, i) => (
          <div
            key={`hit-${i}`}
            className="pointer-events-none absolute rounded-[2px]"
            style={{
              left: h.x * z,
              top: h.y * z,
              width: h.w * z,
              height: h.h * z,
              background: p.activeHit === h ? "rgba(249,115,22,0.45)" : "rgba(250,204,21,0.35)",
            }}
          />
        ))}

        {/* Existing text you can click to edit */}
        {p.tool === "text" && !p.pending &&
          p.lines?.map((l) =>
            p.editedLines.has(l.id) ? null : (
              <div
                key={l.id}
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
            className: "absolute bg-sky-100/60 outline-none focus:bg-sky-100/90 focus:ring-2 focus:ring-sky-400 text-black",
            style: { left: f.x * z, top: f.y * z, width: f.w * z, height: f.h * z, fontSize: fs, pointerEvents: (interactive ? "auto" : "none") as React.CSSProperties["pointerEvents"] },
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
              <button
                key={f.id}
                type="button"
                {...common}
                aria-pressed={!!v}
                onClick={() => p.onFormChange(f.name, !v)}
                className={`${common.className} grid place-items-center font-bold leading-none`}
              >
                {v ? "✓" : ""}
              </button>
            );
          }
          if (f.kind === "radio") {
            const on = v === f.exportValue;
            return (
              <button
                key={f.id}
                type="button"
                {...common}
                onClick={() => p.onFormChange(f.name, f.exportValue ?? "")}
                className={`${common.className} grid place-items-center rounded-full`}
              >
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
            return (
              <div key={o.id}>
                {o.cover && (
                  <div
                    className="pointer-events-none absolute"
                    style={{ left: o.cover.x * z, top: o.cover.y * z, width: o.cover.w * z, height: o.cover.h * z, background: o.cover.color }}
                  />
                )}
                {editing ? (
                  <textarea
                    autoFocus
                    spellCheck
                    value={o.text}
                    wrap="off"
                    placeholder="Type here"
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
                      font: cssFont(o, z),
                      lineHeight: LINE_HEIGHT,
                      color: o.color,
                      opacity: o.opacity,
                      whiteSpace: "pre",
                    }}
                  />
                ) : (
                  <div
                    onPointerDown={(e) => startMove(e, o)}
                    onDoubleClick={() => interactive && p.onEdit(o.id)}
                    className="absolute whitespace-pre"
                    style={{
                      left: o.x * z,
                      top: o.y * z,
                      font: cssFont(o, z),
                      lineHeight: LINE_HEIGHT,
                      color: o.color,
                      opacity: o.opacity,
                      pointerEvents: interactive ? "auto" : "none",
                      cursor: interactive ? (p.tool === "text" ? "text" : "move") : undefined,
                      minWidth: 6 * z,
                      minHeight: o.size * LINE_HEIGHT * z,
                    }}
                  >
                    {o.text}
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
          };
          if (o.type === "image") {
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={o.id} src={o.data} alt="" draggable={false} onPointerDown={(e) => startMove(e, o)} className="absolute" style={style} />
            );
          }
          if (o.kind === "check" || o.kind === "cross") {
            return (
              <svg key={o.id} viewBox="0 0 24 24" className="absolute overflow-visible" style={style} onPointerDown={(e) => startMove(e, o)}>
                <rect x="0" y="0" width="24" height="24" fill="transparent" />
                <path
                  d={o.kind === "check" ? CHECK_PATH : CROSS_PATH}
                  fill="none"
                  stroke={o.stroke ?? "#000"}
                  strokeWidth={(o.strokeWidth * 24) / o.w}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            );
          }
          const box: React.CSSProperties = { ...style };
          if (o.kind === "whiteout") box.background = o.fill ?? "#fff";
          if (o.kind === "highlight") {
            box.background = o.fill ?? "#fde047";
            box.mixBlendMode = "multiply";
          }
          if (o.kind === "rect" || o.kind === "ellipse") {
            box.background = o.fill ?? "transparent";
            box.border = o.stroke ? `${o.strokeWidth * z}px solid ${o.stroke}` : undefined;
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
          return (
            <div key={o.id} className="absolute" style={box} onPointerDown={(e) => startMove(e, o)} title={o.kind === "link" ? o.url : undefined}>
              {o.kind === "link" && (
                <span className="pointer-events-none absolute -top-4 left-0 max-w-[220px] truncate rounded bg-blue-600 px-1 text-[10px] leading-4 text-white">
                  {o.url}
                </span>
              )}
            </div>
          );
        })}

        {/* Lines, arrows and ink */}
        <svg className="pointer-events-none absolute inset-0 overflow-visible" width={innerW} height={innerH} viewBox={`0 0 ${entry.width} ${entry.height}`}>
          {svgObjects.map((o) => {
            const ev = {
              onPointerDown: (e: React.PointerEvent) => startMove(e, o),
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
                <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.color} strokeWidth={o.width} strokeLinecap="round" />
                {o.kind === "arrow" &&
                  [-1, 1].map((s) => {
                    const a = ang + Math.PI + s * 0.45;
                    return (
                      <line key={s} x1={o.x2} y1={o.y2} x2={o.x2 + Math.cos(a) * len} y2={o.y2 + Math.sin(a) * len} stroke={o.color} strokeWidth={o.width} strokeLinecap="round" />
                    );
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
                draft.tool === "whiteout" ? "#fff" : draft.tool === "highlight" ? "rgba(253,224,71,0.4)" : "rgba(45,212,191,0.08)",
            }}
          />
        )}

        {/* Selection */}
        {selected && p.editingId !== selected.id && interactive && (
          <SelectionFrame o={selected} z={z} onResize={startResize} />
        )}
      </div>
    </div>
  );
}

function SelectionFrame({ o, z, onResize }: { o: EditorObject; z: number; onResize: (e: React.PointerEvent, o: EditorObject, h: string) => void }) {
  const handle = (h: string, x: number, y: number, cursor: string) => (
    <div
      key={h}
      onPointerDown={(e) => onResize(e, o, h)}
      className="absolute z-30 h-3 w-3 rounded-full border-2 border-white bg-teal-500 shadow"
      style={{ left: x - 6, top: y - 6, cursor, pointerEvents: "auto" }}
    />
  );
  if (o.type === "line") {
    return (
      <>
        {handle("p1", o.x1 * z, o.y1 * z, "crosshair")}
        {handle("p2", o.x2 * z, o.y2 * z, "crosshair")}
      </>
    );
  }
  const b = objectBounds(o);
  const pad = 3;
  const x = b.x * z - pad;
  const y = b.y * z - pad;
  const w = b.w * z + pad * 2;
  const h = b.h * z + pad * 2;
  const resizable = o.type === "box" || o.type === "image";
  return (
    <>
      <div className="pointer-events-none absolute z-20 border border-teal-500" style={{ left: x, top: y, width: w, height: h }} />
      {resizable && [handle("nw", x, y, "nwse-resize"), handle("ne", x + w, y, "nesw-resize"), handle("sw", x, y + h, "nesw-resize"), handle("se", x + w, y + h, "nwse-resize")]}
      {o.type === "text" && handle("se", x + w, y + h, "nwse-resize")}
    </>
  );
}

export const PageView = memo(PageViewInner);

export { BASELINE, FONT_CSS };
