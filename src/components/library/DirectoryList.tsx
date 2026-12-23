import { groupByKind, type DirectoryEntry } from "@/lib/library/directory";

const ExternalMark = ({ className }: { className: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
);

type Labels = { kinds: Record<string, string>; partner: string; opens: string; sr: string; headingLevel: "h2" | "h3" };

/** Entries grouped by kind as cream and gold link cards. Every card opens the publisher's own site in a new tab. */
export default function DirectoryList({ entries, locale, labels, flat = false }: { entries: DirectoryEntry[]; locale: string; labels: Labels; flat?: boolean }) {
  const Heading = labels.headingLevel;
  if (flat) return <Cards entries={entries} locale={locale} labels={labels} />;
  return (
    <div className="space-y-6">
      {groupByKind(entries).map((g) => (
        <section key={g.kind} aria-labelledby={`dir-${g.kind}`}>
          <Heading id={`dir-${g.kind}`} className="font-serif text-xl text-[#0e2445]">
            {labels.kinds[g.kind]}
          </Heading>
          <Cards entries={g.entries} locale={locale} labels={labels} />
        </section>
      ))}
    </div>
  );
}

function Cards({ entries, locale, labels }: { entries: DirectoryEntry[]; locale: string; labels: Labels }) {
  return (
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map((e) => (
              <li key={e.id}>
                <a
                  href={e.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-full min-h-11 items-center justify-between gap-3 rounded-xl border border-[rgba(196,143,42,.42)] bg-white px-4 py-3 shadow-[0_2px_8px_rgba(14,36,69,.07)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                >
                  <span>
                    <span className="block font-serif text-[19px] leading-tight text-[#0e2445]"><bdi>{locale === "he" && e.hebrew ? e.hebrew : e.name}</bdi></span>
                    {e.desc ? <span className="mt-0.5 block text-[14px] leading-snug text-slate-700">{e.desc[locale] ?? e.desc.en}</span> : null}
                    {e.relationship === "partner" ? <span className="mt-1 inline-block rounded-full bg-[#0e2445] px-2 py-0.5 text-[12.5px] text-[#e8cd8a]">{labels.partner}</span> : null}
                  </span>
                  <ExternalMark className="h-4 w-4 shrink-0 text-[#55657c] rtl:-scale-x-100" />
                  <span className="sr-only">
                    {labels.opens} {new URL(e.url).host} ({labels.sr})
                  </span>
                </a>
              </li>
            ))}
          </ul>
  );
}
