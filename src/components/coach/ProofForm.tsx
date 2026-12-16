"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { COACHING, COMPANY_SIZES, SLOT_STORAGE_KEY } from "@/content/coaching";
import { attribution } from "./track";

// Step 3 of booking: after paying, the client uploads proof. Images are
// downscaled in the browser (receipts stay readable at 1600px); PDFs go as-is
// up to 3 MB. On success the client lands on their private status page.

const MAX_PDF_BYTES = 3 * 1024 * 1024;

async function imageToDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Could not read that image. Try a PNG or JPG screenshot."));
      i.src = url;
    });
    const max = 1600;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not process that image.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read that file."));
    r.readAsDataURL(file);
  });
}

const field =
  "mt-2 w-full border-b ed-rule bg-transparent py-2 text-[15px] text-[var(--ed-ink)] outline-none placeholder:text-[var(--ed-dim)] focus:border-[var(--ed-signal)]";

function subscribeSlot(cb: () => void) {
  window.addEventListener("coach-slot", cb);
  return () => window.removeEventListener("coach-slot", cb);
}

export function ProofForm() {
  const storedSlot = useSyncExternalStore(
    subscribeSlot,
    () => sessionStorage.getItem(SLOT_STORAGE_KEY) ?? "",
    () => "",
  );
  const opened = useRef(0);
  const [file, setFile] = useState<{ data: string; name: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(f: File | undefined) {
    setError(null);
    setFile(null);
    if (!f) return;
    setReading(true);
    try {
      if (f.type === "application/pdf") {
        if (f.size > MAX_PDF_BYTES) throw new Error("That PDF is over 3 MB. A screenshot of the receipt works too.");
        setFile({ data: await fileToDataUrl(f), name: f.name });
      } else if (f.type.startsWith("image/")) {
        setFile({ data: await imageToDataUrl(f), name: f.name });
      } else {
        throw new Error("Please attach a photo, screenshot or PDF.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that file.");
    } finally {
      setReading(false);
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    if (!file) {
      setError("Please attach your proof of payment.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/coaching/proof", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: fd.get("name"),
          email: fd.get("email"),
          channel: fd.get("channel"),
          reference: fd.get("reference"),
          preferredSlot: fd.get("preferredSlot"),
          goal: fd.get("goal"),
          role: fd.get("role"),
          companySize: fd.get("companySize"),
          website: fd.get("website"),
          elapsedMs: opened.current ? Date.now() - opened.current : 0,
          ...attribution(),
          proofData: file.data,
          proofName: file.name,
        }),
      });
      const out = (await res.json().catch(() => ({}))) as { token?: string | null; error?: string };
      if (!res.ok) throw new Error(out.error || "Something went wrong. Please try again.");
      sessionStorage.removeItem(SLOT_STORAGE_KEY);
      window.location.href = out.token ? `/ai-coach/booking/${out.token}` : "/ai-coach";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      onFocus={() => {
        if (!opened.current) opened.current = Date.now();
      }}
      className="grid gap-x-10 gap-y-7 sm:grid-cols-2"
    >
      <label className="block">
        <span className="ed-label">Your name</span>
        <input name="name" required maxLength={120} autoComplete="name" className={field} />
      </label>
      <label className="block">
        <span className="ed-label">E-mail for your booking link</span>
        <input name="email" type="email" required maxLength={200} autoComplete="email" className={field} />
      </label>
      <label className="block">
        <span className="ed-label">Paid with</span>
        <select name="channel" required defaultValue="" className={`${field} [&>option]:text-black`}>
          <option value="" disabled>
            Choose one
          </option>
          {COACHING.payments
            .filter((p) => p.href || p.payTo)
            .map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
        </select>
      </label>
      <label className="block">
        <span className="ed-label">Transaction reference (optional)</span>
        <input name="reference" maxLength={200} placeholder="e.g. Paystack ref, Wise ID, tx hash" className={field} />
      </label>
      <label className="block sm:col-span-2">
        <span className="ed-label">Time you would like (optional)</span>
        <input
          name="preferredSlot"
          maxLength={240}
          key={storedSlot}
          defaultValue={storedSlot}
          placeholder="Pick a slot above, or type one"
          className={field}
        />
      </label>
      <label className="block">
        <span className="ed-label">What do you do?</span>
        <input
          name="role"
          required
          maxLength={200}
          autoComplete="organization-title"
          placeholder="e.g. Owner of a cleaning company, HR lead at a bank"
          className={field}
        />
      </label>
      <label className="block">
        <span className="ed-label">Size of your team</span>
        <select name="companySize" required defaultValue="" className={`${field} [&>option]:text-black`}>
          <option value="" disabled>
            Choose one
          </option>
          {COMPANY_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <label className="block sm:col-span-2">
        <span className="ed-label">What do you want AI to take off your plate?</span>
        <textarea
          name="goal"
          required
          rows={2}
          maxLength={1000}
          placeholder="The task, report or headache you would hand over first"
          className={`${field} resize-none`}
        />
      </label>
      <label className="hidden" aria-hidden="true">
        Website <input name="website" tabIndex={-1} autoComplete="off" />
      </label>

      <div className="sm:col-span-2">
        <span className="ed-label">Proof of payment</span>
        <label className="mt-3 flex cursor-pointer flex-wrap items-center gap-4 border ed-rule border-dashed px-5 py-5 transition-colors hover:border-[var(--ed-ink)]">
          <input
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <span className="font-mono text-[11px] uppercase tracking-wider ed-signal">{file ? "Change file" : "Attach"}</span>
          <span className="text-sm ed-mute">
            {reading ? "Reading..." : file ? file.name : "Screenshot, photo or PDF of the receipt (max 3 MB)"}
          </span>
        </label>
      </div>

      <div className="flex flex-col gap-4 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-md text-xs leading-relaxed ed-dim">
          Your proof is seen only by Abiola. Once the payment is confirmed you get an e-mail with your private booking
          link, usually within a few hours.
        </p>
        <button type="submit" disabled={busy || reading} className="ed-btn shrink-0 justify-center disabled:opacity-50">
          {busy ? "Sending..." : "Send proof"} <span className="ed-arrow">→</span>
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm ed-signal sm:col-span-2">
          {error}
        </p>
      )}
    </form>
  );
}
