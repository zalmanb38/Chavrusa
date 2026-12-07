"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/**
 * "I confirm that I am at least 18…" with the Terms and Privacy links.
 * One component so the one-time screen and the sign-up form say exactly
 * the same thing. Unticked by default; the form reads it by name.
 */
export default function AgeConsentCheckbox() {
  const t = useTranslations("AgeGate");
  const linkClass = "font-medium text-primary underline";

  return (
    <label className="flex items-start gap-2.5 text-sm leading-[1.45]">
      <input
        type="checkbox"
        name="ageConfirmed"
        className="mt-px size-[1.1rem] shrink-0 accent-primary"
      />
      <span>
        {t.rich("checkbox", {
          terms: (chunks) => (
            <Link href="/terms" target="_blank" rel="noopener" className={linkClass}>
              {chunks}
            </Link>
          ),
          privacy: (chunks) => (
            <Link href="/privacy" target="_blank" rel="noopener" className={linkClass}>
              {chunks}
            </Link>
          ),
        })}
      </span>
    </label>
  );
}
