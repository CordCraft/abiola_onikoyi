"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ExportOptions, HFPosition } from "./types";

export const DEFAULT_EXPORT: ExportOptions = {
  fileName: "document",
  pageRange: "",
  flattenForms: false,
  hfText: "",
  hfPosition: "none",
  hfStart: 1,
  watermark: "",
  watermarkImage: null,
  watermarkOpacity: 0.18,
  watermarkAngle: "diagonal",
  compress: "none",
  grayscale: false,
  pageSize: "keep",
  split: "none",
  splitEvery: 2,
  title: "",
  author: "",
  subject: "",
  keywords: "",
};

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

// The listener is added once: re-adding it on every render would drop it mid-dispatch when another
// keydown handler re-renders the editor first, so Escape would never arrive.
function useEscape(onClose: () => void) {
  const ref = useRef(onClose);
  useLayoutEffect(() => {
    ref.current = onClose;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") ref.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export function PasswordPrompt({ name, wrong, onSubmit, onCancel }: { name: string; wrong: boolean; onSubmit: (p: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="fixed inset-0 z-[96] grid place-items-center bg-black/60 p-4">
      <form
        role="dialog"
        aria-label="Password"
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
          aria-label="Password"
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

const SHORTCUTS: [string, string][] = [
  ["V", "Select"],
  ["T", "Text (click existing text to edit it)"],
  ["S", "Signature"],
  ["W / X", "Whiteout / Redact"],
  ["H", "Highlight"],
  ["N", "Comment (sticky note)"],
  ["R / E / L / A", "Rectangle / Ellipse / Line / Arrow"],
  ["P", "Freehand pen"],
  ["K", "Link"],
  ["Ctrl + Z / Ctrl + Y", "Undo / Redo"],
  ["Ctrl + C / Ctrl + V", "Copy / Paste (also pastes images)"],
  ["Ctrl + D", "Duplicate"],
  ["Ctrl + A", "Select everything on this page"],
  ["Ctrl + ] / Ctrl + [", "Bigger / smaller text"],
  ["Ctrl + F", "Find and replace"],
  ["Ctrl + S", "Download"],
  ["Ctrl + P", "Print"],
  ["Arrows (Shift for 10)", "Nudge the selection"],
  ["Shift + click / drag", "Select several objects"],
  ["Shift while rotating", "Snap to 15 degrees"],
  ["Alt while dragging", "Turn off snapping"],
  ["Delete", "Delete the selection"],
  ["Ctrl + wheel / pinch", "Zoom"],
  ["?", "This list"],
  ["Esc", "Cancel, close menus"],
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-[88] grid place-items-center bg-black/60 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Keyboard shortcuts" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Keyboard shortcuts</h2>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>
        <p className="mt-1 text-xs text-zinc-500">On a Mac, use Cmd instead of Ctrl.</p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {SHORTCUTS.map(([k, v]) => (
            <div key={k} className="contents">
              <dt>
                <kbd className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-xs text-zinc-200">{k}</kbd>
              </dt>
              <dd className="text-zinc-300">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function ExportDialog({
  opts,
  setOpts,
  pageCount,
  hasForms,
  hasRedactions,
  originalSize,
  busy,
  onClose,
  onRun,
}: {
  opts: ExportOptions;
  setOpts: (fn: (o: ExportOptions) => ExportOptions) => void;
  pageCount: number;
  hasForms: boolean;
  hasRedactions: boolean;
  originalSize: number;
  busy: boolean;
  onClose: () => void;
  onRun: (kind: "pdf" | "images" | "text" | "print") => void;
}) {
  useEscape(onClose);
  const [more, setMore] = useState(false);
  const set = <K extends keyof ExportOptions>(k: K, v: ExportOptions[K]) => setOpts((o) => ({ ...o, [k]: v }));
  const field = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-teal-400";
  const preset = (pos: HFPosition, text: string) => setOpts((o) => ({ ...o, hfPosition: pos, hfText: text }));
  return (
    <div className="fixed inset-0 z-[85] grid place-items-center bg-black/60 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Download" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Download your PDF</h2>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>
        {originalSize > 0 && <p className="mt-1 text-xs text-zinc-500">Original size {formatBytes(originalSize)}. You will see the new size when it is ready.</p>}
        <div className="mt-4 grid gap-4 text-sm">
          <label className="grid gap-1">
            <span className="text-zinc-400">File name</span>
            <div className="flex items-center gap-1">
              <input value={opts.fileName} onChange={(e) => set("fileName", e.target.value)} className={`${field} flex-1`} aria-label="File name" />
              <span className="text-zinc-500">.pdf</span>
            </div>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              <span className="text-zinc-400">Pages (empty = all {pageCount})</span>
              <input value={opts.pageRange} onChange={(e) => set("pageRange", e.target.value)} placeholder="e.g. 1-3, 5" className={field} aria-label="Pages" />
            </label>
            <label className="grid gap-1">
              <span className="text-zinc-400">Split into</span>
              <div className="flex gap-1">
                <select value={opts.split} onChange={(e) => set("split", e.target.value as ExportOptions["split"])} className={`${field} flex-1`} aria-label="Split">
                  <option value="none">One PDF</option>
                  <option value="each">One PDF per page (.zip)</option>
                  <option value="every">A PDF every N pages (.zip)</option>
                </select>
                {opts.split === "every" && (
                  <input
                    type="number"
                    min={1}
                    value={opts.splitEvery}
                    onChange={(e) => set("splitEvery", Math.max(1, Number(e.target.value) || 1))}
                    className={`${field} w-16`}
                    aria-label="Pages per file"
                  />
                )}
              </div>
            </label>
          </div>

          <fieldset className="grid gap-2 rounded-lg border border-zinc-800 p-3">
            <legend className="px-1 text-zinc-400">Header or footer</legend>
            <div className="flex flex-wrap gap-1 text-xs">
              {(
                [
                  ["None", "none", ""],
                  ["1", "bottom-center", "{page}"],
                  ["Page 1 of 9", "bottom-center", "Page {page} of {total}"],
                  ["1 / 9 right", "bottom-right", "{page} / {total}"],
                  ["Date top right", "top-right", "{date}"],
                ] as const
              ).map(([label, pos, text]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => preset(pos, text)}
                  className={`rounded-full border px-2 py-0.5 ${opts.hfPosition === pos && opts.hfText === text ? "border-teal-400 text-teal-300" : "border-zinc-700 text-zinc-300 hover:border-zinc-500"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <input
                value={opts.hfText}
                onChange={(e) => setOpts((o) => ({ ...o, hfText: e.target.value, hfPosition: o.hfPosition === "none" && e.target.value ? "bottom-center" : o.hfPosition }))}
                placeholder="Text, e.g. Page {page} of {total}"
                className={field}
                aria-label="Header or footer text"
              />
              <select value={opts.hfPosition} onChange={(e) => set("hfPosition", e.target.value as HFPosition)} className={field} aria-label="Position">
                <option value="none">Off</option>
                <option value="top-left">Top left</option>
                <option value="top-center">Top centre</option>
                <option value="top-right">Top right</option>
                <option value="bottom-left">Bottom left</option>
                <option value="bottom-center">Bottom centre</option>
                <option value="bottom-right">Bottom right</option>
              </select>
              <label className="flex items-center gap-1 text-xs text-zinc-400">
                Start at
                <input type="number" value={opts.hfStart} onChange={(e) => set("hfStart", Number(e.target.value) || 1)} className={`${field} w-16`} aria-label="Start number" />
              </label>
            </div>
            <span className="text-xs text-zinc-500">Use {"{page}"}, {"{total}"} and {"{date}"} anywhere in the text.</span>
          </fieldset>

          <fieldset className="grid gap-2 rounded-lg border border-zinc-800 p-3">
            <legend className="px-1 text-zinc-400">Watermark</legend>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <input value={opts.watermark} onChange={(e) => set("watermark", e.target.value)} placeholder="Text, e.g. CONFIDENTIAL" className={field} aria-label="Watermark text" />
              <label className="cursor-pointer rounded-md border border-zinc-700 px-2 py-1.5 text-center text-xs text-zinc-300 hover:border-zinc-500">
                {opts.watermarkImage ? "Change logo" : "Or use a logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => set("watermarkImage", String(r.result));
                    r.readAsDataURL(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            {opts.watermarkImage && (
              <div className="flex items-center gap-2 text-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={opts.watermarkImage} alt="Watermark logo" className="h-8 rounded bg-white p-0.5" />
                <button type="button" onClick={() => set("watermarkImage", null)} className="text-rose-300 underline">
                  Remove logo
                </button>
              </div>
            )}
            {(opts.watermark || opts.watermarkImage) && (
              <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400">
                <label className="flex items-center gap-1">
                  <input type="radio" checked={opts.watermarkAngle === "diagonal"} onChange={() => set("watermarkAngle", "diagonal")} /> Diagonal
                </label>
                <label className="flex items-center gap-1">
                  <input type="radio" checked={opts.watermarkAngle === "horizontal"} onChange={() => set("watermarkAngle", "horizontal")} /> Straight
                </label>
                <label className="flex items-center gap-1">
                  Strength
                  <input type="range" min={0.05} max={0.6} step={0.01} value={opts.watermarkOpacity} onChange={(e) => set("watermarkOpacity", Number(e.target.value))} aria-label="Watermark strength" />
                </label>
              </div>
            )}
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              <span className="text-zinc-400">Compression</span>
              <select value={opts.compress} onChange={(e) => set("compress", e.target.value as ExportOptions["compress"])} className={field} aria-label="Compression">
                <option value="none">None (keeps text selectable)</option>
                <option value="high">Light (high quality)</option>
                <option value="medium">Medium</option>
                <option value="low">Strong (smallest file)</option>
              </select>
            </label>
            <label className="grid gap-1">
              <span className="text-zinc-400">Page size</span>
              <select value={opts.pageSize} onChange={(e) => set("pageSize", e.target.value as ExportOptions["pageSize"])} className={field} aria-label="Page size">
                <option value="keep">Keep as is</option>
                <option value="a4">Fit every page to A4</option>
                <option value="letter">Fit every page to US Letter</option>
              </select>
            </label>
          </div>
          {(opts.compress !== "none" || opts.grayscale) && (
            <span className="-mt-2 text-xs text-amber-300/90">This turns each page into an image. Best for scans and photos. Text will no longer be selectable.</span>
          )}
          {opts.pageSize !== "keep" && <span className="-mt-2 text-xs text-amber-300/90">Resizing draws each page onto a new sheet, so links, comments and form fields become part of the page.</span>}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={opts.grayscale} onChange={(e) => set("grayscale", e.target.checked)} />
            <span>Black and white (greyscale)</span>
          </label>
          {hasForms && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={opts.flattenForms} onChange={(e) => set("flattenForms", e.target.checked)} />
              <span>Flatten form fields (answers can no longer be changed)</span>
            </label>
          )}
          {hasRedactions && (
            <p className="rounded-md bg-zinc-950 px-3 py-2 text-xs text-zinc-300">
              Pages with redactions are saved as images so the hidden content is gone for good.
            </p>
          )}

          <button type="button" onClick={() => setMore((m) => !m)} className="justify-self-start text-xs text-teal-300 underline" aria-expanded={more}>
            {more ? "Hide document details" : "Document details (title, author, keywords)"}
          </button>
          {more && (
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["title", "Title"],
                  ["author", "Author"],
                  ["subject", "Subject"],
                  ["keywords", "Keywords (comma separated)"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="grid gap-1">
                  <span className="text-xs text-zinc-400">{label}</span>
                  <input value={opts[k]} onChange={(e) => set(k, e.target.value)} className={field} aria-label={label} />
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => onRun("print")} className="rounded-md px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">
            Print
          </button>
          <button type="button" disabled={busy} onClick={() => onRun("text")} className="rounded-md px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">
            Text (.txt)
          </button>
          <button type="button" disabled={busy} onClick={() => onRun("images")} className="rounded-md px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">
            Images (.zip)
          </button>
          <button type="button" disabled={busy} onClick={() => onRun("pdf")} className="rounded-md bg-teal-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-teal-400 disabled:opacity-40">
            Download PDF
          </button>
        </div>
      </div>
    </div>
  );
}
