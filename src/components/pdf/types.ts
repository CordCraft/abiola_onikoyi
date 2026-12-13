// Shared types for the public PDF editor (/pdf-editor).
// All geometry is in "view units": the page as it is displayed at zoom 1
// (1 unit = 1 PDF point), origin top-left, y pointing down, with the page's
// own /Rotate already applied. Extra rotation the user adds is applied to the
// whole page (canvas and objects together), so objects never need re-mapping.

export type FontKey = "Helvetica" | "Times" | "Courier" | "Noto" | "Roboto" | "OpenSans" | "Lato" | "Montserrat" | "Merriweather" | "Playfair";

export type Tool =
  | "select"
  | "text"
  | "whiteout"
  | "highlight"
  | "underline"
  | "strike"
  | "rect"
  | "ellipse"
  | "line"
  | "arrow"
  | "ink"
  | "marker"
  | "link"
  | "check"
  | "cross"
  | "dot"
  | "note"
  | "redact"
  | "field-text"
  | "field-check"
  | "crop";

export type PageEntry = {
  key: string;
  kind: "pdf" | "blank" | "image";
  srcId?: string;
  srcIndex?: number;
  imageData?: string; // for kind "image"
  width: number; // view units at zoom 1 (base rotation applied)
  height: number;
  baseRotation: number; // the PDF's own /Rotate
  rotation: number; // extra rotation added in the editor: 0, 90, 180, 270
  crop?: { x: number; y: number; w: number; h: number }; // view units
};

type Base = { id: string; page: string; rotation?: number /* degrees clockwise about the centre */ };

export type Dash = "solid" | "dashed" | "dotted";

export type TextObj = Base & {
  type: "text";
  x: number;
  y: number; // top of the first line box
  text: string;
  size: number;
  font: FontKey;
  bold: boolean;
  italic: boolean;
  color: string;
  opacity: number;
  align?: "left" | "center" | "right";
  lineHeight?: number; // multiple of the font size, default 1.2
  underline?: boolean;
  strike?: boolean;
  bg?: string | null; // background colour behind the text
  border?: string | null; // border colour (callout)
  // Present when this object replaces text that was already in the PDF.
  lineId?: string;
  lineIds?: string[]; // every original line a paragraph edit replaces
  cover?: { x: number; y: number; w: number; h: number; color: string };
};

export type ImageObj = Base & {
  type: "image";
  x: number;
  y: number;
  w: number;
  h: number;
  data: string; // data URL (png or jpeg)
  opacity: number;
  role?: "signature" | "image";
};

export type BoxKind = "whiteout" | "highlight" | "rect" | "ellipse" | "link" | "check" | "cross" | "dot" | "stamp" | "note" | "redact" | "field-text" | "field-check";

export type BoxObj = Base & {
  type: "box";
  kind: BoxKind;
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string | null;
  fill: string | null;
  strokeWidth: number;
  opacity: number;
  url?: string; // kind "link": https URL or "#page=3"
  label?: string; // stamp text, note text or form field name
  dash?: Dash;
};

export type LineObj = Base & {
  type: "line";
  kind: "line" | "arrow" | "underline" | "strike";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  opacity: number;
  dash?: Dash;
};

export type InkObj = Base & {
  type: "ink";
  points: number[][]; // [x, y] pairs
  color: string;
  width: number;
  opacity: number;
};

export type EditorObject = TextObj | ImageObj | BoxObj | LineObj | InkObj;

export type DocState = {
  pages: PageEntry[];
  objects: EditorObject[];
  form: Record<string, string | boolean>;
};

export type TextLine = {
  id: string; // `${pageKey}:${n}`
  page: string;
  text: string;
  x: number;
  baseline: number;
  w: number;
  size: number;
  font: FontKey;
  bold: boolean;
  italic: boolean;
};

export type FormField = {
  id: string;
  name: string;
  kind: "text" | "checkbox" | "radio" | "select";
  x: number;
  y: number;
  w: number;
  h: number;
  multiline?: boolean;
  options?: string[];
  exportValue?: string; // for radio buttons / checkboxes
  value?: string | boolean;
  readOnly?: boolean;
};

export type HFPosition = "none" | "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";

export type ExportOptions = {
  fileName: string;
  pageRange: string; // "" = all, else "1-3,5"
  flattenForms: boolean;
  hfText: string; // header / footer template: {page} {total} {date}
  hfPosition: HFPosition;
  hfStart: number;
  watermark: string;
  watermarkImage: string | null; // data URL
  watermarkOpacity: number;
  watermarkAngle: "diagonal" | "horizontal";
  compress: "none" | "high" | "medium" | "low";
  grayscale: boolean;
  pageSize: "keep" | "a4" | "letter";
  split: "none" | "each" | "every";
  splitEvery: number;
  title: string;
  author: string;
  subject: string;
  keywords: string;
};

// Text recognised by OCR on a scanned page (view units), drawn invisibly on save so the PDF is searchable.
export type OcrWord = { text: string; x: number; baseline: number; w: number; size: number };
