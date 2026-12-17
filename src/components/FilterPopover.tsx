"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * A filter-bar button with a panel under it.
 *
 * The same control MultiSelectFilter draws for itself, but holding
 * whatever is passed to it — the place cascade, which is three inputs
 * that narrow each other and so can't be a list of checkboxes.
 *
 * The panel is hidden with the `hidden` attribute rather than unmounted.
 * Hidden inputs still submit, so closing the panel keeps the filter;
 * unmounting it would silently drop a chosen city on the way to the
 * server.
 */
export default function FilterPopover({
  label,
  count = 0,
  children,
}: {
  label: string;
  /** How many of the filters inside are set; shown on the button. */
  count?: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative text-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={`flex min-h-[44px] items-center gap-2 border px-3 py-2 text-start text-[13.5px] whitespace-nowrap focus:outline-none ${
          count > 0
            ? "border-primary bg-slate-100 text-slate-600"
            : "border-border hover:bg-surface"
        }`}
      >
        {label}
        {count > 0 && <span className="font-semibold">{count}</span>}
        <span aria-hidden className="text-neutral-400">
          {open ? "▴" : "▾"}
        </span>
      </button>

      <div
        id={panelId}
        hidden={!open}
        className="absolute top-full z-20 mt-1 flex w-[17rem] flex-col gap-4 border border-border bg-surface p-4 shadow-sm"
      >
        {children}
      </div>
    </div>
  );
}
