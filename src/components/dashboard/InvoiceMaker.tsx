"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Inter, Dancing_Script } from "next/font/google";

const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
const script = Dancing_Script({ subsets: ["latin"], weight: ["500"] });

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

type Item = {
  id: string;
  title: string;
  details: string; // one detail per line; first line may be a heading like "Details:"
  qty: string;
  price: string;
};

type Invoice = {
  id: string;
  logo: string | null; // data URL; null = built-in droplet mark
  showLogo: boolean;
  company: string;
  address: string;
  contact: string;
  website: string;
  title: string;
  numberLabel: string;
  number: string;
  toLabel: string;
  to: string;
  dateLabel: string;
  date: string;
  dueLabel: string;
  dueDate: string;
  colDescription: string;
  colQty: string;
  colPrice: string;
  colSubtotal: string;
  items: Item[];
  currency: string;
  decimals: number;
  subtotalLabel: string;
  vatLabel: string;
  vatRate: string;
  totalLabel: string;
  paymentTitle: string;
  paymentLines: string; // one line per row, e.g. "Bank Name: ..."
  signatureText: string;
  signatureImage: string | null;
  signatureTitle: string;
  notes: string;
  updatedAt: string;
};

const DRAFT_KEY = "invoice-maker:draft";
const SAVED_KEY = "invoice-maker:saved";

const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return iso;
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

// Bank account numbers are deliberately NOT defaulted here (this repo is
// public). Type them once in the editor; they persist in this browser only.
function blankInvoice(): Invoice {
  const d = today();
  return {
    id: uid(),
    logo: null,
    showLogo: true,
    company: "CLEAN BAHRAIN SERVICES",
    address: "Address: Flat 51, Blg 1301, Road 4526, Block 345 Al-Juffair, Manama, Bahrain",
    contact: "Phone: +973 3324 6062 | Email: info@nikstalis.bh",
    website: "Website: WWW.CLEANBAHRAIN.NIKSTALIS.BH",
    title: "INVOICE",
    numberLabel: "Invoice Name:",
    number: `INV-${d.slice(0, 4)}-0001`,
    toLabel: "Invoice To:",
    to: "",
    dateLabel: "Invoice Date:",
    date: d,
    dueLabel: "Due Date:",
    dueDate: plusDays(d, 1),
    colDescription: "DESCRIPTION",
    colQty: "QTY",
    colPrice: "PRICE",
    colSubtotal: "SUBTOTAL",
    items: [{ id: uid(), title: "", details: "", qty: "1", price: "" }],
    currency: "BD",
    decimals: 2,
    subtotalLabel: "Subtotal:",
    vatLabel: "VAT",
    vatRate: "10",
    totalLabel: "GRAND TOTAL:",
    paymentTitle: "Payment Information",
    paymentLines: "Bank Name: Kuwait Finance House\nAccount No: ",
    signatureText: "Jacob Gaji",
    signatureImage: null,
    signatureTitle: "Sales Manager",
    notes: "",
    updatedAt: new Date().toISOString(),
  };
}

function nextNumber(n: string): string {
  const m = n.match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return n;
  const next = String(Number(m[2]) + 1).padStart(m[2].length, "0");
  return m[1] + next + m[3];
}

const num = (s: string) => {
  const v = parseFloat(String(s).replace(/,/g, ""));
  return Number.isFinite(v) ? v : 0;
};

function money(v: number, decimals: number, currency: string) {
  const s = v.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return currency ? `${s} ${currency}` : s;
}

// ---------------------------------------------------------------------------
// Editable primitives: look like plain text on the sheet, act like inputs.
// ---------------------------------------------------------------------------

const fieldBase =
  "w-full bg-transparent outline-none rounded-[3px] px-0 hover:bg-sky-50 focus:bg-sky-50 focus:ring-1 focus:ring-sky-300 placeholder:text-zinc-300";

