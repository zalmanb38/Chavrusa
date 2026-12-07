import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/**
 * A quiet, one-off safety reminder that sits beside the thing it is about,
 * with a link to the Safety Guidelines page.
 *
 * Two of them exist: privacy, when a conversation has not begun, and the
 * first meeting, when a time is being arranged. Neither asks for anything:
 * no popup, no tick box, no warning colour. A light card with a small
 * shield, in logical properties so it mirrors in Hebrew.
 *
 * The guidelines open in a new tab so a message or a half-filled form on
 * this page is still here when the reader comes back.
 */
export default function SafetyReminder({
  kind,
}: {
  kind: "conversation" | "meeting";
}) {
  const t = useTranslations("SafetyReminder");

  return (
    <div
      role="note"
      className="flex items-start gap-2.5 rounded-sm border border-border bg-surface px-3 py-2.5"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="mt-0.5 size-5 shrink-0 text-sage-deep"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
      <div className="min-w-0">
        <p className="text-[13.5px] font-semibold">{t(`${kind}Title`)}</p>
        <p className="mt-0.5 text-[13px] text-muted">{t(`${kind}Body`)}</p>
        <Link
          href="/safety"
          target="_blank"
          rel="noopener"
          className="mt-1 inline-block text-[12.5px] text-primary underline underline-offset-[3px] hover:text-accent"
        >
          {t("link")}
        </Link>
      </div>
    </div>
  );
}
