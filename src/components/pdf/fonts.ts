import type { FontKey, TextObj } from "./types";

// Built-in PDF fonts (no embedding) plus web fonts we embed on save.
export const FONT_LABEL: Record<FontKey, string> = {
  Helvetica: "Helvetica (sans)",
  Times: "Times (serif)",
  Courier: "Courier (mono)",
  Noto: "Noto Sans (all languages)",
  Roboto: "Roboto",
  OpenSans: "Open Sans",
  Lato: "Lato",
  Montserrat: "Montserrat",
  Merriweather: "Merriweather",
  Playfair: "Playfair Display",
};

// Files for embedded fonts (regular, bold). Standard fonts have none.
export const FONT_FILES: Partial<Record<FontKey, [string, string]>> = {
  Noto: ["NotoSans-Regular.ttf", "NotoSans-Bold.ttf"],
  Roboto: ["Roboto-Regular.ttf", "Roboto-Bold.ttf"],
  OpenSans: ["OpenSans-Regular.ttf", "OpenSans-Bold.ttf"],
  Lato: ["Lato-Regular.ttf", "Lato-Bold.ttf"],
  Montserrat: ["Montserrat-Regular.ttf", "Montserrat-Bold.ttf"],
  Merriweather: ["Merriweather-Regular.ttf", "Merriweather-Bold.ttf"],
  Playfair: ["PlayfairDisplay-Regular.ttf", "PlayfairDisplay-Bold.ttf"],
};

const webFamily = (k: FontKey) => `'PDFE ${k}'`;

export const FONT_CSS: Record<FontKey, string> = {
  Helvetica: "Helvetica, Arial, 'Liberation Sans', sans-serif",
  Times: "'Times New Roman', Times, 'Liberation Serif', serif",
  Courier: "'Courier New', Courier, 'Liberation Mono', monospace",
  Noto: `${webFamily("Noto")}, 'Noto Sans', sans-serif`,
  Roboto: `${webFamily("Roboto")}, sans-serif`,
  OpenSans: `${webFamily("OpenSans")}, sans-serif`,
  Lato: `${webFamily("Lato")}, sans-serif`,
  Montserrat: `${webFamily("Montserrat")}, sans-serif`,
  Merriweather: `${webFamily("Merriweather")}, serif`,
  Playfair: `${webFamily("Playfair")}, serif`,
};

// Distance from the top of a 1.2 line box to the baseline, as a fraction of
// the font size (from each font's vertical metrics). Used on screen and when
// writing the PDF so the text lands where the user sees it.
export const BASELINE: Record<FontKey, number> = {
  Helvetica: 0.947,
  Times: 0.9375,
  Courier: 0.866,
  Noto: 0.988,
  Roboto: 0.942,
  OpenSans: 0.988,
  Lato: 0.987,
  Montserrat: 0.959,
  Merriweather: 0.955,
  Playfair: 1.015,
};

// Baseline offset for any line height (half-leading shifts with it).
export function baselineOffset(font: FontKey, lineHeight = 1.2) {
  return BASELINE[font] + (lineHeight - 1.2) / 2;
}

export const LINE_HEIGHT = 1.2;

export const SIGNATURE_FONTS = [
  { family: "PDFE Dancing", file: "/pdf-editor/fonts/DancingScript.ttf", label: "Flowing" },
  { family: "PDFE Vibes", file: "/pdf-editor/fonts/GreatVibes.ttf", label: "Elegant" },
  { family: "PDFE Caveat", file: "/pdf-editor/fonts/Caveat.ttf", label: "Handwritten" },
];

let fontsLoaded: Promise<void> | null = null;
export function loadEditorFonts(): Promise<void> {
  if (fontsLoaded) return fontsLoaded;
  const faces = [
    ...(Object.entries(FONT_FILES) as [FontKey, [string, string]][]).flatMap(([k, [reg, bold]]) => [
      new FontFace(`PDFE ${k}`, `url(/pdf-editor/fonts/${reg})`, { weight: "400" }),
      new FontFace(`PDFE ${k}`, `url(/pdf-editor/fonts/${bold})`, { weight: "700" }),
    ]),
    ...SIGNATURE_FONTS.map((f) => new FontFace(f.family, `url(${f.file})`)),
  ];
  fontsLoaded = Promise.all(
    faces.map((f) =>
      f
        .load()
        .then((loaded) => {
          document.fonts.add(loaded);
        })
        .catch(() => undefined),
    ),
  ).then(() => undefined);
  return fontsLoaded;
}

export function cssFont(o: Pick<TextObj, "font" | "bold" | "italic" | "size">, scale = 1) {
  return `${o.italic ? "italic " : ""}${o.bold ? "700 " : "400 "}${o.size * scale}px ${FONT_CSS[o.font]}`;
}

let measureCtx: CanvasRenderingContext2D | null = null;
export function measureLine(o: Pick<TextObj, "font" | "bold" | "italic" | "size">, line: string) {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return line.length * o.size * 0.5;
  measureCtx.font = cssFont(o);
  return measureCtx.measureText(line).width;
}

export function measureTextObj(o: Pick<TextObj, "font" | "bold" | "italic" | "size" | "text"> & { lineHeight?: number }) {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  const lines = o.text.split("\n");
  let w = 0;
  if (measureCtx) {
    measureCtx.font = cssFont(o);
    for (const l of lines) w = Math.max(w, measureCtx.measureText(l || " ").width);
  }
  return { w: Math.max(w, o.size * 0.5), h: lines.length * o.size * (o.lineHeight ?? LINE_HEIGHT) };
}

// Guess a family / weight / style from a PDF font name such as
// "ABCDEF+Arial-BoldItalicMT" or the CSS family pdf.js reports.
export function guessFont(name: string, family: string): { font: FontKey; bold: boolean; italic: boolean } {
  const n = `${name} ${family}`.toLowerCase();
  let font: FontKey = "Helvetica";
  if (/courier|mono|consol|menlo/.test(n)) font = "Courier";
  else if (/times|serif|georgia|garamond|cambria|minion|book|roman|palatino/.test(n) && !/sans/.test(n)) font = "Times";
  const bold = /bold|black|heavy|semibold|demi|,b\b|-b\b/.test(n);
  const italic = /italic|oblique|,i\b|-i\b/.test(n);
  return { font, bold, italic };
}
