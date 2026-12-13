"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SIGNATURE_FONTS, loadEditorFonts } from "./fonts";
import { initialsOf } from "./geometry";

const NAME_KEY = "pdfe-name";
function savedName() {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

const STORE = "pdfe-signatures";
const INK = ["#111827", "#1d4ed8", "#b91c1c"];

export function loadSavedSignatures(): string[] {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as string[]).filter((s) => typeof s === "string") : [];
  } catch {
    return [];
  }
}

function saveSignature(data: string) {
  try {
    const list = [data, ...loadSavedSignatures().filter((s) => s !== data)].slice(0, 6);
    localStorage.setItem(STORE, JSON.stringify(list));
  } catch {
    /* storage full or blocked: the signature still gets placed */
  }
}

// Crop a canvas to its non-transparent pixels and return a PNG data URL.
function trimCanvas(src: HTMLCanvasElement): string | null {
  const ctx = src.getContext("2d")!;
  const { width, height } = src;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width,
    minY = height,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const pad = 4;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const out = document.createElement("canvas");
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext("2d")!.drawImage(src, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

export function SignatureModal({
  title,
  initials = false,
  onClose,
  onPick,
}: {
  title: string;
  initials?: boolean;
  onClose: () => void;
  onPick: (dataUrl: string) => void;
}) {
  const [tab, setTab] = useState<"type" | "draw" | "upload">("type");
  const [name, setName] = useState(savedName);
  // Initials are made from the typed name, so people type it once for both.
  const shown = initials ? initialsOf(name) : name;
  const [fontIdx, setFontIdx] = useState(0);
  const [ink, setInk] = useState(INK[0]);
  const [saved, setSaved] = useState<string[]>(() => loadSavedSignatures());
  const [hasInk, setHasInk] = useState(false);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [remember, setRemember] = useState(true);
  const drawRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    loadEditorFonts();
  }, []);

  useEffect(() => {
    if (tab !== "draw") return;
    const c = drawRef.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = rect.width * dpr;
    c.height = rect.height * dpr;
    setHasInk(false);
  }, [tab]);

  // Added once (see useEscape in Dialogs.tsx for why).
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  };

  const finish = (data: string | null) => {
    if (!data) return;
    if (remember) saveSignature(data);
    onPick(data);
  };

  const fromTyped = () => {
    if (!shown.trim()) return;
    try {
      localStorage.setItem(NAME_KEY, name.trim());
    } catch {
      /* ignore */
    }
    const c = document.createElement("canvas");
    const fam = SIGNATURE_FONTS[fontIdx].family;
    const size = 120;
    const ctx = c.getContext("2d")!;
    ctx.font = `${size}px '${fam}'`;
    c.width = Math.ceil(ctx.measureText(shown).width + 60);
    c.height = Math.ceil(size * 1.8);
    ctx.font = `${size}px '${fam}'`;
    ctx.fillStyle = ink;
    ctx.textBaseline = "middle";
    ctx.fillText(shown, 30, c.height / 2);
    finish(trimCanvas(c));
  };

  const fromUpload = async () => {
    if (!uploaded) return;
    const img = new Image();
    img.src = uploaded;
    await img.decode();
    const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    if (removeBg) {
      const d = ctx.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) {
        const lum = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3;
        if (lum > 200) d.data[i + 3] = Math.max(0, Math.round(((255 - lum) / 55) * 255));
      }
      ctx.putImageData(d, 0, 0);
    }
    finish(trimCanvas(c));
  };

  const tabBtn = (id: typeof tab, label: string) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === id ? "bg-teal-500 text-zinc-950" : "text-zinc-300 hover:bg-zinc-800"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={title} className="w-full max-w-lg rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-zinc-400 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>

        {saved.length > 0 && (
          <div className="mt-4">
            <p className="text-xs uppercase tracking-wide text-zinc-400">Saved on this device</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {saved.map((s) => (
                <div key={s.slice(-40)} className="group relative">
                  <button type="button" onClick={() => onPick(s)} className="h-14 w-28 rounded-md border border-zinc-700 bg-white p-1 hover:border-teal-400">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s} alt="Saved signature" className="h-full w-full object-contain" />
                  </button>
                  <button
                    type="button"
                    aria-label="Forget this signature"
                    onClick={() => {
                      const next = saved.filter((x) => x !== s);
                      setSaved(next);
                      try {
                        localStorage.setItem(STORE, JSON.stringify(next));
                      } catch {
                        /* ignore */
                      }
                    }}
                    className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 rounded-full bg-zinc-700 text-xs text-white group-hover:block"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 flex gap-1 rounded-lg bg-zinc-950 p-1">
          {tabBtn("type", "Type")}
          {tabBtn("draw", "Draw")}
          {tabBtn("upload", "Upload image")}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <span className="text-xs text-zinc-400">Ink</span>
          {INK.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Ink ${c}`}
              onClick={() => setInk(c)}
              className={`h-6 w-6 rounded-full border-2 ${ink === c ? "border-teal-400" : "border-zinc-700"}`}
              style={{ background: c }}
            />
          ))}
        </div>

        {tab === "type" && (
          <div className="mt-3 space-y-3">
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={initials ? "Type your full name (initials are made for you)" : "Type your name"}
              aria-label="Your name"
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-teal-400"
            />
            <div className="grid gap-2">
              {SIGNATURE_FONTS.map((f, i) => (
                <button
                  key={f.family}
                  type="button"
                  onClick={() => setFontIdx(i)}
                  className={`flex h-16 items-center rounded-md border bg-white px-4 text-left text-3xl ${fontIdx === i ? "border-teal-400 ring-2 ring-teal-400/40" : "border-zinc-700"}`}
                  style={{ fontFamily: `'${f.family}'`, color: ink }}
                >
                  {shown || (initials ? "AB" : "Your signature")}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === "draw" && (
          <div className="mt-3">
            <canvas
              ref={drawRef}
              className="h-44 w-full touch-none rounded-md border border-zinc-700 bg-white"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drawing.current = point(e);
              }}
              onPointerMove={(e) => {
                if (!drawing.current) return;
                const p = point(e);
                const ctx = e.currentTarget.getContext("2d")!;
                ctx.strokeStyle = ink;
                ctx.lineWidth = 3 * (window.devicePixelRatio || 1);
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                ctx.beginPath();
                ctx.moveTo(drawing.current.x, drawing.current.y);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
                drawing.current = p;
                setHasInk(true);
              }}
              onPointerUp={() => (drawing.current = null)}
            />
            <div className="mt-1 flex justify-between text-xs text-zinc-400">
              <span>Sign with your mouse, finger or stylus</span>
              <button
                type="button"
                className="hover:text-white"
                onClick={() => {
                  const c = drawRef.current!;
                  c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
                  setHasInk(false);
                }}
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {tab === "upload" && (
          <div className="mt-3 space-y-2">
            <label className="flex h-32 cursor-pointer items-center justify-center rounded-md border border-dashed border-zinc-600 bg-zinc-950 text-sm text-zinc-400 hover:border-teal-400">
              {uploaded ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={uploaded} alt="Uploaded signature" className="max-h-28 max-w-full object-contain" />
              ) : (
                "Choose a photo or scan of your signature"
              )}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const r = new FileReader();
                  r.onload = () => setUploaded(String(r.result));
                  r.readAsDataURL(f);
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} />
              Remove the white background
            </label>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-zinc-400">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember on this device only
          </label>
          <button
            type="button"
            disabled={(tab === "type" && !shown.trim()) || (tab === "draw" && !hasInk) || (tab === "upload" && !uploaded)}
            onClick={() => {
              if (tab === "type") fromTyped();
              else if (tab === "draw") finish(trimCanvas(drawRef.current!));
              else fromUpload();
            }}
            className="rounded-md bg-teal-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-teal-400 disabled:opacity-40"
          >
            Use it
          </button>
        </div>
      </div>
    </div>
  );
}
