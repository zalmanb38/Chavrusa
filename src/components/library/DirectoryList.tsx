import { consolidateDirectory, groupByKind, type DirectoryEntry } from "@/lib/library/directory";

const ExternalMark = ({ className }: { className: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
);

type Labels = { kinds: Record<string, string>; actions: { website: string; app: string; teacher: string }; partner: string; opens: string; sr: string; headingLevel: "h2" | "h3" };

/** Entries grouped by kind as cream and gold link cards. Every card opens the publisher's own site in a new tab. */
export default function DirectoryList({ entries, locale, labels, flat = false }: { entries: DirectoryEntry[]; locale: string; labels: Labels; flat?: boolean }) {
  const Heading = labels.headingLevel;
  if (flat) return <Cards entries={entries} locale={locale} labels={labels} />;
  return (
    <div className="space-y-6">
      {groupByKind(consolidateDirectory(entries).map((c) => c.lead)).map((g) => (
        <section key={g.kind} aria-labelledby={`dir-${g.kind}`}>
          <Heading id={`dir-${g.kind}`} className="font-serif text-xl text-[#0e2445]">
            {labels.kinds[g.kind]}
          </Heading>
          <Cards entries={entries.filter((e) => consolidateDirectory(entries).some((c) => g.entries.includes(c.lead) && c.members.includes(e)))} locale={locale} labels={labels} />
        </section>
      ))}
    </div>
  );
}

function Cards({ entries, locale, labels }: { entries: DirectoryEntry[]; locale: string; labels: Labels }) {
  return (
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {consolidateDirectory(entries).map(({ lead: e, members }) => members.length > 1 ? (
              <li key={e.id}>
                <GroupCard lead={e} members={members} locale={locale} labels={labels} />
              </li>
            ) : (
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

/** One provider, one card: its name, the teacher beneath, and one action per distinct address. */
function GroupCard({ lead, members, locale, labels }: { lead: DirectoryEntry; members: DirectoryEntry[]; locale: string; labels: Labels }) {
  const name = (e: DirectoryEntry) => (locale === "he" && e.hebrew ? e.hebrew : e.name);
  const teachers = members.filter((m) => m.kind === "teacher" && m !== lead);
  const actions = members.filter((m, i) => members.findIndex((o) => o.url === m.url) === i);
  const word = (e: DirectoryEntry) => (e.kind === "app" ? labels.actions.app : e.kind === "teacher" ? labels.actions.teacher : labels.actions.website);
  return (
    <div className="flex h-full flex-col gap-2 rounded-xl border border-[rgba(196,143,42,.42)] bg-white px-4 py-3 shadow-[0_2px_8px_rgba(14,36,69,.07)]">
      <div>
        <span className="block font-serif text-[19px] leading-tight text-[#0e2445]"><bdi>{name(lead)}</bdi></span>
        {teachers.map((t) => (<span key={t.id} className="block text-[15px] font-semibold leading-snug text-[#0e2445]"><bdi>{name(t)}</bdi></span>))}
        {lead.desc ? <span className="mt-0.5 block text-[14px] leading-snug text-slate-700">{lead.desc[locale] ?? lead.desc.en}</span> : null}
        {members.some((m) => m.relationship === "partner") ? <span className="mt-1 inline-block rounded-full bg-[#0e2445] px-2 py-0.5 text-[12.5px] text-[#e8cd8a]">{labels.partner}</span> : null}
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        {actions.map((m) => (
          <a key={m.id} href={m.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#d9dee6] px-4 text-[14px] font-semibold text-[#1c4b8f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
            {word(m)}
            <ExternalMark className="h-3.5 w-3.5 shrink-0 rtl:-scale-x-100" />
            <span className="sr-only">
              {name(m)}: {labels.opens} {new URL(m.url).host} ({labels.sr})
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
