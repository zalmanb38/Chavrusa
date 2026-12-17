"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";

export interface MultiSelectOption {
  value: string;
  label: string;
}

/**
 * A multi-select that reads as one control instead of a row of boxes.
 *
 * The checkboxes are the real form inputs — the panel is hidden with CSS
 * rather than unmounted, because an unmounted checkbox submits nothing
 * and closing the panel would silently drop the filter.
 */
export default function MultiSelectFilter({
  name,
  label,
  options,
  initialSelected,
  emptyLabel,
  onSelectionChange,
  inline = false,
}: {
  name: string;
  label: string;
  options: MultiSelectOption[];
  initialSelected: string[];
  emptyLabel: string;
  /**
   * For a client parent that has to react to the choice — the location
   * cascade, where the country decides whether a region list exists at
   * all. Server components must not pass this: a function cannot cross
   * the RSC boundary.
   */
  onSelectionChange?: (values: string[]) => void;
  /**
   * The filter-bar form. One button carrying its own label and the
   * number of values chosen, sized to its text rather than to a grid
   * column — so four filters and a search box fit on one line instead of
   * on four. The stacked form, with the label above the control, is
   * still what the profile and the advanced panel use.
   */
  inline?: boolean;
}) {
  // The "3 selected" summary is translated here rather than passed in as
  // a formatter. Only serializable values cross the server/client
  // boundary, and handing a Server Component's `t` to a Client Component
  // throws at render — it can't go in the RSC payload.
  const t = useTranslations("Browse");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>(initialSelected);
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

  // Up to two, name them — it's shorter than "2 selected" and says more.
  const summary =
    selected.length === 0
      ? emptyLabel
      : selected.length <= 2
        ? options
            .filter((o) => selected.includes(o.value))
            .map((o) => o.label)
            .join(", ")
        : t("nSelected", { count: selected.length });

  if (inline) {
    return (
      <div ref={containerRef} className="relative text-sm">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className={`flex min-h-[44px] items-center gap-2 border px-3 py-2 text-start text-[13.5px] whitespace-nowrap focus:outline-none ${
            selected.length > 0
              ? "border-primary bg-slate-100 text-slate-600"
              : "border-border hover:bg-surface"
          }`}
        >
          {label}
          {selected.length > 0 && (
            <span className="font-semibold">{selected.length}</span>
          )}
          <span aria-hidden className="text-neutral-400">
            {open ? "\u25b4" : "\u25be"}
          </span>
        </button>

        <div
          id={panelId}
          hidden={!open}
          className="absolute top-full z-20 mt-1 flex max-h-64 w-max min-w-full flex-col gap-2 overflow-y-auto border border-border bg-surface p-3 shadow-sm"
        >
          {options.map((option) => (
            <label key={option.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name={name}
                value={option.value}
                checked={selected.includes(option.value)}
                onChange={() => {
                  const next = selected.includes(option.value)
                    ? selected.filter((v) => v !== option.value)
                    : [...selected, option.value];
                  setSelected(next);
                  onSelectionChange?.(next);
                }}
                className="accent-primary"
              />
              {option.label}
            </label>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative flex flex-col gap-1.5 text-sm">
      {/* The same label and control treatment as the plain inputs beside
          it — "Label — the only chrome voice" from the Browse design, and
          square corners, so a multi-select doesn't read as a different
          kind of thing from the keyword box next to it. */}
      <span className="text-[11.5px] tracking-[0.14em] text-muted uppercase">
        {label}
      </span>

      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 border border-border bg-transparent px-3 py-2 text-start text-sm focus:border-primary focus:outline-none"
      >
        <span className={selected.length === 0 ? "text-muted" : undefined}>
          {summary}
        </span>
        <span aria-hidden className="text-muted">
          {open ? "▴" : "▾"}
        </span>
      </button>

      <div
        id={panelId}
        hidden={!open}
        className="absolute top-full z-20 mt-1 flex max-h-64 w-max min-w-full flex-col gap-2 overflow-y-auto border border-border bg-surface p-3 shadow-sm"
      >
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name={name}
              value={option.value}
              checked={selected.includes(option.value)}
              onChange={() => {
                // Computed outside the updater: React may call an updater
                // twice, and a callback fired from inside one would run
                // twice with it.
                const next = selected.includes(option.value)
                  ? selected.filter((v) => v !== option.value)
                  : [...selected, option.value];
                setSelected(next);
                onSelectionChange?.(next);
              }}
              className="accent-primary"
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  );
}
