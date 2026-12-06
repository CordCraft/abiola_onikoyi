"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Amiri,
  Caveat,
  Covered_By_Your_Grace,
  Courier_Prime,
  Homemade_Apple,
  Nanum_Pen_Script,
  Reenie_Beanie,
  Inter,
  Tinos,
} from "next/font/google";
import {
  amountInWords,
  downloadNodeAsPdf,
  fileToDataUrl,
  imageFileToDataUrl,
} from "@/lib/billing-docs";

// Form fonts (the "pre-printed" book) and value fonts.
const amiri = Amiri({ subsets: ["arabic", "latin"], weight: ["400", "700"] });
const tinos = Tinos({ subsets: ["latin"], weight: ["400", "700"] });
const courier = Courier_Prime({ subsets: ["latin"], weight: ["400", "700"] });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600"] });
// Handwriting fonts.
const caveat = Caveat({ subsets: ["latin"], weight: ["400", "500"] });
const homemade = Homemade_Apple({ subsets: ["latin"], weight: ["400"] });
const reenie = Reenie_Beanie({ subsets: ["latin"], weight: ["400"] });
const nanum = Nanum_Pen_Script({ subsets: ["latin"], weight: ["400"] });
const grace = Covered_By_Your_Grace({ subsets: ["latin"], weight: ["400"] });

type HandFont = { id: string; label: string; family: string; scale: number; custom?: boolean };

const BUILTIN_HANDS: HandFont[] = [
  { id: "reenie", label: "Quick biro (Reenie Beanie)", family: reenie.style.fontFamily, scale: 1.45 },
  { id: "homemade", label: "Scrawly (Homemade Apple)", family: homemade.style.fontFamily, scale: 0.82 },
  { id: "caveat", label: "Neat pen (Caveat)", family: caveat.style.fontFamily, scale: 1.3 },
  { id: "nanum", label: "Casual marker (Nanum Pen)", family: nanum.style.fontFamily, scale: 1.45 },
  { id: "grace", label: "Rounded (Covered By Your Grace)", family: grace.style.fontFamily, scale: 1.12 },
];

const PRINT_FONTS = [
  { id: "sans", label: "Sans (clean printout)", family: inter.style.fontFamily, scale: 0.86 },
  { id: "mono", label: "Typewriter", family: courier.style.fontFamily, scale: 0.9 },
  { id: "serif", label: "Serif", family: tinos.style.fontFamily, scale: 0.95 },
];

const INKS = [
  { id: "blue", label: "Blue biro", color: "#1b2a8a" },
  { id: "black", label: "Black pen", color: "#1c1c1f" },
  { id: "darkblue", label: "Navy gel", color: "#16245e" },
];

const STAMP_COLORS = [
  { id: "blue", color: "#2438b5" },
  { id: "purple", color: "#5b2a9e" },
  { id: "red", color: "#b3242c" },
  { id: "green", color: "#1c6b3a" },
];

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

type Profile = {
  id: string;
  nameEn: string;
  nameAr: string;
  address: string;
  contact: string; // e.g. "Tel: ... | C.R. No: ... | VAT No: ..."
  logo: string | null;
  stampMode: "generated" | "image";
  stampImage: string | null;
  stampTop: string;
  stampBottom: string;
  stampCenter: string;
  stampColor: string;
  formColor: string; // colour of the pre-printed form lines and labels
};

type Line = { id: string; desc: string; qty: string; unit: string };

type FieldKey = "date" | "customer" | "desc" | "qty" | "prices" | "total" | "words" | "signs";

const FIELD_LABELS: Record<FieldKey, string> = {
  date: "Date",
  customer: "Customer name",
  desc: "Item descriptions",
  qty: "Quantities",
  prices: "Unit prices and amounts",
  total: "Total in figures",
  words: "Total in words",
  signs: "Signatures",
};

type Receipt = {
  id: string;
  profileId: string;
  number: string;
  titleEn: string;
  titleAr: string;
  date: string; // yyyy-mm-dd
  customer: string;
  lines: Line[];
  vatRate: string;
  words: string;
  wordsAuto: boolean;
  currencyMajor: string; // column header, e.g. BD
  currencyMinor: string; // column header, e.g. Fils
  wordsMajor: string; // e.g. Bahraini Dinars
  wordsMinor: string; // e.g. Fils
  receiverSign: string;
  salesmanSign: string;
  salesmanSignImage: string | null;
  hand: Record<FieldKey, boolean>;
  handFont: string;
  ink: string;
  printFont: string;
  stamp: { show: boolean; x: number; y: number; rot: number; size: number; paid: boolean };
  updatedAt: string;
};

const K = {
  profiles: "receipt-maker:profiles",
  draft: "receipt-maker:draft",
  saved: "receipt-maker:saved",
  fonts: "receipt-maker:fonts",
};

const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => new Date().toISOString().slice(0, 10);
const ROWS = 10;

function blankProfile(): Profile {
  return {
    id: uid(),
    nameEn: "CLEAN BAHRAIN SERVICES",
    nameAr: "",
    address: "Flat 51, Blg 1301, Road 4526, Block 345 Al-Juffair, Manama, Kingdom of Bahrain",
    contact: "Tel: +973 3324 6062 | info@nikstalis.bh",
    logo: null,
    stampMode: "generated",
    stampImage: null,
    stampTop: "CLEAN BAHRAIN SERVICES",
    stampBottom: "KINGDOM OF BAHRAIN",
    stampCenter: "MANAMA",
    stampColor: STAMP_COLORS[0].color,
    formColor: "#24359a",
  };
}

