// Decorative gold ornaments shared by the inner Library pages (hero divider and section-heading rule).
// Purely presentational: hidden from assistive technology and direction-aware.

/** "center": short line, diamond, short line (under a hero title). "rule": the same, stretched across a section heading's full width, the diamond at the exact centre. */
export function Ornament({ variant = "center", className = "" }: { variant?: "center" | "rule"; className?: string }) {
  if (variant === "rule") {
    return (
      <div aria-hidden="true" className={`flex items-center gap-3 ${className}`}>
        <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#c48f2a]" />
        <span className="h-2 w-2 shrink-0 rotate-45 bg-[#c48f2a]" />
        <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#c48f2a]" />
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
