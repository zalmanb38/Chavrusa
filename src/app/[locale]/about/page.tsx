import type { Metadata } from "next";
import { Fragment } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ImageSlot from "@/components/ImageSlot";
import MenOnlyNotice from "@/components/MenOnlyNotice";
import { getAboutContent } from "@/content/about";
import { splitBold } from "@/lib/prose";
import { localeAlternates } from "@/lib/seo";

// Public by design: no auth check, so it renders for signed-out visitors
// and for crawlers.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: `${getAboutContent(locale).title} · Chavrusa Link`,
    alternates: localeAlternates(locale, "/about"),
  };
}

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
 * About has its own renderer rather than going through ProseDocument.
 *
 * Privacy and Terms are documents you consult; About is the one page a
 * visitor reads straight through to decide whether this is for them. It
 * wants an entry point and a centre of gravity — a standfirst and the
 * Mitteler Rebbe's teaching set apart — which the legal pages have no use
 * for. Keeping that here leaves ProseDocument doing one thing well for
 * the two pages that share it.
 */
export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const doc = getAboutContent(locale);
  const t = await getTranslations("Home");

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8">
      {/* Nameplate first. The page used to open on an unlabelled 280px
          photograph, so on a phone you scrolled a full screen before
          anything told you which page you were on. */}
      <header>
        <h1 className="border-b-[3px] border-primary pb-3 text-[1.75rem] font-semibold sm:text-[28px]">
          {doc.title}
        </h1>
      </header>

      {/* The beis medrash panorama is 3.4:1, so it reads as a band under
          the nameplate rather than a block above it. */}
      <ImageSlot
        direction="Beis medrash — shtenders and seforim, no faces"
        src="/photos/p6-beis-medrash.jpg"
        alt=""
        height={190}
        className="mt-6"
      />

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_236px]">
        <article className="flex max-w-[40em] flex-col gap-4">
          {doc.blocks.map((block, i) => {
            if (block.type === "h2") {
              return (
                <h2
                  key={i}
                  className="mt-4 font-serif text-[19px] font-semibold"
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

            // The standfirst: the sentence that says what the site is for,
            // set a step up so the page has somewhere to start.
            if (block.emphasis === "lead") {
              return (
                <Fragment key={i}>
                  <p className="text-[19px] leading-[1.55]">
                    <RichText text={block.text} />
                  </p>

                  {/* Who the site is currently for, said on the page a
                      cautious visitor reads before deciding — not only
                      on the sign-up form, where a woman reached it after
                      filling in her email and password. Same approved
                      string, one page earlier. */}
                  <MenOnlyNotice className="text-[14.5px] leading-snug text-muted" />
                </Fragment>
              );
            }

            // The teaching the whole page rests on, inset behind a brass
            // rule. Same words, in the same order, in the same place.
            if (block.emphasis === "quote") {
              return (
                <blockquote
                  key={i}
                  className="my-2 border-s-[3px] border-brass ps-5 leading-relaxed text-neutral-800"
                >
                  <RichText text={block.text} />
                </blockquote>
              );
            }

            return (
              <p key={i} className="leading-relaxed">
                <RichText text={block.text} />
              </p>
            );
          })}
        </article>

        {/* The rail is what puts the empty half of a 1440px screen to
            work: the way out of the page, following you down it. A third
            photograph was tried here and dropped — the halftone screen is
            a fixed 3px tile, so at 236px wide every candidate turned to
            haze or to a dark rectangle. Below lg the rail disappears and
            the closing row takes over. */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 flex flex-col gap-6">
            <div className="flex flex-col gap-3 border-t-2 border-brass pt-5">
              <Link
                href="/signup"
                className="bg-primary px-5 py-3 text-center text-[15px] font-semibold text-primary-foreground hover:bg-slate-600"
              >
                {t("getStarted")}
              </Link>
              <Link
                href="/browse"
                className="border border-border px-5 py-3 text-center text-[15px] hover:bg-surface"
              >
                {t("browseChavrusas")}
              </Link>
            </div>
          </div>
        </aside>
      </div>

      {/* Below lg, where the rail isn't there, the two links close the
          page instead. */}
      <div className="mt-10 border-t border-border pt-8 lg:hidden">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/signup"
            className="bg-primary px-6 py-3 text-center text-[15px] font-semibold text-primary-foreground hover:bg-slate-600"
          >
            {t("getStarted")}
          </Link>
          <Link
            href="/browse"
            className="border border-border px-6 py-3 text-center text-[15px] hover:bg-surface"
          >
            {t("browseChavrusas")}
          </Link>
        </div>
      </div>
    </div>
  );
}
