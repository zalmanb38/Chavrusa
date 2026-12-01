import { splitBold, type ProseDoc } from "@/lib/prose";
import ProseContents, { type ContentsEntry } from "./ProseContents";

/** Renders `**bold**` runs as <strong> without dangerouslySetInnerHTML. */
function RichText({ text }: { text: string }) {
  return (
    <>
      {splitBold(text).map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold">
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}

/**
 * Anchors are numbered rather than slugged from the heading text: the
 * documents are translated, and a Hebrew heading makes no usable slug.
 * A number also keeps a link to a section valid when its wording is
 * revised.
 */
const sectionId = (index: number) => `section-${index}`;

export default function ProseDocument({
  doc,
  translationNote,
  contentsLabel,
}: {
  doc: ProseDoc;
  translationNote?: string;
  /**
   * Present on documents long enough to need navigating — the legal
   * pages. Omitted on About, which is short and has no sections to jump
   * between.
   */
  contentsLabel?: string;
}) {
  // Headings are numbered in document order so the contents list and the
  // anchors it points at can't drift apart.
  const entries: ContentsEntry[] = [];
  let heading = 0;
  const blocks = doc.blocks.map((block) => {
    if (block.type === "h2") {
      const id = sectionId(heading++);
      entries.push({ id, text: block.text });
      return { block, id };
    }
    return { block, id: undefined };
  });

  const showContents = Boolean(contentsLabel) && entries.length > 2;

  const prose = (
    <div className="flex min-w-0 max-w-[680px] flex-col gap-4">
      {blocks.map(({ block, id }, i) => {
        if (block.type === "h2") {
          return (
            <h2
              key={i}
              id={id}
              className="mt-2 scroll-mt-24 border-t border-border pt-3 font-serif text-[19px] font-semibold first:mt-0 first:border-t-0 first:pt-0"
            >
              {block.text}
            </h2>
          );
        }
        if (block.type === "ul") {
          return (
            <ul key={i} className="flex list-disc flex-col gap-2 ps-6">
              {block.items.map((item, j) => (
                <li key={j} className="leading-relaxed">
                  <RichText text={item} />
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="leading-relaxed">
            <RichText text={block.text} />
          </p>
        );
      })}
    </div>
  );

  return (
    <article
      className={`mx-auto flex flex-col gap-4 px-4 py-8 ${
        showContents ? "max-w-5xl" : "max-w-2xl"
      }`}
    >
      <header className="flex flex-col gap-2">
        <h1 className="border-b-[3px] border-primary pb-3 text-[1.9rem] font-semibold sm:text-[32px]">
          {doc.title}
        </h1>
        {doc.lastUpdated && (
          <p className="text-sm text-muted">{doc.lastUpdated}</p>
        )}
      </header>

      {translationNote && (
        <p className="border-s-2 border-accent bg-surface px-4 py-3 text-sm text-muted">
          {translationNote}
        </p>
      )}

      {showContents ? (
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-12">
          <ProseContents label={contentsLabel!} entries={entries} />
          {prose}
        </div>
      ) : (
        prose
      )}
    </article>
  );
}
