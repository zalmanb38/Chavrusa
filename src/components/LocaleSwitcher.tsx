"use client";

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

  // The approved design shows the four languages as one pill with short
  // labels. The full name stays as the accessible name and tooltip.
  const short: Record<string, string> = { en: "EN", he: "עב", fr: "FR", es: "ES" };

  return (
    <div className="inline-flex items-center gap-2">
    <span className="locale-label inline-flex items-center gap-1.5 text-[13px] font-medium">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3z" />
      </svg>
      {t("language")}
    </span>
    <div
      role="group"
      aria-label={t("language")}
      className="inline-flex items-center rounded-full border border-border p-0.5 text-[13px]"
    >
      {locales.map((l) => {
        const current = l === locale;
        return (
          <button
            key={l}
            type="button"
            lang={l}
            title={localeNames[l]}
            aria-label={localeNames[l]}
            aria-pressed={current}
            onClick={() => switchTo(l)}
            className={`locale-seg inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full px-2.5 font-semibold ${
              current ? "bg-[#d9b25f] text-[#0a1a31]" : "text-foreground/80 hover:text-brass"
            }`}
          >
            {short[l] ?? l.toUpperCase()}
          </button>
        );
      })}
    </div>
    </div>
  );
}
