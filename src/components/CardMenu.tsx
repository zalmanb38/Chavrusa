"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * The quiet actions on a card, behind one button.
 *
 * Report and Block used to sit under every row at the same size as
 * Connect. They are things somebody does a handful of times ever, and
 * they were on screen as often as the action the page exists for. Here
 * they are one keyboard-reachable button away, which is the right
 * distance for an action you mean rather than one you pass.
 *
 * The panel is unmounted when closed rather than hidden: nothing inside
 * is a form input the page needs submitted, and both children open their
 * own confirmation step when picked.
 */
export default function CardMenu({
  label,
  children,
}: {
  /** Accessible name — these are icon-free dots on screen. */
  label: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 min-w-11 items-center justify-center text-[17px] leading-none tracking-[0.12em] text-muted hover:text-foreground"
      >
        <span aria-hidden>···</span>
      </button>

      {open && (
        <div
          id={panelId}
          className="absolute top-full z-20 mt-1 flex w-[19rem] flex-col gap-3 border border-border bg-surface p-3 shadow-sm end-0"
        >
          {children}
        </div>
      )}
    </div>
  );
}
