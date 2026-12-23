import type { SafetyDoc } from "@/content/safety/types";

/**
 * The Safety Guidelines page body: an ivory card, a headline, and six
 * guidelines each marked by a green bar on the reading-start side
 * (logical properties, so it moves to the right in Hebrew). Approved
 * design, 4 Dec 2026. Green is the site's sage, used here as a decorative
 * accent with Zalman's approval.
 */
export default function SafetyGuidelines({ doc }: { doc: SafetyDoc }) {
  return (
    <div className="mx-auto max-w-[46rem] px-4 pb-14 pt-8">
      <article className="rounded-md border border-border bg-ivory px-6 pb-8 pt-7 sm:px-14 sm:pb-[3.25rem] sm:pt-12">
        <h1 className="border-b border-border pb-3.5 text-[0.78rem] font-semibold uppercase tracking-[0.14em] text-muted">
          {doc.title}
        </h1>
        <h2 className="mt-6 text-[1.9rem] font-bold leading-[1.15] text-[var(--heading)] sm:text-[32px]">
          {doc.headline}
        </h2>
        <p className="mt-3 max-w-[30rem] leading-normal text-muted">
          {doc.intro}
        </p>
        <ul className="mt-10 flex flex-col gap-[1.9rem] sm:gap-[2.15rem]">
          {doc.items.map((item) => (
            <li key={item.title} className="flex items-stretch gap-[1.1rem]">
              <span aria-hidden="true" className="w-[5px] flex-none rounded-sm bg-sage-deep" />
              <div>
                <h3 className="mb-1 text-[19px] font-semibold leading-tight text-[var(--heading)]">
                  {item.title}
                </h3>
                <p className="leading-relaxed text-muted">
                  {item.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </article>
    </div>
  );
}
