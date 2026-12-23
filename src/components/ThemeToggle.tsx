"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

const DARK_SCHEME = "(prefers-color-scheme: dark)";
const KEY = "cl-theme";

/**
 * The theme is the visitor's saved choice if there is one, and otherwise
 * the system's. A saved choice lives in localStorage and is applied as
 * data-theme on <html> by a small script in the document head, before the
 * first paint, so the page never flashes the wrong theme.
 */
function subscribe(onChange: () => void) {
  const query = window.matchMedia(DARK_SCHEME);
  query.addEventListener("change", onChange);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => {
    query.removeEventListener("change", onChange);
    observer.disconnect();
  };
}

function isDark() {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === "dark") return true;
  if (chosen === "light") return false;
  return window.matchMedia(DARK_SCHEME).matches;
}

export default function ThemeToggle({ className = "" }: { className?: string }) {
  const t = useTranslations("Nav");
  const dark = useSyncExternalStore(subscribe, isDark, () => false);

  function toggle() {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Private mode: the choice still applies to this page view.
    }
  }

  const label = dark ? t("themeToLight") : t("themeToDark");

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      data-tip={label}
      className={`theme-toggle inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border ${className}`}
    >
      {dark ? (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        </svg>
      )}
    </button>
  );
}
