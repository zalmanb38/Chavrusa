"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { locales, localeNames } from "@/i18n/routing";

export default function LocaleSwitcher() {
  const t = useTranslations("Common");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();

  function switchTo(nextLocale: string) {
    if (nextLocale === locale) return;
    // Library views are shareable and keep their state (reference, format,
    // language, edition, search) when the language changes. Other pages are
    // unchanged.
    const query: Record<string, string | string[]> = {};
    if (pathname.startsWith("/library")) {
      new URLSearchParams(window.location.search).forEach((value, key) => {
        const old = query[key];
        query[key] = old === undefined ? value : Array.isArray(old) ? [...old, value] : [old, value];
      });
    }
    router.replace(
      // @ts-expect-error -- dynamic route params from useParams
      { pathname, params, query },
      { locale: nextLocale },
    );
  }

  // One control: a globe and the current language written out in full. Choosing opens a short list of the four languages, each in
  // its own name; the current one is marked. Escape or a click elsewhere closes it, and focus returns to the control.
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={root} className="locale-dropdown relative inline-flex">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${t("language")}: ${localeNames[locale as keyof typeof localeNames] ?? locale}`}
        onClick={() => setOpen((o) => !o)}
        className="locale-trigger inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border px-3.5 text-[14.5px] font-medium"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3z" />
        </svg>
        <span lang={locale}>{localeNames[locale as keyof typeof localeNames] ?? locale}</span>
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={open ? "rotate-180" : ""}>
          <path d="M2 4l4 4 4-4" />
        </svg>
      </button>
      {open ? (
        <ul role="group" aria-label={t("language")} className="locale-list absolute end-0 top-full z-40 mt-2 min-w-[11rem] overflow-hidden rounded-xl border p-1 shadow-lg">
          {locales.map((l) => {
            const current = l === locale;
            return (
              <li key={l}>
                <button
                  type="button"
                  lang={l}
                  aria-pressed={current}
                  onClick={() => {
                    setOpen(false);
                    switchTo(l);
                  }}
                  className={`locale-seg flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 text-start text-[15px] ${current ? "font-semibold" : ""}`}
                >
                  {localeNames[l]}
                  {current ? <span aria-hidden="true">✓</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
