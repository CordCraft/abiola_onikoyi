// Small stroke icons for the PDF editor (24px grid, currentColor).
const PATHS = {
  cursor: "M5 3l13 8-6 1.5L9 19z",
  text: "M5 6V4h14v2M12 4v16M9 20h6",
  sign: "M3 17c3-1 4-7 6-7s1 6 3 6 2-3 4-3 2 2 5 2M3 21h18",
  initials: "M5 18V6l5 7 5-7v12M19 6v12",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5a1.5 1.5 0 1 0 0-.01",
  whiteout: "M4 7h16v10H4zM8 11h8",
  highlight: "M5 19h6M14 4l6 6-8 8H6v-6z",
  underline: "M7 4v6a5 5 0 0 0 10 0V4M5 20h14",
  strike: "M4 12h16M16 6.5C15 5 13.5 4.5 12 4.5c-2.5 0-4 1.3-4 3 0 4.5 8 2.5 8 7 0 1.8-1.7 3-4 3-1.8 0-3.3-.7-4.2-2",
  marker: "M4 20h16M7 16l9-9 3 3-9 9H7z",
  pen: "M4 20l4-1 11-11-3-3L5 16zM14 6l3 3",
  rect: "M4 6h16v12H4z",
  ellipse: "M12 5c4.4 0 8 3.1 8 7s-3.6 7-8 7-8-3.1-8-7 3.6-7 8-7z",
  line: "M5 19L19 5",
  arrow: "M5 19L19 5M10 5h9v9",
  check: "M4 12l5 5L20 6",
  cross: "M6 6l12 12M18 6L6 18",
  dot: "M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  undo: "M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2",
  redo: "M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h2",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14zM16 16l5 5",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  upload: "M12 20V9M7 14l5-5 5 5M5 4h14",
  pages: "M7 3h10v14H7zM4 7v14h10",
  rotL: "M4 4v5h5M4.5 9A8 8 0 1 1 6 17",
  rotR: "M20 4v5h-5M19.5 9A8 8 0 1 0 18 17",
  copy: "M8 8h12v12H8zM4 16V4h12",
  plus: "M12 5v14M5 12h14",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  form: "M4 4h16v16H4zM8 9h8M8 13h8M8 17h4",
  lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} fill={name === "dot" ? "currentColor" : "none"} />
    </svg>
  );
}
