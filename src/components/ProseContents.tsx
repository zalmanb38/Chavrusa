"use client";

import { useEffect, useState } from "react";

export interface ContentsEntry {
  id: string;
  text: string;
}

/**
 * The contents list for a long document. Two presentations of the same
 * links: a sticky rail beside the prose on wide screens, and a collapsed
 * disclosure above it on a phone, where a permanent rail would cost more
 * than it gives back.
 *
 * The links are plain anchors, so the list still works with no JavaScript;
 * the observer only adds the "where am I" highlight on top of that.
 */
export default function ProseContents({
  label,
  entries,
}: {
  label: string;
  entries: ContentsEntry[];
}) {
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const headings = entries
      .map((e) => document.getElementById(e.id))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) return;

    // Top-weighted root margin: a heading counts as "current" once it has
    // reached the upper quarter of the viewport, which is where a reader
    // actually is, rather than when it first peeks in at the bottom.
    const observer = new IntersectionObserver(
      (observed) => {
        const visible = observed
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) setActiveId(visible[0].target.id);
      },
      { rootMargin: "-10% 0px -75% 0px", threshold: 0 },
    );

    headings.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [entries]);

  const list = (
    <ol className="flex flex-col gap-1.5">
      {entries.map((entry) => (
        <li key={entry.id}>
          <a
            href={`#${entry.id}`}
            className={`block border-s-2 py-0.5 ps-3 text-[13.5px] leading-snug transition-colors hover:text-primary ${
              activeId === entry.id
                ? "border-accent font-semibold text-primary"
                : "border-transparent text-muted"
            }`}
          >
            {entry.text}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      {/* Phone and tablet: one line until opened. */}
      <details className="group border-b border-border pb-3 lg:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-[13.5px] font-semibold uppercase tracking-[0.08em] text-muted marker:content-['']">
          {label}
          <svg
            viewBox="0 0 12 12"
            aria-hidden="true"
            className="h-3 w-3 transition-transform group-open:rotate-180"
          >
            <path
              d="M2.5 4.5 6 8l3.5-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </summary>
        <div className="pt-3">{list}</div>
      </details>

      {/* Wide: a rail that stays with the reader. */}
      <nav
        aria-label={label}
        className="hidden self-start lg:sticky lg:top-10 lg:block"
      >
        <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
          {label}
        </p>
        {list}
      </nav>
    </>
  );
}
