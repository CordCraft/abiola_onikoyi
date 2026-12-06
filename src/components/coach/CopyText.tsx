"use client";

import { useState } from "react";

export function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          /* clipboard blocked: the text is visible to copy by hand */
        }
      }}
      className="group inline-flex items-center gap-2 text-left text-sm"
      aria-label={`Copy ${text}`}
    >
      <span className="break-all font-mono text-[13px] text-[var(--ed-ink)]">{text}</span>
      <span className="font-mono text-[11px] uppercase tracking-wider ed-mute group-hover:text-[var(--ed-ink)]">
        {copied ? "copied" : "copy"}
      </span>
    </button>
  );
}
