// Decorative gold ornaments shared by the inner Library pages (hero divider and section-heading rule).
// Purely presentational: hidden from assistive technology and direction-aware.

/** "center": line, diamond, line (under a hero title). "rule": diamond that opens a fading gold rule (under a section heading). */
export function Ornament({ variant = "center", className = "" }: { variant?: "center" | "rule"; className?: string }) {
  if (variant === "rule") {
    return (
      <div aria-hidden="true" className={`flex items-center gap-2 ${className}`}>
        <span className="h-2 w-2 shrink-0 rotate-45 bg-[#c48f2a]" />
        <span className="h-px flex-1 bg-gradient-to-r from-[#c48f2a] via-[rgba(196,143,42,.35)] to-transparent rtl:bg-gradient-to-l" />
      </div>
    );
  }
  return (
    <div aria-hidden="true" className={`flex items-center justify-center gap-3 ${className}`}>
      <span className="h-px w-16 bg-gradient-to-r from-transparent to-[#d9b25f] sm:w-24" />
      <span className="h-2.5 w-2.5 rotate-45 border border-[#e8cd8a] bg-[#c48f2a]" />
      <span className="h-px w-16 bg-gradient-to-l from-transparent to-[#d9b25f] sm:w-24" />
    </div>
  );
}