function T({
  value,
  onChange,
  className = "",
  style,
  placeholder,
  type = "text",
  editable,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
  type?: string;
  editable: boolean;
}) {
  if (!editable) {
    return (
      <div className={className} style={{ ...style, whiteSpace: "pre-wrap", minHeight: "1em" }}>
        {value}
      </div>
    );
  }
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${fieldBase} ${className}`}
      style={style}
    />
  );
}

function TA({
  value,
  onChange,
  className = "",
  style,
  placeholder,
  editable,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
  editable: boolean;
}) {
  if (!editable) {
    return (
      <div className={className} style={{ ...style, whiteSpace: "pre-wrap" }}>
        {value}
      </div>
    );
  }
  const rows = Math.max(1, value.split("\n").length);
  return (
    <textarea
      value={value}
      rows={rows}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${fieldBase} resize-none overflow-hidden ${className}`}
      style={style}
    />
  );
}

function DropletMark({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden>
      <path
        d="M30 6c0 0-11 12.5-11 21a11 11 0 0 0 22 0C41 18.5 30 6 30 6Z"
        stroke="#1170dd"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M14 12c0 0-7 7.8-7 13a7 7 0 0 0 14 0c0-5.2-7-13-7-13Z"
        stroke="#1170dd"
        strokeWidth="3"
        strokeLinejoin="round"
        fill="#ffffff"
      />
      <path d="M12 22.5c0 0-2 2.5-2 4" stroke="#1170dd" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// The A4 sheet. Same markup for editing, printing and PDF capture.
// ---------------------------------------------------------------------------

const C = {
  blue: "#1170dd",
  navy: "#0c2a5e",
  ink: "#1f2937",
  muted: "#4b5563",
  rule: "#e5e7eb",
  head: "#111827",
};

function Sheet({
  inv,
  set,
  editable,
  onRemoveItem,
  onLogoPick,
}: {
  inv: Invoice;
  set: <K extends keyof Invoice>(k: K, v: Invoice[K]) => void;
  editable: boolean;
  onRemoveItem?: (id: string) => void;
  onLogoPick?: () => void;
}) {
  const subtotal = inv.items.reduce((s, it) => s + num(it.qty) * num(it.price), 0);
  const vat = (subtotal * num(inv.vatRate)) / 100;
  const total = subtotal + vat;
  const m = (v: number) => money(v, inv.decimals, inv.currency);

  const setItem = (id: string, patch: Partial<Item>) =>
    set(
      "items",
      inv.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    );

  return (
    <div
      className={`${inter.className} invoice-sheet relative mx-auto bg-white`}
      style={{
        width: 794,
        minHeight: 1123,
        padding: "34px 30px 40px",
        color: C.ink,
        fontSize: 14,
        lineHeight: 1.45,
        boxSizing: "border-box",
      }}
    >
      {/* Letterhead */}
      <div style={{ textAlign: "center" }}>
        <div className="flex items-center justify-center" style={{ gap: 14 }}>
          {inv.showLogo ? (
            <button
              type="button"
              disabled={!editable}
              onClick={onLogoPick}
              title={editable ? "Click to change the logo" : undefined}
              className={editable ? "rounded hover:ring-1 hover:ring-sky-300" : ""}
              style={{ padding: 0, background: "none", border: 0, cursor: editable ? "pointer" : "default" }}
            >
              {inv.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={inv.logo} alt="" style={{ height: 46, width: "auto", objectFit: "contain" }} />
              ) : (
                <DropletMark />
              )}
            </button>
          ) : null}
          <T
            editable={editable}
            value={inv.company}
            onChange={(v) => set("company", v)}
            placeholder="COMPANY NAME"
            className="text-center"
            style={{
              color: C.blue,
              fontSize: 32,
              fontWeight: 800,
              letterSpacing: "0.01em",
              lineHeight: 1.2,
              width: editable ? `${Math.max(8, inv.company.length + 1)}ch` : "auto",
              maxWidth: 620,
            }}
          />
        </div>
        <div style={{ marginTop: 10, color: C.muted, fontSize: 12.5, lineHeight: "23px" }}>
          <T editable={editable} value={inv.address} onChange={(v) => set("address", v)} className="text-center" placeholder="Address" />
          <T editable={editable} value={inv.contact} onChange={(v) => set("contact", v)} className="text-center" placeholder="Phone | Email" />
          <T editable={editable} value={inv.website} onChange={(v) => set("website", v)} className="text-center" placeholder="Website" />
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${C.rule}`, marginTop: 14 }} />

      {/* Title + number */}
      <div className="flex items-end justify-between" style={{ marginTop: 36 }}>
        <T
          editable={editable}
          value={inv.title}
          onChange={(v) => set("title", v)}
          style={{ color: C.navy, fontSize: 21, fontWeight: 700, width: 260 }}
        />
        <div style={{ textAlign: "right", width: 260 }}>
          <T editable={editable} value={inv.numberLabel} onChange={(v) => set("numberLabel", v)} className="text-right" style={{ color: C.muted, fontSize: 12.5 }} />
          <T editable={editable} value={inv.number} onChange={(v) => set("number", v)} className="text-right" style={{ fontWeight: 700, fontSize: 14, color: C.ink }} />
        </div>
      </div>

      {/* Parties and dates */}
      <div className="flex" style={{ marginTop: 22 }}>
        <div style={{ width: "52%" }}>
          <T editable={editable} value={inv.toLabel} onChange={(v) => set("toLabel", v)} style={{ color: C.muted, fontSize: 12.5, fontWeight: 500 }} />
          <TA editable={editable} value={inv.to} onChange={(v) => set("to", v)} placeholder="Client name" style={{ marginTop: 10, paddingLeft: 8, fontSize: 14.5 }} />
        </div>
        <div style={{ width: "25%" }}>
          <T editable={editable} value={inv.dateLabel} onChange={(v) => set("dateLabel", v)} style={{ color: C.muted, fontSize: 12.5, fontWeight: 500 }} />
          <T editable={editable} type="date" value={inv.date} onChange={(v) => set("date", v)} style={{ marginTop: 10, paddingLeft: 8, fontSize: 14.5 }} />
        </div>
        <div style={{ width: "23%" }}>
          <T editable={editable} value={inv.dueLabel} onChange={(v) => set("dueLabel", v)} style={{ color: C.muted, fontSize: 12.5, fontWeight: 500 }} />
          <T editable={editable} type="date" value={inv.dueDate} onChange={(v) => set("dueDate", v)} style={{ marginTop: 10, paddingLeft: 8, fontSize: 14.5 }} />
        </div>
      </div>

      {/* Items table */}
      <div style={{ marginTop: 28 }}>
        <div
          className="flex items-center"
          style={{ background: C.head, color: "#fff", height: 50, padding: "0 14px", fontWeight: 700, fontSize: 14 }}
        >
          <div style={{ flex: 1 }}>
            <T editable={editable} value={inv.colDescription} onChange={(v) => set("colDescription", v)} className="focus:!bg-zinc-700 hover:!bg-zinc-800" />
          </div>
          <div style={{ width: 110, textAlign: "center" }}>
            <T editable={editable} value={inv.colQty} onChange={(v) => set("colQty", v)} className="text-center focus:!bg-zinc-700 hover:!bg-zinc-800" />
          </div>
          <div style={{ width: 130, textAlign: "center" }}>
            <T editable={editable} value={inv.colPrice} onChange={(v) => set("colPrice", v)} className="text-center focus:!bg-zinc-700 hover:!bg-zinc-800" />
          </div>
          <div style={{ width: 130, textAlign: "center" }}>
            <T editable={editable} value={inv.colSubtotal} onChange={(v) => set("colSubtotal", v)} className="text-center focus:!bg-zinc-700 hover:!bg-zinc-800" />
          </div>
        </div>

        <div style={{ minHeight: 240, paddingBottom: 24 }}>
          {inv.items.map((it) => {
            const line = num(it.qty) * num(it.price);
            return (
              <div key={it.id} className="group relative flex items-center" style={{ padding: "22px 14px 0" }}>
                <div style={{ flex: 1, paddingRight: 12 }}>
                  <TA
                    editable={editable}
                    value={it.title}
                    onChange={(v) => setItem(it.id, { title: v })}
                    placeholder="Service or product"
                    style={{ fontSize: 14.5 }}
                  />
                  {it.details || editable ? (
                    <div style={{ marginTop: it.details || editable ? 18 : 0 }}>
                      <DetailBlock
                        editable={editable}
                        value={it.details}
                        onChange={(v) => setItem(it.id, { details: v })}
                      />
                    </div>
                  ) : null}
                </div>
                <div style={{ width: 110, textAlign: "center" }}>
                  <T editable={editable} value={it.qty} onChange={(v) => setItem(it.id, { qty: v })} className="text-center" style={{ fontSize: 14.5 }} placeholder="0" />
                </div>
                <div style={{ width: 130, textAlign: "center" }}>
                  <T editable={editable} value={it.price} onChange={(v) => setItem(it.id, { price: v })} className="text-center" style={{ fontSize: 14.5 }} placeholder="0" />
                </div>
                <div style={{ width: 130, textAlign: "center", fontSize: 14.5 }}>{m(line)}</div>
                {editable && onRemoveItem ? (
                  <button
                    type="button"
                    onClick={() => onRemoveItem(it.id)}
                    title="Remove this line"
                    className="absolute right-1 top-5 hidden h-6 w-6 place-items-center rounded-full bg-red-50 text-sm text-red-600 hover:bg-red-100 group-hover:grid"
                  >
                    ×
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${C.rule}` }} />

      {/* Totals */}
      <div className="flex justify-end" style={{ marginTop: 36 }}>
        <div style={{ width: 228, fontSize: 14 }}>
          <div className="flex items-center justify-between" style={{ height: 28 }}>
            <T editable={editable} value={inv.subtotalLabel} onChange={(v) => set("subtotalLabel", v)} style={{ width: 120 }} />
            <span>{m(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between" style={{ height: 28 }}>
            <span className="flex items-center" style={{ whiteSpace: "nowrap" }}>
              {editable ? (
                <>
                  <input value={inv.vatLabel} onChange={(e) => set("vatLabel", e.target.value)} className={fieldBase} style={{ width: `${Math.max(3, inv.vatLabel.length + 1)}ch` }} />
                  &nbsp;(
                  <input value={inv.vatRate} onChange={(e) => set("vatRate", e.target.value)} className={`${fieldBase} text-center`} style={{ width: `${Math.max(2, inv.vatRate.length + 1)}ch` }} />
                  %):
                </>
              ) : (
                <>{`${inv.vatLabel} (${inv.vatRate}%):`}</>
              )}
            </span>
            <span>{m(vat)}</span>
          </div>
          <div className="flex items-center justify-between" style={{ height: 38, fontWeight: 700, fontSize: 16 }}>
            <T editable={editable} value={inv.totalLabel} onChange={(v) => set("totalLabel", v)} style={{ width: 130 }} />
            <span style={{ whiteSpace: "nowrap" }}>{m(total)}</span>
          </div>
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${C.rule}`, marginTop: 36 }} />

      {/* Payment + signature */}
      <div className="flex items-start justify-between" style={{ marginTop: 28 }}>
        <div style={{ width: "60%" }}>
          <T editable={editable} value={inv.paymentTitle} onChange={(v) => set("paymentTitle", v)} style={{ color: C.navy, fontSize: 27, fontWeight: 700, lineHeight: 1.25 }} />
          <TA editable={editable} value={inv.paymentLines} onChange={(v) => set("paymentLines", v)} placeholder="Bank Name: ...&#10;Account No: ..." style={{ marginTop: 2, fontSize: 14, lineHeight: "26px" }} />
          {inv.notes || editable ? (
            <TA editable={editable} value={inv.notes} onChange={(v) => set("notes", v)} placeholder="Optional note (terms, thank you, etc.)" style={{ marginTop: 14, fontSize: 12.5, color: C.muted }} />
          ) : null}
        </div>
        <div style={{ width: 160, textAlign: "center", marginTop: 6 }}>
          <div style={{ borderBottom: `2px solid ${C.ink}`, height: 40, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
            {inv.signatureImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={inv.signatureImage} alt="" style={{ maxHeight: 44, maxWidth: 156, objectFit: "contain", marginBottom: 2 }} />
            ) : (
              <T
                editable={editable}
                value={inv.signatureText}
                onChange={(v) => set("signatureText", v)}
                className={`${script.className} text-center`}
                style={{ fontSize: 22, lineHeight: "34px" }}
                placeholder="Signature"
              />
            )}
          </div>
          <T editable={editable} value={inv.signatureTitle} onChange={(v) => set("signatureTitle", v)} className="text-center" style={{ marginTop: 10, fontWeight: 700, fontSize: 14 }} />
        </div>
      </div>
    </div>
  );
}

// "Details:" heading on its own line, then indented bullet-free lines, as in the original.
function DetailBlock({
  value,
  onChange,
  editable,
}: {
  value: string;
  onChange: (v: string) => void;
  editable: boolean;
}) {
  if (editable) {
    return (
      <TA
        editable
        value={value}
        onChange={onChange}
        placeholder={"Details:\n    one line per detail (optional)"}
        style={{ fontSize: 14.5, lineHeight: "24px" }}
      />
    );
  }
  const lines = value.split("\n");
  return (
    <div style={{ fontSize: 14.5, lineHeight: "24px" }}>
      {lines.map((l, i) => {
        const indented = /^\s+/.test(l);
        return (
          <div key={i} style={{ paddingLeft: indented ? 27 : 0, minHeight: 24 }}>
            {l.trim()}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The page: toolbar, saved list, editable sheet, print copy.
// ---------------------------------------------------------------------------

function readSaved(): Invoice[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    return raw ? (JSON.parse(raw) as Invoice[]) : [];
  } catch {
    return [];
  }
}

async function fileToDataUrl(file: File, maxW = 600): Promise<string> {
  const url = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  if (file.type === "image/svg+xml") return url;
  // Downscale so localStorage stays small.
  const img = new Image();
  await new Promise((res, rej) => {
    img.onload = res;
    img.onerror = rej;
    img.src = url;
  });
  const scale = Math.min(1, maxW / img.width);
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

export default function InvoiceMaker() {
  const [inv, setInv] = useState<Invoice | null>(null);
  const [saved, setSaved] = useState<Invoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");
  const logoInput = useRef<HTMLInputElement>(null);
  const sigInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const captureRef = useRef<HTMLDivElement>(null);

  // Load draft once on the client.
  useEffect(() => {
    let draft: Invoice | null = null;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) draft = { ...blankInvoice(), ...(JSON.parse(raw) as Invoice) };
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInv(draft ?? blankInvoice());
    setSaved(readSaved());
  }, []);

  // Autosave the working draft.
  useEffect(() => {
    if (inv) localStorage.setItem(DRAFT_KEY, JSON.stringify(inv));
  }, [inv]);

  const say = (s: string) => {
    setFlash(s);
    window.setTimeout(() => setFlash(""), 2200);
  };

  const set = useMemo(
    () =>
      <K extends keyof Invoice>(k: K, v: Invoice[K]) =>
        setInv((p) => (p ? { ...p, [k]: v, updatedAt: new Date().toISOString() } : p)),
    [],
  );

  if (!inv) return <div className="text-sm text-zinc-500">Loading invoice maker...</div>;

  const persistSaved = (list: Invoice[]) => {
    setSaved(list);
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  };

  const save = () => {
    const rest = saved.filter((s) => s.id !== inv.id);
    persistSaved([{ ...inv, updatedAt: new Date().toISOString() }, ...rest]);
    say(`Saved ${inv.number}`);
  };

  const newInvoice = () => {
    // Keep letterhead, payment and signature; bump the number; clear the client and lines.
    const base = blankInvoice();
    const highest = [inv, ...saved].map((s) => s.number).sort().pop() ?? inv.number;
    setInv({
      ...inv,
      id: base.id,
      number: nextNumber(highest),
      to: "",
      date: base.date,
      dueDate: base.dueDate,
      items: base.items,
      notes: "",
      updatedAt: base.updatedAt,
    });
    say("New invoice started");
  };

  const duplicate = () => {
    const highest = [inv, ...saved].map((s) => s.number).sort().pop() ?? inv.number;
    setInv({ ...inv, id: uid(), number: nextNumber(highest), date: today(), dueDate: plusDays(today(), 1) });
    say("Copied into a new invoice");
  };

  const addItem = () =>
    set("items", [...inv.items, { id: uid(), title: "", details: "", qty: "1", price: "" }]);

  const removeItem = (id: string) =>
    set("items", inv.items.length > 1 ? inv.items.filter((i) => i.id !== id) : inv.items);

  const print = () => {
    const prev = document.title;
    document.title = inv.number || "invoice"; // browsers use this as the PDF file name
    window.print();
    window.setTimeout(() => (document.title = prev), 500);
  };

  const downloadPdf = async () => {
    if (!captureRef.current) return;
    setBusy(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas-pro"),
        import("jspdf"),
      ]);
      await document.fonts.ready;
      const node = captureRef.current.querySelector(".invoice-sheet") as HTMLElement;
      const canvas = await html2canvas(node, { scale: 2.5, backgroundColor: "#ffffff", useCORS: true });
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
      const pageW = 210;
      const pageH = 297;
      const pxPerPage = Math.floor((canvas.width * pageH) / pageW);
      let y = 0;
      let first = true;
      while (y < canvas.height - 4) {
        const h = Math.min(pxPerPage, canvas.height - y);
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = h;
        slice.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (!first) pdf.addPage();
        pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, pageW, (h * pageW) / canvas.width);
        first = false;
        y += h;
      }
      pdf.setProperties({ title: inv.number, subject: `Invoice ${inv.number}`, creator: inv.company });
      pdf.save(`${inv.number || "invoice"}.pdf`);
    } catch (e) {
      console.error(e);
      say("PDF failed. Use Print and choose Save as PDF.");
    } finally {
      setBusy(false);
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(inv, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${inv.number || "invoice"}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as Invoice;
      setInv({ ...blankInvoice(), ...data, id: data.id || uid() });
      say("Invoice loaded from file");
    } catch {
      say("That file is not an invoice export");
    }
  };

  const btn =
    "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50";
  const primary =
    "rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:opacity-50";

  return (
    <div>
      <style>{`
        @media print {
          @page { size: A4; margin: 0; }
          html, body { background: #fff !important; }
          .invoice-print .invoice-sheet { box-shadow: none !important; }
        }
      `}</style>

      {/* Toolbar */}
      <div className="mx-auto max-w-[900px] px-2 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Invoice maker</h1>
            <p className="mt-1 text-sm text-zinc-500">
              Click any text on the invoice to change it. Drafts save in this browser as you type.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={newInvoice}>New</button>
            <button className={btn} onClick={duplicate}>Duplicate</button>
            <button className={btn} onClick={save}>Save</button>
            <button className={btn} onClick={print}>Print</button>
            <button className={primary} onClick={downloadPdf} disabled={busy}>
              {busy ? "Building PDF..." : "Download PDF"}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-700">
          <button className={btn} onClick={addItem}>+ Add line item</button>
          <label className="flex items-center gap-2">
            Currency
            <input
              value={inv.currency}
              onChange={(e) => set("currency", e.target.value)}
              className="w-16 rounded-md border border-zinc-300 px-2 py-1"
            />
          </label>
          <label className="flex items-center gap-2">
            Decimals
            <select
              value={inv.decimals}
              onChange={(e) => set("decimals", Number(e.target.value))}
              className="rounded-md border border-zinc-300 px-2 py-1"
            >
              {[0, 2, 3].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
          <span className="flex items-center gap-2">
            Logo
            <button className={btn} onClick={() => logoInput.current?.click()}>Upload</button>
            {inv.logo ? <button className={btn} onClick={() => set("logo", null)}>Default</button> : null}
            <label className="flex items-center gap-1 text-xs text-zinc-500">
              <input type="checkbox" checked={inv.showLogo} onChange={(e) => set("showLogo", e.target.checked)} />
              show
            </label>
          </span>
          <span className="flex items-center gap-2">
            Signature
            <button className={btn} onClick={() => sigInput.current?.click()}>Upload image</button>
            {inv.signatureImage ? (
              <button className={btn} onClick={() => set("signatureImage", null)}>Use typed</button>
            ) : null}
          </span>
          <span className="flex items-center gap-2">
            <button className={btn} onClick={exportJson}>Export file</button>
            <button className={btn} onClick={() => importInput.current?.click()}>Open file</button>
          </span>
          {flash ? <span className="text-emerald-700">{flash}</span> : null}
        </div>

        <input ref={logoInput} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) set("logo", await fileToDataUrl(f, 400));
          e.target.value = "";
        }} />
        <input ref={sigInput} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) set("signatureImage", await fileToDataUrl(f, 500));
          e.target.value = "";
        }} />
        <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importJson(f);
          e.target.value = "";
        }} />
      </div>

      {/* Editable sheet */}
      <div className="mt-6 overflow-x-auto pb-6 print:hidden">
        <div className="mx-auto w-[794px] shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_24px_rgba(0,0,0,0.06)]">
          <Sheet
            inv={inv}
            set={set}
            editable
            onRemoveItem={removeItem}
            onLogoPick={() => logoInput.current?.click()}
          />
        </div>
      </div>

      {/* Static copy: used by Print (visible only when printing) and by Download PDF. */}
      <div
        ref={captureRef}
        className="invoice-print pointer-events-none fixed top-0 -left-[10000px] print:pointer-events-auto print:static print:left-0"
        aria-hidden
      >
        <Sheet inv={inv} set={set} editable={false} />
      </div>

      {/* Saved invoices */}
      <div className="mx-auto max-w-[900px] px-2 print:hidden">
        <h2 className="text-lg font-semibold text-zinc-900">Saved invoices</h2>
        {saved.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">Nothing saved yet. Press Save to keep a copy here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white">
            {saved.map((s) => {
              const sub = s.items.reduce((a, it) => a + num(it.qty) * num(it.price), 0);
              const tot = sub + (sub * num(s.vatRate)) / 100;
              return (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <span className="font-semibold text-zinc-900">{s.number}</span>
                    <span className="ml-2 text-zinc-600">{s.to.split("\n")[0] || "No client"}</span>
                    <span className="ml-2 text-zinc-400">{s.date}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="mr-2 font-medium text-zinc-800">{money(tot, s.decimals, s.currency)}</span>
                    <button className={btn} onClick={() => { setInv({ ...blankInvoice(), ...s }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                      Open
                    </button>
                    <button
                      className={`${btn} text-red-600`}
                      onClick={() => {
                        if (confirm(`Delete ${s.number} from saved invoices?`)) persistSaved(saved.filter((x) => x.id !== s.id));
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