function blankReceipt(profileId: string, number = "000001"): Receipt {
  return {
    id: uid(),
    profileId,
    number,
    titleEn: "Cash Invoice",
    titleAr: "فاتورة نقداً",
    date: today(),
    customer: "",
    lines: [{ id: uid(), desc: "", qty: "1", unit: "" }],
    vatRate: "0",
    words: "",
    wordsAuto: true,
    currencyMajor: "BD",
    currencyMinor: "Fils",
    wordsMajor: "Bahraini Dinars",
    wordsMinor: "Fils",
    receiverSign: "",
    salesmanSign: "",
    salesmanSignImage: null,
    hand: {
      date: true,
      customer: true,
      desc: true,
      qty: true,
      prices: true,
      total: true,
      words: true,
      signs: true,
    },
    handFont: "reenie",
    ink: "blue",
    printFont: "sans",
    stamp: { show: true, x: 66, y: 86, rot: -12, size: 140, paid: false },
    updatedAt: new Date().toISOString(),
  };
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const num = (s: string) => {
  const v = parseFloat(String(s).replace(/,/g, ""));
  return Number.isFinite(v) ? v : 0;
};

/** 12.5 -> ["12", "500"] (3-decimal currencies like BD). */
function split3(v: number): [string, string] {
  const [a, b] = v.toFixed(3).split(".");
  return [Number(a).toLocaleString("en-US"), b];
}

function nextNumber(n: string): string {
  const m = n.match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return n;
  return m[1] + String(Number(m[2]) + 1).padStart(m[2].length, "0") + m[3];
}

function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function totals(r: Receipt) {
  const sub = r.lines.reduce((s, l) => s + num(l.qty) * num(l.unit), 0);
  const vat = (sub * num(r.vatRate)) / 100;
  return { sub, vat, total: sub + vat };
}

// ---------------------------------------------------------------------------
// Ink: renders a value either as print or as jittered handwriting.
// ---------------------------------------------------------------------------

function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
}

type InkStyle = {
  hand: HandFont;
  print: (typeof PRINT_FONTS)[number];
  color: string;
};

