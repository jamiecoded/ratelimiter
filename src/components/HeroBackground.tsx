"use client";

export function HeroBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent_100%)]"
    >
      {/* Slowly drifting minimal hairline grid */}
      <div className="hero-grid-drift absolute -inset-12 opacity-60" />

      {/* Subtle monochrome ambient glow drifting smoothly */}
      <div className="hero-orb-primary absolute left-1/2 top-[-120px] h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.09)_0%,rgba(255,255,255,0.02)_45%,transparent_70%)] blur-3xl" />
      <div className="hero-orb-secondary absolute right-[10%] top-[40px] h-[280px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.05)_0%,transparent_70%)] blur-3xl" />

      {/* Ultra-minimal horizontal light beam */}
      <div className="hero-scan-line absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
    </div>
  );
}
