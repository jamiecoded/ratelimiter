"use client";

import { ArrowUpRight } from "lucide-react";
import { useSmoothScroll } from "./SmoothScroll";

const NAV_ITEMS = [
  { label: "Playground", href: "#playground" },
  { label: "Algorithms", href: "#algorithms" },
  { label: "Middleware", href: "#middleware" },
  { label: "Headers", href: "#headers" },
];

export function Navbar() {
  const { scrollTo } = useSmoothScroll();

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-900 bg-black/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <button
          type="button"
          onClick={() => scrollTo(0)}
          className="group flex items-center gap-2.5 text-left"
        >
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          </span>
          <span className="font-mono text-sm font-medium tracking-tight text-white">
            ratelimit<span className="text-zinc-500">.ts</span>
          </span>
        </button>

        <nav className="hidden items-center gap-8 md:flex">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(event) => {
                event.preventDefault();
                scrollTo(item.href);
              }}
              className="text-xs font-medium tracking-wide text-zinc-400 transition-colors hover:text-white"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <a
            href="https://github.com/jamiecoded/ratelimiter"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-900 hover:text-white"
          >
            GitHub
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-500" />
          </a>
        </div>
      </div>
    </header>
  );
}
