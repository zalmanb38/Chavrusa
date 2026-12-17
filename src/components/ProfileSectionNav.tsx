"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

export type SectionStatus = "done" | "required" | "suggested" | "none";
export interface NavSection {
  id: string;
  key: string;
  status: SectionStatus;
}

export default function ProfileSectionNav({
  sections,
}: {
  sections: NavSection[];
}) {
  const t = useTranslations("ProfileSections");
  const [active, setActive] = useState(sections[0]?.id ?? "");

  // Scroll-spy: the section whose top has most recently passed a line
  // a little under the sticky bars is the one being read.
  useEffect(() => {
    function update() {
      const line = window.innerHeight * 0.3;
      let current = sections[0]?.id ?? "";
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= line) current = s.id;
      }
      if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4)
        current = sections[sections.length - 1]?.id ?? current;
      setActive(current);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [sections]);

  // Keep the active chip visible in the phone bar.
  useEffect(() => {
    document
      .querySelector<HTMLElement>(`[data-chip="${active}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);

  return (
    <nav aria-label={t("label")} className="max-lg:sticky max-lg:top-[65px] max-lg:z-10">
      {/* Phone: one scrolling row of chips, pinned under the site bar. */}
      <ul className="-mx-6 flex gap-2 overflow-x-auto border-b border-border bg-background px-6 py-2.5 sm:-mx-8 sm:px-8 lg:hidden [&::-webkit-scrollbar]:hidden">
        {sections.map((s) => (
          <li key={s.id} className="shrink-0">
            <a
              href={`#${s.id}`}
              data-chip={s.id}
              aria-current={active === s.id ? "true" : undefined}
              className={`flex items-center gap-1.5 min-h-[44px] rounded-full border px-3.5 py-2 text-[13px] ${
                active === s.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border"
              }`}
            >
              <Mark status={s.status} onDark={active === s.id} />
              {t(s.key)}
            </a>
          </li>
        ))}
      </ul>

      {/* Wide: a ruled list down the side. */}
      <ul className="hidden gap-1 lg:flex lg:flex-col">
        {sections.map((s) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              aria-current={active === s.id ? "true" : undefined}
              className={`flex items-center gap-2.5 rounded-full px-4 py-2 text-sm ${
                active === s.id
                  ? "bg-[#0e2445] font-medium text-white"
                  : "text-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              <Mark status={s.status} onDark={active === s.id} />
              {t(s.key)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Mark({
  status,
  onDark = false,
}: {
  status: SectionStatus;
  onDark?: boolean;
}) {
  if (status === "none") return <span className="w-[13px]" aria-hidden="true" />;
  if (status === "done")
    return (
      <svg
        width="13"
        height="13"
        viewBox="0 0 13 13"
        fill="none"
        aria-hidden="true"
        className={onDark ? "" : "text-sage"}
      >
        <path
          d="M2.5 7l3 3 5-7"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
      {status === "required" ? (
        <circle cx="6.5" cy="6.5" r="3" className="fill-clay" />
      ) : (
        <circle
          cx="6.5"
          cy="6.5"
          r="4.5"
          stroke="currentColor"
          strokeWidth="1.3"
          className={onDark ? "" : "text-neutral-400"}
        />
      )}
    </svg>
  );
}
