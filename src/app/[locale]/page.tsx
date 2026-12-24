import Image from "next/image";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ShareButton from "@/components/ShareButton";
import HomeFaq from "@/components/HomeFaq";
import EndorsementHome from "@/components/EndorsementHome";
import { getFeaturedEndorsement, localize } from "@/lib/endorsements/registry";
import LaunchStatsCard from "@/components/LaunchStatsCard";
import { topicNameEn, topicNameHe } from "@/lib/topic-names";
import { metaFor } from "@/lib/page-metadata";
import { homeStructuredData } from "@/lib/seo";
import { publicSubjectCounts } from "@/lib/public-counts";

/**
 * The homepage, rebuilt to the Broadsheet handoff.
 *
 * Load-bearing rules from the design, easy to lose in a refactor:
 * whitespace and hairlines instead of boxes; the section-head pattern
 * (1px top rule, then H2 baseline-aligned against a small uppercase
 * label); content hugging the left with air held on the right; and
 * exactly one full-bleed colour band per page — here, the closing CTA.
 */

// Two full rows of four. Every key here is a real TOPIC_KEY, so each tile
// links to a Browse filter that can actually return people.
const SUBJECTS = [
  "gemara",
  "chumash",
  "chassidus",
  "tanya",
  "rambam",
  "halacha",
  "shaarHabitachon",
  "mishnah",
] as const;

const STEPS = ["1", "2", "3", "4"] as const;

// Title, description, canonical, hreflang and share card for the home page.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return metaFor(locale, "home", "");
}

