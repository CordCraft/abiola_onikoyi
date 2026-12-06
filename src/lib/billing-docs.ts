// Shared helpers for the dashboard invoice and receipt makers (browser only).

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen",
  "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function under1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (r) {
    if (r < 20) parts.push(ONES[r]);
    else parts.push(TENS[Math.floor(r / 10)] + (r % 10 ? `-${ONES[r % 10]}` : ""));
  }
  return parts.join(" ");
}

export function integerInWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "Zero";
  const scales = ["", "Thousand", "Million", "Billion"];
  const out: string[] = [];
  let i = 0;
  while (n > 0 && i < scales.length) {
    const chunk = n % 1000;
    if (chunk) out.unshift(under1000(chunk) + (scales[i] ? ` ${scales[i]}` : ""));
    n = Math.floor(n / 1000);
    i++;
  }
  return out.join(" ");
}

/** "Two Hundred Fifty Bahraini Dinars and Five Hundred Fils Only" */
export function amountInWords(
  amount: number,
  major = "Bahraini Dinars",
  minor = "Fils",
  minorPerMajor = 1000,
): string {
  const digits = Math.round(Math.log10(minorPerMajor));
  const fixed = Math.abs(amount).toFixed(digits);
  const [i, f = "0"] = fixed.split(".");
  const whole = Number(i);
  const frac = Number(f);
  let s = `${integerInWords(whole)} ${major}`;
  if (frac) s += ` and ${integerInWords(frac)} ${minor}`;
  return `${s} Only`;
}

/**
 * Renders a DOM node to a PDF and downloads it. The node should be laid out at
 * 96 dpi for the chosen paper size (A4 = 794 px wide, A5 = 559 px wide).
 */
export async function downloadNodeAsPdf(
  node: HTMLElement,
  opts: { format: "a4" | "a5"; filename: string; title?: string; creator?: string },
) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas-pro"),
    import("jspdf"),
  ]);
  await document.fonts.ready;
  const canvas = await html2canvas(node, { scale: 3, backgroundColor: "#ffffff", useCORS: true });
  const pdf = new jsPDF({ unit: "mm", format: opts.format, orientation: "portrait", compress: true });
  const pageW = opts.format === "a4" ? 210 : 148;
  const pageH = opts.format === "a4" ? 297 : 210;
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
  pdf.setProperties({ title: opts.title ?? opts.filename, creator: opts.creator ?? "" });
  pdf.save(opts.filename.endsWith(".pdf") ? opts.filename : `${opts.filename}.pdf`);
}

/** Reads an image file as a data URL, downscaled to maxW px wide (SVG kept as is). */
export async function imageFileToDataUrl(file: File, maxW = 600): Promise<string> {
  const url = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  if (file.type === "image/svg+xml") return url;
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

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}
