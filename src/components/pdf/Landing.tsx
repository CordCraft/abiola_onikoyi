"use client";

import Link from "next/link";
import { Icon, type IconName } from "./icons";
import { PDF_FAQ, PDF_HOWTO } from "./faq";

const FEATURES: [IconName, string, string][] = [
  ["edit", "Edit existing text", "Click any line or a whole paragraph to change it. Font, size and colour are matched. Align, space lines, underline and search and replace across the file."],
  ["sign", "Sign documents", "Type, draw or upload your signature. Initials are made from your name. Everything is remembered on your device only."],
  ["form", "Fill and create forms", "Type into form fields, jump to the next empty one, flatten answers, or add new text fields and checkboxes to any PDF."],
  ["scan", "Scanned PDFs (OCR)", "Turn a scan into editable, searchable text right in your browser. Or scan paper with your phone camera."],
  ["highlight", "Annotate and comment", "Highlight, underline, strike through, draw, add sticky notes, stamps like Approved or Paid, shapes, arrows and links."],
  ["redact", "Redact for real", "Black out private details. The content under a redaction is removed for good, not just hidden."],
  ["pages", "Organise pages", "Drag to reorder, select several to rotate or delete, crop, insert blank pages and drop more PDFs or photos in anywhere."],
  ["download", "Export your way", "Headers and footers, page numbers, text or logo watermarks, compression, greyscale, A4 or Letter, split into files, images or text."],
  ["lock", "Private by design", "Nothing is uploaded. Your work autosaves in your own browser, so a closed tab loses nothing."],
];

export function Landing({
  busy,
  error,
  resume,
  onOpen,
  onBlank,
  onPhotos,
  onCamera,
  onResume,
  onDiscard,
  dragOver,
}: {
  busy: string | null;
  error: string | null;
  resume: { name: string; savedAt: number; pages: number } | null;
  onOpen: () => void;
  onBlank: () => void;
  onPhotos: () => void;
  onCamera: () => void;
  onResume: () => void;
  onDiscard: () => void;
  dragOver: boolean;
}) {
  return (
    <main className="mx-auto max-w-5xl px-6 pb-20">
      <section className="pt-8 text-center">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Free <span className="gradient-text">PDF editor</span>
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-zinc-400">
          Edit the text already in your PDF, sign it, fill in forms, highlight, comment, redact, add images and reorganise pages. Free online, with no sign-up, no watermark and no limits. Your
          file never leaves your device.
        </p>
      </section>

      {resume && (
        <section className="mx-auto mt-8 flex max-w-3xl flex-wrap items-center gap-3 rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-3 text-sm" aria-label="Unfinished work">
          <Icon name="save" />
          <span className="min-w-0 flex-1">
            Pick up where you left off: <strong className="text-zinc-100">{resume.name}</strong>
            <span className="text-zinc-400">
              {" "}
              ({resume.pages} page{resume.pages === 1 ? "" : "s"}, saved {timeAgo(resume.savedAt)})
            </span>
          </span>
          <button type="button" onClick={onResume} className="rounded-md bg-teal-500 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-teal-400">
            Resume
          </button>
          <button type="button" onClick={onDiscard} className="rounded-md px-2 py-1.5 text-zinc-300 hover:bg-zinc-800">
            Discard
          </button>
        </section>
      )}

      <DropZone hover={dragOver} busy={busy} error={error} onOpen={onOpen} onBlank={onBlank} onPhotos={onPhotos} onCamera={onCamera} />

      <section className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Features">
        {FEATURES.map(([icon, title, body]) => (
          <div key={title} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
            <div className="flex items-center gap-2 text-teal-300">
              <Icon name={icon} />
              <h2 className="font-semibold text-zinc-100">{title}</h2>
            </div>
            <p className="mt-2 text-sm leading-6 text-zinc-400">{body}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto mt-16 max-w-3xl text-sm leading-7 text-zinc-400">
        <h2 className="text-xl font-semibold text-zinc-100">{PDF_HOWTO.name}</h2>
        <ol className="mt-4 list-decimal space-y-2 pl-5">
          {PDF_HOWTO.steps.map((s) => (
            <li key={s.name}>
              <strong className="text-zinc-200">{s.name}.</strong> {s.text}
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto mt-16 max-w-3xl space-y-6 text-sm leading-7 text-zinc-400">
        <h2 className="text-xl font-semibold text-zinc-100">Questions</h2>
        {PDF_FAQ.map((f) => (
          <div key={f.q}>
            <h3 className="font-medium text-zinc-200">{f.q}</h3>
            <p>{f.a}</p>
          </div>
        ))}
        <p className="pt-4 text-xs text-zinc-500">
          Built by{" "}
          <Link href="/" className="underline hover:text-zinc-300">
            Abiola Onikoyi
          </Link>
          . Free for everyone, for good.
        </p>
      </section>
    </main>
  );
}

function DropZone({ hover, busy, error, onOpen, onBlank, onPhotos, onCamera }: { hover: boolean; busy: string | null; error: string | null; onOpen: () => void; onBlank: () => void; onPhotos: () => void; onCamera: () => void }) {
  const btn = "rounded-md border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:border-teal-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-400";
  return (
    <section className={`mx-auto mt-10 max-w-3xl rounded-2xl border-2 border-dashed p-10 text-center transition ${hover ? "border-teal-400 bg-teal-500/10" : "border-zinc-700 bg-zinc-900/50"}`}>
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-teal-500/15 text-teal-300">
        <Icon name="upload" size={26} />
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="mt-5 rounded-lg bg-teal-500 px-6 py-3 text-base font-semibold text-zinc-950 shadow-lg shadow-teal-500/20 hover:bg-teal-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300"
      >
        Choose a PDF to edit
      </button>
      <p className="mt-3 text-sm text-zinc-500">or drop it anywhere on this page</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
        <button type="button" onClick={onBlank} className={btn}>
          Start from a blank page
        </button>
        <button type="button" onClick={onPhotos} className={btn}>
          Turn photos into a PDF
        </button>
        <button type="button" onClick={onCamera} className={`${btn} inline-flex items-center gap-1.5`}>
          <Icon name="camera" size={15} /> Scan with your camera
        </button>
      </div>
      {busy && (
        <p className="mt-4 text-sm text-teal-300" role="status">
          {busy}
        </p>
      )}
      {error && (
        <p className="mt-4 text-sm text-rose-300" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function timeAgo(t: number) {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} days ago`;
}
