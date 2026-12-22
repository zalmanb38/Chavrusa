import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

const QUESTIONS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"] as const;

/**
 * The homepage's frequently asked questions.
 *
 * Native <details> and <summary>: every answer is in the server-rendered
 * HTML, whether or not it is open, and the browser supplies the keyboard
 * behaviour (Tab to a question, Enter or Space to open it) and the
 * expanded state that assistive technology announces. No script is needed.
 * All of them start closed. The plus turns into a minus when one opens,
 * through the `group-open` variant, and the controls sit at the end of the
 * row in logical terms, so they mirror in Hebrew.
 *
 * Links inside answers are rich-text tags in the messages, so each
 * translation puts them where its own grammar wants them.
 */
export default function HomeFaq() {
  const t = useTranslations("Faq");

  const link = (href: string) => {
    const Anchor = (chunks: React.ReactNode) => (
      <Link
        href={href}
        className="text-slate-600 underline hover:text-brass"
      >
        {chunks}
      </Link>
    );
    return Anchor;
  };

  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="scroll-mt-24 mx-auto w-full max-w-[1240px] px-6 pb-8 sm:px-14"
    >
      <div className="flex flex-col items-center gap-2 pt-2 text-center">
        <h2 id="faq-title" className="text-[28px] font-semibold text-[var(--heading)]">
          {t("title")}
        </h2>
        <span className="royal-rule" aria-hidden="true"><i /></span>
      </div>

      <div className="mx-auto mt-3 grid max-w-[68rem] items-start gap-x-8 md:grid-cols-2">
        {QUESTIONS.map((n) => (
          <details key={n} className="group border-b border-border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-2 text-[15.5px] leading-snug font-medium marker:content-none hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
              <span className="text-balance">{t(`q${n}`)}</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="size-4 shrink-0 text-brass-deep"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              >
                <path d="M3 8h10" />
                <path d="M8 3v10" className="group-open:hidden" />
              </svg>
            </summary>
            <p className="pe-8 pb-3 text-[15px] leading-[1.65] text-muted text-pretty">
              {t.rich(`a${n}`, {
                signup: link("/signup"),
                browse: link("/browse"),
                contact: link("/contact"),
                profile: link("/profile#sec-email"),
              })}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
