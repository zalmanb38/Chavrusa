/**
 * The one section heading of the Torah Library: the title centred on its gold divider, in the interface language only.
 * Sefer cards stay bilingual; this is for headings. `count` is a small note beside the title.
 */
export default function SectionRule({ id, title, count, as: Tag = "h2" }: { id?: string; title: string; count?: string | null; as?: "h2" | "h3" }) {
  const line = <span aria-hidden="true" className="h-px flex-1 bg-[rgba(196,143,42,.55)]" />;
  return (
    <Tag id={id} className="flex flex-1 items-center gap-3 font-serif text-[21px] font-bold text-[#0e2445]">
      {line}
      <span className="text-center">
        <bdi>{title}</bdi>
        {count ? <span className="ms-2 font-sans text-[13px] font-normal text-slate-600">{count}</span> : null}
      </span>
      {line}
    </Tag>
  );
}
