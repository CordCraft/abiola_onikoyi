import { measureTextObj } from "./fonts";
import type { EditorObject, LineObj } from "./types";

export type Rect = { x: number; y: number; w: number; h: number };

// Text boxes with a background or border get this much padding around the glyphs.
export const TEXT_PAD = 3;

export function textHasFrame(o: EditorObject) {
  return o.type === "text" && (!!o.bg || !!o.border);
}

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

export function rectsIntersect(a: Rect, b: Rect) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function canRotate(o: EditorObject) {
  return o.type === "text" || o.type === "image" || (o.type === "box" && !["link", "note", "field-text", "field-check", "redact", "highlight", "whiteout"].includes(o.kind));
}

export function dashArray(dash: string | undefined, width: number): number[] | undefined {
  if (dash === "dashed") return [width * 3, width * 2];
  if (dash === "dotted") return [width * 0.01, width * 2];
  return undefined;
}

export function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join("")
    .slice(0, 4);
}
