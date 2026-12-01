"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/**
 * States plainly who the site is for at the moment.
 *
 * Placed beside sign-up, where the answer is needed before someone
 * invests effort, rather than buried in terms. The site has no gender
 * field and no gender-aware matching, so this is the only thing saying
 * so.
 *
 * The contact link is a rich-text placeholder inside the sentence rather
 * than a separate key, so each translation can place it where its own
 * grammar wants it.
 */
// A client component so it can sit on the sign-up page, which is one
// itself. It takes no props that cross the boundary.
export default function MenOnlyNotice({ className }: { className?: string }) {
  const t = useTranslations("Notice");

  return (
    // The size is the caller's: on sign-up this is an aside beneath the
    // title, not a second headline, so it asks for smaller type than the
    // form it sits above. Only the brass rule is fixed here.
    <p className={`border-s-2 border-brass ps-3 ${className ?? "text-sm"}`}>
      {t.rich("menOnly", {
        link: (chunks) => (
          <Link
            href="/contact"
            className="text-slate-600 underline hover:text-brass"
          >
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}