// Rebuilt at most every five minutes; the subject counts are the only live data.
export const revalidate = 300;

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ endorsement?: string }>;
}) {
  const { locale } = await params;
  // Design review only: ?endorsement=editorial picks the second concept when
  // a local preview file is loaded. Published entries always use "compact"
  // until the owner chooses.
  const { endorsement: endorsementParam } = await searchParams;
  const featured = getFeaturedEndorsement();
  const endorsementVariant =
    process.env.ENDORSEMENTS_PREVIEW_FILE && endorsementParam === "editorial"
      ? "editorial"
      : "compact";
  setRequestLocale(locale);

  const t = await getTranslations("Home");
  const tMeta = await getTranslations("Meta");
  // "<" is escaped so nothing in the data can close the script element.
  const structuredData = JSON.stringify(
    homeStructuredData(locale, tMeta("homeDescription")),
  ).replace(/</g, "\\u003c");

  // Real counts, not the design's sample figures. Comes from a
  // security-definer function because this page is public and profiles
  // are not — it returns counts and nothing else.
  // This page is built once for everyone and refreshed every few minutes, so
  // it never reads the session. Where a member sees something different, both
  // versions are in the page and the browser shows the right one: [data-anon-only]
  // and [data-member-only] (see globals.css and SessionNav). Until the browser
  // knows, a member sees neither, rather than the wrong one.
  const { data: counts, error: countsError } = await publicSubjectCounts();
  if (countsError) console.error("Subject counts unavailable", countsError);

  const learnersByTopic = new Map(
    ((counts ?? []) as { topic: string; learners: number }[]).map((row) => [
      row.topic,
      Number(row.learners),
    ]),
  );

  return (
    <div className="flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: structuredData }}
      />
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      {/* Full-bleed masthead: the same single photograph, run to the
          edge of the window and faded into the paper rather than parked
          in a box beside the text. One picture, used properly. */}
      {/* On a phone the photograph is a band of its own above the words:
          a column 390px wide has no room beside the text for a picture to
          be seen in, and behind the text it washes out to nothing. */}
      {/* The blur is not a style choice. This photograph is generated,
          and the Hebrew on the page it shows is not text — the header
          reads "מאימתי פרק ראשון ברכות" but the columns under it are
          shapes, and there is no tzuras hadaf around them. Blurred this
          far nothing resolves into letters, so the picture says "an open
          sefer" and stops claiming to be a daf anyone could read. The
          scale-105 is there because a blur samples past its own edges
          and would otherwise leave the frame feathered.
          Take the blur off only when a real photograph replaces this
          file, not when someone decides the hero looks soft. */}
      <div className="cl-hero relative h-[150px] w-full overflow-hidden sm:hidden">
        <Image src="/photos/p1-gemara-shtender.jpg" alt="" fill sizes="100vw" priority aria-hidden className="cl-hero-photo scale-105 object-cover object-[60%_45%]" />
        <div className="cl-hero-tint absolute inset-0" />
      </div>

      <section className="cl-hero relative isolate overflow-hidden">
        <Image src="/photos/p1-gemara-shtender.jpg" alt="" fill sizes="100vw" aria-hidden className="cl-hero-photo -z-20 hidden scale-105 object-cover object-[70%_40%] sm:block" />
        <div className="cl-hero-tint absolute inset-0 -z-10 hidden sm:block" />
        {/* Paper over the reading side, photograph over the far side. Mirrored for Hebrew. */}
        <div className="cl-hero-wash absolute inset-0 -z-10 hidden sm:block" />
        <div className="mx-auto w-full max-w-[1240px] px-6 pt-5 pb-5 sm:px-14 sm:pt-8 sm:pb-6">
          <div className="flex max-w-[44em] flex-col items-start gap-3">
          {/*
            Pirkei Avos 1:6. The nikud is part of the text and must not be
            stripped; lang and dir are set on the span itself because this
            is a Hebrew run inside an otherwise-English page, not a
            direction change for the whole element.
          */}
          <p
            lang="he"
            dir="rtl"
            className="text-[25px] text-brass-deep"
          >
            וּקְנֵה לְךָ חָבֵר
          </p>

          <h1 className="text-[2.125rem] leading-[1.06] font-semibold text-balance sm:text-[3.125rem]">
            {t("heroTitle")}
          </h1>

          <p className="max-w-[38em] text-[16.5px] leading-[1.65]">
            {t("heroLead")}
          </p>

          {/* Each button sized to its own text rather than filling the
              column: two full-width blocks stacked read as a form to work
              through rather than as a choice between two ways in. */}
          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <div data-member-only className="contents">
              <Link
                href="/browse"
                className="bg-primary px-[22px] py-[11px] text-[15px] font-semibold text-primary-foreground hover:bg-slate-600"
              >
                {t("browseChavrusas")}
              </Link>
            </div>
            <div data-anon-only className="contents">
                <Link
                  href="/signup"
                  className="bg-primary px-[22px] py-[11px] text-[15px] font-semibold text-primary-foreground hover:bg-slate-600"
                >
                  {t("getStarted")}
                </Link>
                <Link
                  href="/browse"
                  className="rounded-full border border-border bg-background/85 px-[22px] py-[11px] text-[15px] hover:bg-surface"
                >
                  {t("browseChavrusas")}
                </Link>
            </div>
          </div>

          <p data-anon-only className="text-[13px] text-muted">{t("heroReassurance")}</p>
          </div>
        </div>
      </section>

      {/* ── How the matching works ───────────────────────────────────── */}
      <section id="how" className="mx-auto w-full max-w-[1240px] px-6 pb-8 sm:px-14">
        <div className="flex flex-col items-center gap-2 pt-7 text-center">
          <h2 className="text-[28px] font-semibold text-[var(--heading)]">{t("howTitle")}</h2>
          <span className="royal-rule" aria-hidden="true"><i /></span>
        </div>

        {/* Row gap is the larger one: once the grid folds to two columns and
            then one, the steps stack, and the space that reads as "between
            columns" horizontally is far too tight vertically. */}
        <div className="mt-4 grid items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((numeral, i) => (
            <div key={numeral} className="royal-card flex flex-col p-4">
              {/* The numeral sits on the title's own line rather than on a
                  line of its own: four 48px figures each reserving a row
                  was most of this section's height on a phone, and the
                  number means nothing apart from the step it counts. */}
              <div className="mb-1.5 flex items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-brass bg-[#0e2445] text-[16px] leading-none text-[#e8cd8a]">
                  {numeral}
                </span>
                {/* Two lines' worth of floor: titles run to one or two
                    lines depending on the language, and without it the
                    bodies start at different heights across the four
                    columns. */}
                <h3 className="text-[17.5px] leading-[1.25] font-semibold text-balance text-[var(--heading)]">
                  {t(`step${i + 1}Title`)}
                </h3>
              </div>
              <p className="text-[14.5px] leading-[1.5] text-muted text-pretty">
                {t(`step${i + 1}Body`)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* ── What people are learning ─────────────────────────────────── */}
      <section className="mx-auto w-full max-w-[1240px] px-6 pb-12 sm:px-14">
        <div className="flex flex-col items-center gap-3 pt-6 text-center">
          <h2 className="text-[28px] font-semibold text-[var(--heading)]">{t("subjectsTitle")}</h2>
          <span className="royal-rule" aria-hidden="true"><i /></span>
          <Link
            href="/browse"
            className="text-sm text-slate-600 underline hover:text-brass"
          >
            {t("seeAllSubjects")}
          </Link>
        </div>

<div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {SUBJECTS.map((subject) => (
            <Link
              key={subject}
              href={{ pathname: "/browse", query: { topic: subject } }}
              className="flex flex-col items-center gap-0.5 rounded-t-[60px] rounded-b-2xl border border-brass-tint/70 bg-[var(--card)] px-4 pt-6 pb-4 text-center shadow-[0_6px_18px_-12px_rgba(14,36,69,0.35)] hover:border-brass"
            >
              {/* Hebrew as an accent inside the interface — its own
                  direction, not the tile's. dir stays for correct shaping,
                  but on an English page the alignment is overridden, or
                  rtl puts this line in the tile's opposite corner from the
                  English one below it. On a Hebrew page the tile is
                  already right-aligned and the override would be the thing
                  splitting the two lines apart, so it is LTR-only. */}
              <span
                lang="he"
                dir="rtl"
                className="text-[20px] leading-tight text-brass-deep"
              >
                {topicNameHe(subject)}
              </span>
              <span className="text-[15px] leading-tight">
                {topicNameEn(subject)}
              </span>
              {/* Never shown as zero: a card reading "0 learners" is
                  worse than one that doesn't claim a number. An invitation
                  goes there instead, which also keeps every tile the same
                  height — a subject nobody has picked yet used to sit a
                  line shorter than its neighbours. */}
              <span className="text-[13px] text-muted">
                {(learnersByTopic.get(subject) ?? 0) > 0
                  ? t("subjectLearners", {
                      count: learnersByTopic.get(subject) ?? 0,
                    })
                  : t("subjectBeFirst")}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Frequently asked questions ───────────────────────────────── */}
      <HomeFaq />

      {/* ── Words of Encouragement (renders nothing without a published entry) */}
      {featured && (
        <EndorsementHome item={localize(featured, locale)} variant={endorsementVariant} />
      )}

      {/* ── Closing CTA: the one full-bleed colour band on the page ──── */}
      <section className="royal-band royal-lattice border-t-2 border-brass bg-[#0e2445] text-ivory">
        {/* items-stretch rather than items-center: the stats card grows to
            match whatever height the sign-up column ends up at, instead of
            sitting shorter and centered beside it. If the goal has been
            met, LaunchStatsCard renders nothing and the right column is
            simply air — which is the page's own rule for this layout. */}
        <div className="mx-auto grid w-full max-w-[1240px] items-stretch gap-8 px-6 py-12 sm:px-14 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="flex flex-col justify-center gap-3">
            <h2 className="text-[1.75rem] font-semibold sm:text-[30px]">
              {t("ctaTitle")}
            </h2>
            <p className="max-w-[34em] text-[15.5px] text-ivory/90">
              {t("ctaBody")}
            </p>

            {/*
              A plain GET form rather than a scripted capture: it hands the
              address to the sign-up page, which is the only thing the
              design's input can usefully do here, and it works with no
              JavaScript. Flows below the text now rather than sitting in
              its own column, since that column is the stats card's.
            */}
            <div data-member-only className="contents">
              <Link
                href="/browse"
                className="mt-1.5 inline-flex min-h-[44px] w-fit items-center rounded-full bg-brass px-6 text-[15px] font-semibold whitespace-nowrap text-slate-900 hover:bg-[#e8cd8a]"
              >
                {t("browseChavrusas")}
              </Link>
            </div>
            <form data-anon-only
              action={`/${locale}/signup`}
              className="mt-1.5 flex max-w-[460px] flex-col gap-2.5 sm:flex-row"
            >
              <label htmlFor="cta-email" className="sr-only">
                {t("ctaEmailLabel")}
              </label>
              <input
                id="cta-email"
                type="email"
                name="email"
                placeholder={t("ctaEmailPlaceholder")}
                className="min-h-[44px] flex-1 rounded-full border border-ivory/30 bg-ivory/10 px-4 text-[15px] text-ivory placeholder:text-ivory/60 focus:border-ivory focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[44px] rounded-full bg-brass px-6 text-[15px] font-semibold whitespace-nowrap text-slate-900 hover:bg-[#e8cd8a]"
              >
                {t("getStarted")}
              </button>
            </form>
          </div>

          <div data-anon-only className="contents">
            <LaunchStatsCard />
          </div>
        </div>

        {/* Below the sign-up rather than beside it: passing the site on is
            the thing you do once you have read the case for it, and on a
            narrow screen this column order is the reading order. */}
        <div className="mx-auto w-full max-w-[1240px] px-6 pb-10 sm:px-14">
          <ShareButton className="border-t border-ivory/20 pt-4" />
        </div>
      </section>
    </div>
  );
}
