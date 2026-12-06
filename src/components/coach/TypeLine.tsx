"use client";

import { useEffect, useState } from "react";

// One line, typed. A request in plain English, then where it shipped.
// Static (first line, complete) before hydration and for reduced motion.

const LINES: { ask: string; done: string }[] = [
  { ask: "build a tax filing app for Nigerians abroad", done: "hoppertax.com" },
  { ask: "score my IELTS speaking like an examiner", done: "onterratutor.com" },
  { ask: "remind my cleaners before a guest waits", done: "20 rentals, 24/7" },
  { ask: "read my inbox and plan my day", done: "Jarvis" },
];

export function TypeLine() {
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState(LINES[0].ask);
  const [shown, setShown] = useState(true);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let off = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number) => new Promise<void>((r) => timers.push(setTimeout(r, ms)));
    (async () => {
      await wait(2600);
      for (let k = 1; !off; k++) {
        const l = LINES[k % LINES.length];
        setShown(false);
        setI(k % LINES.length);
        for (let c = 0; c <= l.ask.length && !off; c++) {
          setTyped(l.ask.slice(0, c));
          await wait(26 + Math.random() * 34);
        }
        await wait(380);
        setShown(true);
        await wait(2800);
      }
    })();
    return () => {
      off = true;
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <p className="font-mono text-[13px] leading-relaxed sm:text-sm" aria-live="off">
      <span className="ed-dim">→ </span>
      <span className="ed-mute">{typed}</span>
      {!shown && <span className="ed-caret ml-0.5 inline-block h-[1em] w-[0.5em] translate-y-[0.15em] bg-[var(--ed-ink)]" />}
      {shown && (
        <span className="ml-2 whitespace-nowrap">
          <span className="ed-signal">✓</span> {LINES[i].done}
        </span>
      )}
    </p>
  );
}
