"use client";

import { useEffect, useState } from "react";

// A looping "terminal" that types a plain-English request, then prints what
// shipped. Each script is a real product on this page. Static (first script,
// fully printed) for reduced motion and before hydration.

const SCRIPTS: { ask: string; out: string[] }[] = [
  {
    ask: "build a tax filing app for Nigerians at home and abroad",
    out: ["portals for customers, agents and accountants", "payments live", "shipped: hoppertax.com"],
  },
  {
    ask: "nudge my cleaners on WhatsApp before a guest waits 5 minutes",
    out: ["watching 20 properties", "reminder at 3 min", "running 24/7 since Oct 2026"],
  },
  {
    ask: "score my IELTS speaking like a real examiner",
    out: ["four sections, instant feedback", "Android + iPhone", "shipped: onterratutor.com"],
  },
  {
    ask: "read my inbox and WhatsApp, then plan my day",
    out: ["email, WhatsApp and calendar triaged", "today's plan pushed to my phone", "Jarvis is listening"],
  },
];

export function HeroTerminal() {
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState(SCRIPTS[0].ask);
  const [lines, setLines] = useState(SCRIPTS[0].out.length);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number) => new Promise<void>((r) => timers.push(setTimeout(r, ms)));

    (async () => {
      let k = 0;
      while (!cancelled) {
        const s = SCRIPTS[k % SCRIPTS.length];
        setI(k % SCRIPTS.length);
        setLines(0);
        for (let c = 0; c <= s.ask.length && !cancelled; c++) {
          setTyped(s.ask.slice(0, c));
          await wait(28 + Math.random() * 40);
        }
        await wait(450);
        for (let l = 1; l <= s.out.length && !cancelled; l++) {
          setLines(l);
          await wait(520);
        }
        await wait(2600);
        k++;
      }
    })();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, []);

  const s = SCRIPTS[i];
  return (
    <div className="glass overflow-hidden rounded-2xl text-left shadow-[0_30px_80px_-30px] shadow-accent/30">
      <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
        <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
        <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
        <span className="h-3 w-3 rounded-full bg-[#28c840]" />
        <span className="ml-3 font-mono text-[11px] text-zinc-500">after-hours ~ claude</span>
      </div>
      <div className="min-h-[188px] px-5 py-4 font-mono text-[13px] leading-relaxed sm:text-sm">
        <p className="text-zinc-200">
          <span className="text-accent">&gt; </span>
          {typed}
          {lines === 0 && <span className="caret ml-0.5 inline-block h-4 w-2 translate-y-0.5 bg-accent" />}
        </p>
        {s.out.slice(0, lines).map((l, n) => (
          <p
            key={`${i}-${n}`}
            className={`mt-1.5 ${n === s.out.length - 1 ? "font-semibold text-emerald-300" : "text-zinc-400"}`}
          >
            <span className="text-emerald-400">✓ </span>
            {l}
          </p>
        ))}
      </div>
    </div>
  );
}
