"use client";

// Library error boundary. A load or application error must never read as "no
// results": it says plainly that something went wrong, offers a retry, and
// shows no technical detail. Wording is the draft copy until it is approved,
// read here directly because the draft is deliberately not in messages/*.json.

import { startTransition } from "react";
import { useParams, useRouter } from "next/navigation";
import draft from "@/content/library/draft-copy.json";

type Locale = "en" | "he" | "fr" | "es";

export default function LibraryError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const raw = String((useParams() as { locale?: string }).locale ?? "en");
  const locale: Locale = raw === "he" || raw === "fr" || raw === "es" ? raw : "en";
  const t = draft[locale].Library;
  return (
    <div className="mx-auto max-w-2xl px-5 py-20" dir={locale === "he" ? "rtl" : "ltr"}>
      <div role="alert" className="rounded-2xl border border-[#7a5713] bg-[#fbf3df] p-6">
        <h1 className="font-serif text-2xl text-[#6b4c10]">{t.errT}</h1>
        <p className="mt-2 text-[#6b4c10]">{t.errB}</p>
        <button
          type="button"
          // A server error is only cleared by fetching the page again, then
          // re-rendering the boundary.
          onClick={() =>
            startTransition(() => {
              router.refresh();
              reset();
            })
          }
          className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#1c4b8f] px-6 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
        >
          {t.retry}
        </button>
      </div>
    </div>
  );
}
