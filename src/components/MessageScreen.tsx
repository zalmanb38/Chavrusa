import type { ReactNode } from "react";

/**
 * The shared shape for the pages that say "this didn't work": 404, the
 * render-error boundary and the suspended-account gate.
 *
 * Before this existed each of the three had its own column width,
 * alignment and type scale, so three screens that a reader meets in the
 * same frame of mind looked like three different sites. One centred
 * column, one type scale, one actions row.
 */
export default function MessageScreen({
  eyebrow,
  title,
  body,
  actions,
  note,
  children,
}: {
  /** A short figure above the title — the 404 numeral, and nothing else so far. */
  eyebrow?: ReactNode;
  title: string;
  body: string;
  /** Buttons, laid out in a row that wraps. */
  actions?: ReactNode;
  /** Fine print under a hairline: the contact line, the reference code. */
  note?: ReactNode;
  /** Anything that sits above the eyebrow, such as a photograph. */
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center px-4 py-16 text-center sm:py-20">
      {children}
      {eyebrow && (
        <p className="font-serif text-4xl leading-none font-medium text-accent">
          {eyebrow}
        </p>
      )}
      <h1 className="mt-4 text-[1.75rem] leading-tight font-semibold">
        {title}
      </h1>
      <p className="mt-3 max-w-[46ch] text-[0.95rem] leading-relaxed text-muted">
        {body}
      </p>
      {actions && (
        <div className="mt-7 flex flex-wrap justify-center gap-3">{actions}</div>
      )}
      {note && (
        <div className="mt-8 w-full border-t border-border pt-4 text-sm text-muted">
          {note}
        </div>
      )}
    </div>
  );
}