function Ink({
  text,
  hand,
  ink,
  size = 15,
  seed,
}: {
  text: string;
  hand: boolean;
  ink: InkStyle;
  size?: number;
  seed: string;
}) {
  if (!text) return null;
  if (!hand) {
    return (
      <span style={{ fontFamily: ink.print.family, fontSize: size * ink.print.scale, color: "#161616" }}>
        {text}
      </span>
    );
  }
  const r = seeded(seed + text);
  const fs = size * ink.hand.scale;
  const words = text.split(/(\s+)/);
  return (
    <span
      style={{
        fontFamily: ink.hand.family,
        fontSize: fs,
        color: ink.color,
        lineHeight: 1.05,
        display: "inline-block",
        transform: `rotate(${(r() - 0.5) * 1.6}deg) translateY(${(r() - 0.5) * 2}px)`,
        transformOrigin: "left center",
      }}
    >
      {words.map((w, wi) =>
        /^\s+$/.test(w) ? (
          <span key={wi}>{" "}</span>
        ) : (
          <span key={wi} style={{ display: "inline-block", whiteSpace: "nowrap" }}>
            {Array.from(w).map((ch, ci) => (
              <span
                key={ci}
                style={{
                  display: "inline-block",
                  transform: `translateY(${(r() - 0.5) * 1.8}px) rotate(${(r() - 0.5) * 6}deg)`,
                  fontSize: fs * (0.93 + r() * 0.14),
                  opacity: 0.86 + r() * 0.14,
                  marginRight: (r() - 0.5) * 0.8,
                }}
              >
                {ch}
              </span>
            ))}
          </span>
        ),
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Stamp
// ---------------------------------------------------------------------------

function RoundStamp({
  top,
  bottom,
  center,
  centerSub,
  color,
  size,
  seed,
}: {
  top: string;
  bottom: string;
  center: string;
  centerSub?: string;
  color: string;
  size: number;
  seed: string;
}) {
  const id = useMemo(() => "s" + seeded(seed)().toString(36).slice(2, 8), [seed]);
  const topSize = Math.min(17, Math.max(10, 300 / Math.max(1, top.length)));
  const botSize = Math.min(15, Math.max(9, 260 / Math.max(1, bottom.length)));
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <path id={`${id}-t`} d="M 30,100 a 70,70 0 1,1 140,0" />
        <path id={`${id}-b`} d="M 17,100 a 83,83 0 0,0 166,0" />
        <filter id={`${id}-f`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" result="n" />
          <feColorMatrix
            in="n"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.75"
            result="m"
          />
          <feComposite in="SourceGraphic" in2="m" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#${id}-f)`} fill={color} stroke={color} opacity={0.88}>
        <circle cx="100" cy="100" r="95" fill="none" strokeWidth="4.5" />
        <circle cx="100" cy="100" r="88" fill="none" strokeWidth="1.6" />
        <circle cx="100" cy="100" r="54" fill="none" strokeWidth="1.6" />
        <text
          fontFamily="Arial Black, Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize={topSize}
          letterSpacing="1"
          stroke="none"
        >
          <textPath href={`#${id}-t`} startOffset="50%" textAnchor="middle">
            {top}
          </textPath>
        </text>
        <text
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="700"
          fontSize={botSize}
          letterSpacing="1.5"
          stroke="none"
        >
          <textPath href={`#${id}-b`} startOffset="50%" textAnchor="middle">
            {bottom}
          </textPath>
        </text>
        <text x="27" y="106" fontSize="13" stroke="none" fontFamily="Arial, sans-serif">
          ★
        </text>
        <text x="161" y="106" fontSize="13" stroke="none" fontFamily="Arial, sans-serif">
          ★
        </text>
        <text
          x="100"
          y={centerSub ? 97 : 105}
          textAnchor="middle"
          fontFamily="Arial Black, Arial, sans-serif"
          fontWeight="900"
          fontSize={Math.min(20, Math.max(10, 170 / Math.max(1, center.length)))}
          stroke="none"
        >
          {center}
        </text>
        {centerSub ? (
          <text x="100" y="117" textAnchor="middle" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="11" stroke="none">
            {centerSub}
          </text>
        ) : null}
      </g>
    </svg>
  );
}

// The SVG stamp is turned into a PNG before it is shown: html2canvas clips
// rotated inline SVG, but draws rotated images correctly.
function StampPicture(props: React.ComponentProps<typeof RoundStamp>) {
  const holder = useRef<HTMLDivElement>(null);
  const [png, setPng] = useState<string | null>(null);
  const { top, bottom, center, centerSub, color, size, seed } = props;
  useEffect(() => {
    const svg = holder.current?.querySelector("svg");
    if (!svg) return;
    let cancelled = false;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const px = 600;
      const c = document.createElement("canvas");
      c.width = px;
      c.height = px;
      c.getContext("2d")!.drawImage(img, 0, 0, px, px);
      setPng(c.toDataURL("image/png"));
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
    return () => {
      cancelled = true;
    };
  }, [top, bottom, center, centerSub, color, seed]);
  return (
    <>
      <div ref={holder} aria-hidden style={{ position: "absolute", visibility: "hidden", pointerEvents: "none", width: 0, height: 0, overflow: "hidden" }}>
        <RoundStamp {...props} size={200} />
      </div>
      {png ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={png} alt="" draggable={false} style={{ width: size, height: size, pointerEvents: "none" }} />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// The A5 receipt sheet
// ---------------------------------------------------------------------------

function Sheet({
  r,
  p,
  ink,
  onStampMove,
}: {
  r: Receipt;
  p: Profile;
  ink: InkStyle;
  onStampMove?: (x: number, y: number) => void;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const fc = p.formColor;
  const { sub, vat, total } = totals(r);
  const words = r.wordsAuto ? amountInWords(total, r.wordsMajor, r.wordsMinor) : r.words;
  const H = r.hand;
  const ar = amiri.style.fontFamily;
  const en = tinos.style.fontFamily;

  const rows: (Line | null)[] = [...r.lines];
  const vatRow = num(r.vatRate) > 0;
  while (rows.length < ROWS - (vatRow ? 1 : 0)) rows.push(null);

  const dotted = { borderBottom: `1.5px dotted ${fc}`, flex: 1, margin: "0 6px", minHeight: 22, display: "flex", alignItems: "flex-end", paddingLeft: 4 } as const;
  const cell = { borderLeft: `1.5px solid ${fc}` } as const;
  const money = (v: number, seed: string) => {
    const [a, b] = split3(v);
    return [
      <Ink key="a" text={a} hand={H.prices} ink={ink} seed={seed + "a"} />,
      <Ink key="b" text={b} hand={H.prices} ink={ink} seed={seed + "b"} size={13} />,
    ];
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!onStampMove) return;
    dragging.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current || !onStampMove || !sheetRef.current) return;
    const b = sheetRef.current.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((e.clientX - b.left) / b.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - b.top) / b.height) * 100));
    onStampMove(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
  };
  const onPointerUp = () => {
    dragging.current = false;
  };

  return (
    <div
      ref={sheetRef}
      className="receipt-sheet relative mx-auto bg-white"
      style={{
        width: 559,
        height: 794,
        padding: "22px 24px 20px",
        boxSizing: "border-box",
        color: fc,
        fontFamily: en,
        background: "#fbfbf7",
      }}
    >
      {/* Pre-printed company header */}
      <div className="flex items-center" style={{ gap: 12, minHeight: 58 }}>
        {p.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.logo} alt="" style={{ height: 52, width: "auto", objectFit: "contain" }} />
        ) : null}
        <div style={{ flex: 1, textAlign: p.logo ? "left" : "center" }}>
          <div style={{ fontFamily: en, fontWeight: 700, fontSize: 19, letterSpacing: "0.02em", lineHeight: 1.15 }}>
            {p.nameEn}
          </div>
          {p.nameAr ? (
            <div dir="rtl" style={{ fontFamily: ar, fontWeight: 700, fontSize: 17, lineHeight: 1.3, textAlign: p.logo ? "left" : "center" }}>
              {p.nameAr}
            </div>
          ) : null}
          <div style={{ fontSize: 10, lineHeight: 1.45, marginTop: 2 }}>{p.address}</div>
          <div style={{ fontSize: 10, lineHeight: 1.45 }}>{p.contact}</div>
        </div>
      </div>
      <div style={{ borderTop: `3px double ${fc}`, marginTop: 8 }} />

      {/* Number, title, date */}
      <div className="flex items-end justify-between" style={{ marginTop: 12 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, width: 170 }}>
          <span style={{ fontFamily: en, fontSize: 15 }}>No.:</span>
          <span style={{ fontFamily: courier.style.fontFamily, color: "#c3242c", fontSize: 25, letterSpacing: "0.06em" }}>
            {r.number}
          </span>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: ar, fontWeight: 700, fontSize: 17, lineHeight: 1.1 }}>{r.titleAr}</div>
          <div style={{ fontWeight: 700, fontSize: 15, textDecoration: "underline", fontFamily: "Arial, Helvetica, sans-serif" }}>
            {r.titleEn}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", width: 170, fontSize: 12 }}>
          <span style={{ fontWeight: 700 }}>Date:</span>
          <span style={{ ...dotted, margin: "0 4px", justifyContent: "center" }}>
            <Ink text={fmtDate(r.date)} hand={H.date} ink={ink} seed="date" size={14} />
          </span>
          <span style={{ fontFamily: ar, fontWeight: 700 }}>التاريخ</span>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", marginTop: 12, fontSize: 12 }}>
        <span style={{ fontWeight: 700 }}>Mr./Messrs:</span>
        <span style={dotted}>
          <Ink text={r.customer} hand={H.customer} ink={ink} seed="cust" size={16} />
        </span>
        <span style={{ fontFamily: ar, fontWeight: 700 }}>السيد / السادة</span>
      </div>

      {/* Table */}
      <div style={{ marginTop: 12, border: `3px double ${fc}` }}>
        <div className="flex" style={{ borderBottom: `1.5px solid ${fc}`, fontSize: 10.5, textAlign: "center", lineHeight: 1.15 }}>
          <div style={{ width: 34, padding: "4px 0" }}>
            <div style={{ fontFamily: ar, fontWeight: 700 }}>الرقم</div>
            <div style={{ fontWeight: 700 }}>Item No</div>
          </div>
          <div style={{ ...cell, flex: 1, padding: "4px 0" }}>
            <div style={{ fontFamily: ar, fontWeight: 700, fontSize: 13 }}>التفاصيل</div>
            <div style={{ fontWeight: 700 }}>DESCRIPTION</div>
          </div>
          <div style={{ ...cell, width: 40, padding: "4px 0" }}>
            <div style={{ fontFamily: ar, fontWeight: 700 }}>الكمية</div>
            <div style={{ fontWeight: 700 }}>QTY.</div>
          </div>
          {[
            ["سعر الوحدة", "Unit Price"],
            ["المبلغ", "AMOUNT"],
          ].map(([a, e]) => (
            <div key={e} style={{ ...cell, width: e === "AMOUNT" ? 96 : 86 }}>
              <div style={{ padding: "3px 0 2px", borderBottom: `1.5px solid ${fc}` }}>
                <div style={{ fontFamily: ar, fontWeight: 700 }}>{a}</div>
                <div style={{ fontWeight: 700 }}>{e}</div>
              </div>
              <div className="flex">
                <div style={{ flex: 1, padding: "2px 0", fontWeight: 700 }}>{r.currencyMajor}</div>
                <div style={{ width: 34, ...cell, padding: "2px 0", fontWeight: 700 }}>{r.currencyMinor}</div>
              </div>
            </div>
          ))}
        </div>

        {rows.map((l, i) => {
          const amt = l ? num(l.qty) * num(l.unit) : 0;
          const filled = !!l && (l.desc || l.unit);
          const [ua, ub] = l && l.unit ? split3(num(l.unit)) : ["", ""];
          const [aa, ab] = filled ? split3(amt) : ["", ""];
          return (
            <div key={l?.id ?? `e${i}`} className="flex" style={{ height: 31, borderBottom: `1px dashed ${fc}88`, fontSize: 14 }}>
              <div style={{ width: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {filled ? <Ink text={String(i + 1)} hand={H.desc} ink={ink} seed={`n${i}`} size={14} /> : null}
              </div>
              <div style={{ ...cell, flex: 1, display: "flex", alignItems: "center", paddingLeft: 6, overflow: "hidden", whiteSpace: "nowrap" }}>
                {l ? <Ink text={l.desc} hand={H.desc} ink={ink} seed={`d${i}`} size={15} /> : null}
              </div>
              <div style={{ ...cell, width: 40, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {filled ? <Ink text={l!.qty} hand={H.qty} ink={ink} seed={`q${i}`} size={15} /> : null}
              </div>
              <div style={{ ...cell, width: 52, display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 4 }}>
                <Ink text={ua} hand={H.prices} ink={ink} seed={`ua${i}`} />
              </div>
              <div style={{ ...cell, width: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Ink text={ub} hand={H.prices} ink={ink} seed={`ub${i}`} size={13} />
              </div>
              <div style={{ ...cell, width: 62, display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 4 }}>
                <Ink text={aa} hand={H.prices} ink={ink} seed={`aa${i}`} />
              </div>
              <div style={{ ...cell, width: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Ink text={ab} hand={H.prices} ink={ink} seed={`ab${i}`} size={13} />
              </div>
            </div>
          );
        })}

        {vatRow ? (
          <div className="flex" style={{ height: 31, borderBottom: `1px dashed ${fc}88`, fontSize: 14 }}>
            <div style={{ width: 34 }} />
            <div style={{ ...cell, flex: 1, display: "flex", alignItems: "center", paddingLeft: 6 }}>
              <Ink text={`VAT ${r.vatRate}% (on ${split3(sub).join(".")})`} hand={H.desc} ink={ink} seed="vat" size={15} />
            </div>
            <div style={{ ...cell, width: 40 }} />
            <div style={{ ...cell, width: 52 }} />
            <div style={{ ...cell, width: 34 }} />
            <div style={{ ...cell, width: 62, display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 4 }}>
              {money(vat, "vat")[0]}
            </div>
            <div style={{ ...cell, width: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
              {money(vat, "vat")[1]}
            </div>
          </div>
        ) : null}

        {/* Total row */}
        <div className="flex" style={{ height: 36, borderTop: `1.5px solid ${fc}`, fontSize: 12 }}>
          <div style={{ flex: 1, display: "flex", alignItems: "flex-end", padding: "0 6px 7px" }}>
            <span style={{ fontWeight: 700, fontFamily: "Arial, Helvetica, sans-serif", fontSize: 13 }}>TOTAL</span>
            <span style={{ ...dotted, minHeight: 0 }} />
            <span style={{ fontFamily: ar, fontWeight: 700, fontSize: 14 }}>المجموع</span>
          </div>
          <div style={{ ...cell, width: 62, display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 4, fontSize: 14 }}>
            {total ? <Ink text={split3(total)[0]} hand={H.total} ink={ink} seed="ta" size={16} /> : null}
          </div>
          <div style={{ ...cell, width: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {total ? <Ink text={split3(total)[1]} hand={H.total} ink={ink} seed="tb" size={14} /> : null}
          </div>
        </div>
      </div>

      {/* Amount in words and figures */}
      <div style={{ marginTop: 12, fontSize: 12 }}>
        <div style={{ display: "flex", alignItems: "flex-end" }}>
          <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>Amount in words:</span>
          <span style={{ ...dotted, minHeight: 24 }}>
            <Ink text={words.length > 46 ? words.slice(0, words.lastIndexOf(" ", 46)) : words} hand={H.words} ink={ink} seed="w1" size={14.5} />
          </span>
          <span style={{ fontFamily: ar, fontWeight: 700, whiteSpace: "nowrap" }}>المبلغ بالحروف</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", marginTop: 4 }}>
          <span style={{ ...dotted, margin: "0 6px 0 0", minHeight: 24 }}>
            <Ink text={words.length > 46 ? words.slice(words.lastIndexOf(" ", 46) + 1) : ""} hand={H.words} ink={ink} seed="w2" size={14.5} />
          </span>
          <span
            style={{
              border: `1.5px solid ${fc}`,
              padding: "2px 8px",
              minWidth: 120,
              display: "flex",
              alignItems: "center",
              gap: 6,
              height: 28,
            }}
          >
            <span style={{ fontWeight: 700 }}>{r.currencyMajor}</span>
            {total ? <Ink text={split3(total).join(".")} hand={H.total} ink={ink} seed="fig" size={16} /> : null}
          </span>
        </div>
      </div>

      {/* Signatures */}
      <div className="flex justify-between" style={{ position: "absolute", left: 24, right: 24, bottom: 26, fontSize: 11 }}>
        <div style={{ display: "flex", alignItems: "flex-end", width: "47%" }}>
          <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>Receiver&apos;s Sign</span>
          <span style={{ ...dotted, margin: "0 4px", minHeight: 30 }}>
            <Ink text={r.receiverSign} hand={H.signs} ink={ink} seed="rs" size={17} />
          </span>
          <span style={{ fontFamily: ar, fontWeight: 700, whiteSpace: "nowrap" }}>توقيع المستلم</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", width: "49%" }}>
          <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>Salesman&apos;s Sign</span>
          <span style={{ ...dotted, margin: "0 4px", minHeight: 30, position: "relative" }}>
            {r.salesmanSignImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.salesmanSignImage} alt="" style={{ position: "absolute", bottom: 0, left: 4, maxHeight: 40, maxWidth: "92%", objectFit: "contain" }} />
            ) : (
              <Ink text={r.salesmanSign} hand={H.signs} ink={ink} seed="ss" size={17} />
            )}
          </span>
          <span style={{ fontFamily: ar, fontWeight: 700, whiteSpace: "nowrap" }}>توقيع البائع</span>
        </div>
      </div>

      {/* Stamp */}
      {r.stamp.show ? (
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          title={onStampMove ? "Drag to move the stamp" : undefined}
          style={{
            position: "absolute",
            left: `calc(${r.stamp.x}% - ${r.stamp.size / 2}px)`,
            top: `calc(${r.stamp.y}% - ${r.stamp.size / 2}px)`,
            width: r.stamp.size,
            height: r.stamp.size,
            transform: `rotate(${r.stamp.rot}deg)`,
            cursor: onStampMove ? "move" : "default",
            touchAction: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {p.stampMode === "image" && p.stampImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.stampImage} alt="" draggable={false} style={{ width: r.stamp.size, height: "auto", opacity: 0.88, pointerEvents: "none" }} />
          ) : (
            <StampPicture
              size={r.stamp.size}
                top={p.stampTop}
                bottom={p.stampBottom}
                center={r.stamp.paid ? "PAID" : p.stampCenter}
                centerSub={r.stamp.paid ? fmtDate(r.date) : undefined}
                color={p.stampColor}
                seed={p.id}
              />
          )}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

type StoredFont = { id: string; name: string; data: string };

function registerFont(f: StoredFont) {
  const face = new FontFace(`UserHand_${f.id}`, `url(${f.data})`);
  return face.load().then((loaded) => {
    document.fonts.add(loaded);
  });
}

export default function ReceiptMaker() {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [r, setR] = useState<Receipt | null>(null);
  const [saved, setSaved] = useState<Receipt[]>([]);
  const [fonts, setFonts] = useState<StoredFont[]>([]);
  const [editCompany, setEditCompany] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");
  const sheetWrap = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const stampRef = useRef<HTMLInputElement>(null);
  const signRef = useRef<HTMLInputElement>(null);
  const fontRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const ps = load<Profile[]>(K.profiles, []);
    const list = ps.length ? ps.map((p) => ({ ...blankProfile(), ...p })) : [blankProfile()];
    const draft = load<Receipt | null>(K.draft, null);
    const rec = draft
      ? { ...blankReceipt(list[0].id), ...draft, hand: { ...blankReceipt("").hand, ...draft.hand }, stamp: { ...blankReceipt("").stamp, ...draft.stamp } }
      : blankReceipt(list[0].id);
    if (!list.some((p) => p.id === rec.profileId)) rec.profileId = list[0].id;
    const fs = load<StoredFont[]>(K.fonts, []);
    /* eslint-disable react-hooks/set-state-in-effect */
    setProfiles(list);
    setR(rec);
    setSaved(load<Receipt[]>(K.saved, []));
    setFonts(fs);
    /* eslint-enable react-hooks/set-state-in-effect */
    fs.forEach((f) => registerFont(f).catch(() => {}));
  }, []);

  useEffect(() => {
    if (r) store(K.draft, r);
  }, [r]);
  useEffect(() => {
    if (profiles) store(K.profiles, profiles);
  }, [profiles]);

  const say = (s: string) => {
    setFlash(s);
    window.setTimeout(() => setFlash(""), 2500);
  };

  if (!r || !profiles) return <div className="text-sm text-zinc-500">Loading receipt maker...</div>;

  const p = profiles.find((x) => x.id === r.profileId) ?? profiles[0];
  const handFonts: HandFont[] = [
    ...fonts.map((f) => ({ id: `u-${f.id}`, label: `${f.name} (my handwriting)`, family: `UserHand_${f.id}`, scale: 1.1, custom: true })),
    ...BUILTIN_HANDS,
  ];
  const ink: InkStyle = {
    hand: handFonts.find((h) => h.id === r.handFont) ?? BUILTIN_HANDS[0],
    print: PRINT_FONTS.find((f) => f.id === r.printFont) ?? PRINT_FONTS[0],
    color: INKS.find((i) => i.id === r.ink)?.color ?? INKS[0].color,
  };
  const { total } = totals(r);

  const set = <Key extends keyof Receipt>(k: Key, v: Receipt[Key]) =>
    setR((prev) => (prev ? { ...prev, [k]: v, updatedAt: new Date().toISOString() } : prev));
  const setP = <Key extends keyof Profile>(k: Key, v: Profile[Key]) =>
    setProfiles((ps) => ps!.map((x) => (x.id === p.id ? { ...x, [k]: v } : x)));
  const setLine = (id: string, patch: Partial<Line>) =>
    set("lines", r.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const setStamp = (patch: Partial<Receipt["stamp"]>) => set("stamp", { ...r.stamp, ...patch });

  const highestFor = (profileId: string) =>
    [r, ...saved].filter((s) => s.profileId === profileId).map((s) => s.number).sort().pop() ?? "000000";

  const newReceipt = () => {
    const base = blankReceipt(p.id, nextNumber(highestFor(p.id)));
    setR({ ...base, hand: r.hand, handFont: r.handFont, ink: r.ink, printFont: r.printFont, stamp: r.stamp, salesmanSign: r.salesmanSign, salesmanSignImage: r.salesmanSignImage, titleEn: r.titleEn, titleAr: r.titleAr });
    say(`New receipt ${base.number}`);
  };

  const save = () => {
    const list = [{ ...r, updatedAt: new Date().toISOString() }, ...saved.filter((s) => s.id !== r.id)];
    if (store(K.saved, list)) {
      setSaved(list);
      say(`Saved ${r.number}`);
    } else say("Browser storage is full. Export or delete old receipts.");
  };

  const addCompany = () => {
    const np = { ...blankProfile(), nameEn: "NEW COMPANY", stampTop: "NEW COMPANY", address: "", contact: "" };
    setProfiles([...profiles, np]);
    set("profileId", np.id);
    setEditCompany(true);
  };

  const removeCompany = () => {
    if (profiles.length < 2) return say("Keep at least one company.");
    if (!confirm(`Remove ${p.nameEn} from your companies?`)) return;
    const rest = profiles.filter((x) => x.id !== p.id);
    setProfiles(rest);
    set("profileId", rest[0].id);
  };

  const print = () => {
    const prev = document.title;
    document.title = `Receipt ${r.number}`;
    window.print();
    window.setTimeout(() => (document.title = prev), 500);
  };

  const downloadPdf = async () => {
    const node = sheetWrap.current?.querySelector(".receipt-sheet") as HTMLElement | null;
    if (!node) return;
    setBusy(true);
    try {
      await downloadNodeAsPdf(node, { format: "a5", filename: `Receipt-${r.number}`, title: `Receipt ${r.number}`, creator: p.nameEn });
    } catch (e) {
      console.error(e);
      say("PDF failed. Use Print and choose Save as PDF.");
    } finally {
      setBusy(false);
    }
  };

  const uploadFont = async (file: File) => {
    if (file.size > 1_500_000) return say("That font file is over 1.5 MB. Export a smaller TTF or WOFF.");
    const f: StoredFont = { id: uid(), name: file.name.replace(/\.(ttf|otf|woff2?)$/i, ""), data: await fileToDataUrl(file) };
    try {
      await registerFont(f);
    } catch {
      return say("That file did not load as a font. Use a .ttf, .otf or .woff file.");
    }
    const list = [f, ...fonts];
    if (!store(K.fonts, list)) return say("Browser storage is full; the font was not kept.");
    setFonts(list);
    set("handFont", `u-${f.id}`);
    say(`Using ${f.name}`);
  };

  const removeFont = (id: string) => {
    const list = fonts.filter((f) => f.id !== id);
    store(K.fonts, list);
    setFonts(list);
    if (r.handFont === `u-${id}`) set("handFont", BUILTIN_HANDS[0].id);
  };

  const input = "w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900";
  const lbl = "block text-xs font-medium text-zinc-500 mb-1";
  const btn = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50";
  const primary = "rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50";
  const card = "rounded-xl border border-zinc-200 bg-white p-4";
  const allHand = Object.values(r.hand).every(Boolean);
  const allPrint = Object.values(r.hand).every((v) => !v);

  return (
    <div>
      <style>{`
        @media print {
          @page { size: A5; margin: 0; }
          html, body { background: #fff !important; }
          .receipt-sheet { background: #fff !important; }
        }
      `}</style>

      <div className="print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Receipt maker</h1>
            <p className="mt-1 text-sm text-zinc-500">
              Cash receipt book layout. Pick the company, fill it in, choose what looks handwritten. Drafts save in this browser.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={newReceipt}>New</button>
            <button className={btn} onClick={save}>Save</button>
            <button className={btn} onClick={print}>Print</button>
            <button className={primary} onClick={downloadPdf} disabled={busy}>
              {busy ? "Building PDF..." : "Download PDF"}
            </button>
          </div>
        </div>
        {flash ? <p className="mt-2 text-sm text-emerald-700">{flash}</p> : null}

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {/* Company */}
          <section className={card}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-zinc-900">Company at the top</h2>
              <div className="flex gap-2">
                <button className={btn} onClick={() => setEditCompany((v) => !v)}>{editCompany ? "Done" : "Edit"}</button>
                <button className={btn} onClick={addCompany}>+ Add</button>
              </div>
            </div>
            <select className={`${input} mt-3`} value={p.id} onChange={(e) => set("profileId", e.target.value)}>
              {profiles.map((x) => (
                <option key={x.id} value={x.id}>{x.nameEn || "Untitled company"}</option>
              ))}
            </select>
            {editCompany ? (
              <div className="mt-3 space-y-2">
                <div>
                  <label className={lbl}>Name (English)</label>
                  <input className={input} value={p.nameEn} onChange={(e) => setP("nameEn", e.target.value)} />
                </div>
                <div>
                  <label className={lbl}>Name (Arabic, optional)</label>
                  <input className={input} dir="rtl" value={p.nameAr} onChange={(e) => setP("nameAr", e.target.value)} />
                </div>
                <div>
                  <label className={lbl}>Address</label>
                  <input className={input} value={p.address} onChange={(e) => setP("address", e.target.value)} />
                </div>
                <div>
                  <label className={lbl}>Contact line (phone, C.R. No, VAT No)</label>
                  <input className={input} value={p.contact} onChange={(e) => setP("contact", e.target.value)} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-zinc-600">Logo</span>
                  <button className={btn} onClick={() => logoRef.current?.click()}>Upload</button>
                  {p.logo ? <button className={btn} onClick={() => setP("logo", null)}>Remove</button> : null}
                  <span className="ml-3 text-zinc-600">Form colour</span>
                  <input type="color" value={p.formColor} onChange={(e) => setP("formColor", e.target.value)} />
                </div>
                <div className="border-t border-zinc-100 pt-2">
                  <label className={lbl}>Company stamp</label>
                  <div className="flex gap-3 text-sm text-zinc-700">
                    <label className="flex items-center gap-1">
                      <input type="radio" checked={p.stampMode === "generated"} onChange={() => setP("stampMode", "generated")} />
                      Round stamp from text
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="radio" checked={p.stampMode === "image"} onChange={() => setP("stampMode", "image")} />
                      Photo of real stamp
                    </label>
                  </div>
                  {p.stampMode === "generated" ? (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <div className="col-span-2">
                        <label className={lbl}>Around the top</label>
                        <input className={input} value={p.stampTop} onChange={(e) => setP("stampTop", e.target.value)} />
                      </div>
                      <div>
                        <label className={lbl}>Around the bottom</label>
                        <input className={input} value={p.stampBottom} onChange={(e) => setP("stampBottom", e.target.value)} />
                      </div>
                      <div>
                        <label className={lbl}>Centre</label>
                        <input className={input} value={p.stampCenter} onChange={(e) => setP("stampCenter", e.target.value)} />
                      </div>
                      <div className="col-span-2 flex items-center gap-2 text-sm text-zinc-600">
                        Ink
                        {STAMP_COLORS.map((c) => (
                          <button
                            key={c.id}
                            onClick={() => setP("stampColor", c.color)}
                            className={`h-6 w-6 rounded-full border-2 ${p.stampColor === c.color ? "border-zinc-900" : "border-transparent"}`}
                            style={{ background: c.color }}
                            aria-label={c.id}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 flex items-center gap-2 text-sm">
                      <button className={btn} onClick={() => stampRef.current?.click()}>
                        {p.stampImage ? "Replace stamp image" : "Upload stamp image"}
                      </button>
                      <span className="text-xs text-zinc-500">A PNG with a transparent or white background works best.</span>
                    </div>
                  )}
                </div>
                <button className={`${btn} text-red-600`} onClick={removeCompany}>Remove this company</button>
              </div>
            ) : null}
          </section>

          {/* Handwriting */}
          <section className={card}>
            <h2 className="font-semibold text-zinc-900">Handwriting or print</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <label className={lbl}>Handwriting</label>
                <select className={input} value={ink.hand.id} onChange={(e) => set("handFont", e.target.value)}>
                  {handFonts.map((h) => (
                    <option key={h.id} value={h.id}>{h.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={lbl}>Ink</label>
                <select className={input} value={r.ink} onChange={(e) => set("ink", e.target.value)}>
                  {INKS.map((i) => (
                    <option key={i.id} value={i.id}>{i.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={lbl}>Printed font</label>
                <select className={input} value={r.printFont} onChange={(e) => set("printFont", e.target.value)}>
                  {PRINT_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <button className={btn} onClick={() => fontRef.current?.click()}>Upload my handwriting font</button>
              {ink.hand.custom ? (
                <button className={`${btn} text-red-600`} onClick={() => removeFont(ink.hand.id.slice(2))}>Remove this font</button>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Make one free at calligraphr.com: print its template, fill it in with your pen, photograph it, upload it there and download the .ttf, then upload it here.
            </p>
            <div className="mt-3 border-t border-zinc-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500">Write these by hand (unticked = printed)</span>
                <span className="flex gap-1">
                  <button className="text-xs text-zinc-600 underline disabled:no-underline disabled:opacity-40" disabled={allHand} onClick={() => set("hand", Object.fromEntries(Object.keys(r.hand).map((k) => [k, true])) as Receipt["hand"])}>all hand</button>
                  <span className="text-zinc-300">|</span>
                  <button className="text-xs text-zinc-600 underline disabled:no-underline disabled:opacity-40" disabled={allPrint} onClick={() => set("hand", Object.fromEntries(Object.keys(r.hand).map((k) => [k, false])) as Receipt["hand"])}>all print</button>
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 text-sm text-zinc-700">
                {(Object.keys(FIELD_LABELS) as FieldKey[]).map((k) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" checked={r.hand[k]} onChange={(e) => set("hand", { ...r.hand, [k]: e.target.checked })} />
                    {FIELD_LABELS[k]}
                  </label>
                ))}
              </div>
            </div>
          </section>

          {/* Receipt details */}
          <section className={`${card} md:col-span-2`}>
            <h2 className="font-semibold text-zinc-900">Receipt details</h2>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div>
                <label className={lbl}>Receipt No.</label>
                <input className={input} value={r.number} onChange={(e) => set("number", e.target.value)} />
              </div>
              <div>
                <label className={lbl}>Date</label>
                <input type="date" className={input} value={r.date} onChange={(e) => set("date", e.target.value)} />
              </div>
              <div className="col-span-2">
                <label className={lbl}>Mr./Messrs (customer)</label>
                <input className={input} value={r.customer} onChange={(e) => set("customer", e.target.value)} />
              </div>
              <div>
                <label className={lbl}>Title (English)</label>
                <input className={input} value={r.titleEn} onChange={(e) => set("titleEn", e.target.value)} />
              </div>
              <div>
                <label className={lbl}>Title (Arabic)</label>
                <input className={input} dir="rtl" value={r.titleAr} onChange={(e) => set("titleAr", e.target.value)} />
              </div>
              <div>
                <label className={lbl}>Currency columns</label>
                <div className="flex gap-1">
                  <input className={input} value={r.currencyMajor} onChange={(e) => set("currencyMajor", e.target.value)} />
                  <input className={input} value={r.currencyMinor} onChange={(e) => set("currencyMinor", e.target.value)} />
                </div>
              </div>
              <div>
                <label className={lbl}>VAT % (0 = none)</label>
                <input className={input} value={r.vatRate} onChange={(e) => set("vatRate", e.target.value)} />
              </div>
            </div>

            <div className="mt-4">
              <div className="grid grid-cols-[1fr_70px_110px_110px_32px] gap-2 text-xs font-medium text-zinc-500">
                <span>Description</span><span>Qty</span><span>Unit price ({r.currencyMajor})</span><span className="text-right">Amount</span><span />
              </div>
              {r.lines.map((l) => (
                <div key={l.id} className="mt-1 grid grid-cols-[1fr_70px_110px_110px_32px] items-center gap-2">
                  <input className={input} value={l.desc} maxLength={42} onChange={(e) => setLine(l.id, { desc: e.target.value })} placeholder="Item" />
                  <input className={input} value={l.qty} onChange={(e) => setLine(l.id, { qty: e.target.value })} />
                  <input className={input} value={l.unit} onChange={(e) => setLine(l.id, { unit: e.target.value })} placeholder="0.000" />
                  <span className="text-right text-sm text-zinc-700">{(num(l.qty) * num(l.unit)).toFixed(3)}</span>
                  <button className="text-red-500 hover:text-red-700 disabled:opacity-30" disabled={r.lines.length < 2} onClick={() => set("lines", r.lines.filter((x) => x.id !== l.id))} title="Remove line">×</button>
                </div>
              ))}
              <div className="mt-2 flex items-center justify-between">
                <button
                  className={btn}
                  disabled={r.lines.length >= ROWS - (num(r.vatRate) > 0 ? 1 : 0)}
                  onClick={() => set("lines", [...r.lines, { id: uid(), desc: "", qty: "1", unit: "" }])}
                >
                  + Add line
                </button>
                <span className="text-sm font-semibold text-zinc-900">Total {r.currencyMajor} {total.toFixed(3)}</span>
              </div>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={lbl}>
                  Amount in words{" "}
                  <label className="ml-2 inline-flex items-center gap-1 font-normal">
                    <input type="checkbox" checked={r.wordsAuto} onChange={(e) => set("wordsAuto", e.target.checked)} /> write it for me
                  </label>
                </label>
                <input
                  className={input}
                  value={r.wordsAuto ? amountInWords(total, r.wordsMajor, r.wordsMinor) : r.words}
                  readOnly={r.wordsAuto}
                  onChange={(e) => set("words", e.target.value)}
                />
              </div>
              <div>
                <label className={lbl}>Salesman&apos;s signature (typed name, written in the handwriting)</label>
                <div className="flex gap-2">
                  <input className={input} value={r.salesmanSign} onChange={(e) => set("salesmanSign", e.target.value)} />
                  <button className={btn} onClick={() => signRef.current?.click()}>Image</button>
                  {r.salesmanSignImage ? <button className={btn} onClick={() => set("salesmanSignImage", null)}>×</button> : null}
                </div>
              </div>
              <div>
                <label className={lbl}>Receiver&apos;s signature (optional)</label>
                <input className={input} value={r.receiverSign} onChange={(e) => set("receiverSign", e.target.value)} />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-zinc-100 pt-3 text-sm text-zinc-700">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={r.stamp.show} onChange={(e) => setStamp({ show: e.target.checked })} /> Stamp
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={r.stamp.paid} onChange={(e) => setStamp({ paid: e.target.checked })} /> PAID and date in the centre
              </label>
              <label className="flex items-center gap-2">
                Size
                <input type="range" min={90} max={220} value={r.stamp.size} onChange={(e) => setStamp({ size: Number(e.target.value) })} />
              </label>
              <label className="flex items-center gap-2">
                Tilt
                <input type="range" min={-35} max={35} value={r.stamp.rot} onChange={(e) => setStamp({ rot: Number(e.target.value) })} />
              </label>
              <span className="text-xs text-zinc-500">Drag the stamp on the receipt to move it.</span>
            </div>
          </section>
        </div>
      </div>

      {/* The receipt itself (also what prints and what the PDF captures) */}
      <div ref={sheetWrap} className="mt-6 flex justify-center pb-6 print:m-0 print:block print:p-0">
        <div className="shadow-[0_1px_3px_rgba(0,0,0,0.1),0_10px_30px_rgba(0,0,0,0.08)] print:shadow-none">
          <Sheet r={r} p={p} ink={ink} onStampMove={(x, y) => setStamp({ x, y })} />
        </div>
      </div>

      {/* Saved */}
      <div className="print:hidden">
        <h2 className="text-lg font-semibold text-zinc-900">Saved receipts</h2>
        {saved.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">Nothing saved yet. Press Save to keep a copy here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white">
            {saved.map((s) => {
              const sp = profiles.find((x) => x.id === s.profileId);
              return (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <span className="font-semibold text-zinc-900">{s.number}</span>
                    <span className="ml-2 text-zinc-600">{sp?.nameEn ?? "Removed company"}</span>
                    <span className="ml-2 text-zinc-600">{s.customer || "No customer"}</span>
                    <span className="ml-2 text-zinc-400">{fmtDate(s.date)}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="mr-2 font-medium text-zinc-800">{s.currencyMajor} {totals(s).total.toFixed(3)}</span>
                    <button className={btn} onClick={() => { setR({ ...blankReceipt(s.profileId), ...s }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Open</button>
                    <button
                      className={`${btn} text-red-600`}
                      onClick={() => {
                        if (!confirm(`Delete receipt ${s.number}?`)) return;
                        const list = saved.filter((x) => x.id !== s.id);
                        store(K.saved, list);
                        setSaved(list);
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

      <input ref={logoRef} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        if (f) setP("logo", await imageFileToDataUrl(f, 300));
        e.target.value = "";
      }} />
      <input ref={stampRef} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        if (f) setP("stampImage", await imageFileToDataUrl(f, 500));
        e.target.value = "";
      }} />
      <input ref={signRef} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        if (f) set("salesmanSignImage", await imageFileToDataUrl(f, 500));
        e.target.value = "";
      }} />
      <input ref={fontRef} type="file" accept=".ttf,.otf,.woff,.woff2,font/*" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) uploadFont(f);
        e.target.value = "";
      }} />
    </div>
  );
}
