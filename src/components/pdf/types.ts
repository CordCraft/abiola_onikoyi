// Shared types for the public PDF editor (/pdf-editor).
// All geometry is in "view units": the page as it is displayed at zoom 1
// (1 unit = 1 PDF point), origin top-left, y pointing down, with the page's
// own /Rotate already applied. Extra rotation the user adds is applied to the
// whole page (canvas and objects together), so objects never need re-mapping.

export type FontKey = "Helvetica" | "Times" | "Courier" | "Noto";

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
  | "dot";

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
};

type Base = { id: string; page: string };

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
  // Present when this object replaces text that was already in the PDF.
  lineId?: string;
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

export type BoxKind = "whiteout" | "highlight" | "rect" | "ellipse" | "link" | "check" | "cross" | "dot";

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

export type ExportOptions = {
  fileName: string;
  pageRange: string; // "" = all, else "1-3,5"
  flattenForms: boolean;
  pageNumbers: "none" | "bottom-center" | "bottom-right" | "top-right";
  pageNumberFormat: "n" | "n-of-total" | "page-n";
  watermark: string;
  watermarkOpacity: number;
  compress: "none" | "high" | "medium" | "low";
};
