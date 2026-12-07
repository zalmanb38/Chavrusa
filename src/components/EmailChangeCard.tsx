/**
 * The two success states of a secure email change: one confirmation
 * received, then the address updated. An ivory card with a sage check,
 * deliberately the same for both so the second reads as the finish of the
 * first. Server-safe: no hooks, so the client fallback can reuse it.
 */
export default function EmailChangeCard({ title, body }: { title: string; body: string }) {
  return (
    <section
      role="status"
      className="rounded-[12px] border border-[#e3ddcc] bg-[#faf7ef] px-6 py-5 text-start"
    >
      <h1 className="flex items-center gap-2.5 text-xl font-semibold text-[#24405f]">
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-6 shrink-0 text-sage-deep"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="9.5" />
          <path d="M7.8 12.4l3 3 5.4-6" />
        </svg>
        {title}
      </h1>
      <p className="mt-2.5 text-base leading-relaxed">{body}</p>
    </section>
  );
}
