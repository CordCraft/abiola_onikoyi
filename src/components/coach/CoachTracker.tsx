"use client";

import { useEffect } from "react";
import { track } from "./track";

/** Counts the page view once, then any click on an element with data-track="event:detail". */
export function CoachTracker() {
  useEffect(() => {
    track("view");
    function onClick(e: MouseEvent) {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-track]");
      if (!el) return;
      const [event, detail = ""] = (el.dataset.track ?? "").split(":");
      if (event) track(event, detail);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
