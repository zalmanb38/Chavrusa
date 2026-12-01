"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import MessageScreen from "@/components/MessageScreen";

/**
 * Catches render failures below the locale layout, so the nav and footer
 * survive and the reader still has somewhere to go.
 *
 * No photograph here, unlike the 404: this screen appears when something
 * has already failed to load, and the one thing the reader wants is the
 * Try again button, as high up as it will go.
 *
 * Next.js deliberately withholds the real message in production, handing
 * over only a digest — the same opaque "Error 327152004" seen during the
 * blocking bug. It's shown here so it can be quoted when reporting the
 * problem, which is the only thing it's good for.
 */
export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  // `reset` still works, but `retry` is what this version of Next prefers:
  // it re-fetches the segment rather than only re-rendering it, which is
  // what actually recovers from a failed server render.
  retry: () => void;
}) {
  const t = useTranslations("ErrorPages");

  useEffect(() => {
    console.error("Unhandled render error", error);
  }, [error]);

  return (
    <MessageScreen
      title={t("errorTitle")}
      body={t("errorBody")}
      actions={
        <>
          <button
            type="button"
            onClick={() => retry()}
            className="rounded-sm bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            {t("tryAgain")}
          </button>
          <Link
            href="/"
            className="rounded-sm border border-border px-5 py-2.5 text-sm font-medium hover:bg-foreground/5"
          >
            {t("backHome")}
          </Link>
        </>
      }
      note={
        <>
          <p>
            {t("errorPersists")}{" "}
            <Link href="/contact" className="font-medium text-primary underline">
              {t("contactUs")}
            </Link>
          </p>
          {error.digest && (
            <p className="mt-1 text-xs" dir="ltr">
              {t("referenceCode")}: {error.digest}
            </p>
          )}
        </>
      }
    />
  );
}
