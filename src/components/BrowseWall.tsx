import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ImageSlot from "@/components/ImageSlot";
import { topicNameEn, topicNameHe } from "@/lib/topic-names";
import type { TopicKey } from "@/lib/profile-options";

/**
 * What a signed-out visitor gets at /browse.
 *
 * Built to Zalman's brief and the mock-up of 26 Oct: hero with a photo,
 * a gated preview of what is behind the wall, how it works, and a closing
 * panel. The vocabulary stays the site's own — hairline rules,
 * square corners, brass accents — so this reads as the same paper as the
 * homepage rather than a visitor from another design.
 *
 * The count is the only number on the page, and it is real. The preview
 * below it is Browse's own row — the same grid, hairlines and right rail
 * — with everything that would name or describe a person left as a grey
 * shape. The original wall handoff was explicit that invented listings
 * must never appear here: somebody who signs up on the strength of four
 * plausible learners and finds none of them is owed an apology no copy
 * can make. The shape is the sneak peek; the values arrive with the
 * sign-in.
 */

// Hairline weight, brass, inherits the text colour where it should.
function LockIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
      className={className}
    >
      <rect x="4.5" y="10.5" width="15" height="10" />
      <path d="M8 10.5V7a4 4 0 1 1 8 0v3.5" />
    </svg>
  );
}

export default async function BrowseWall({
  learnerCount,
  subjects,
}: {
  learnerCount: number;
  /** Real subjects with at least one learner, most learners first. */
  subjects: { topic: TopicKey; learners: number }[];
}) {
  const t = await getTranslations("BrowseWall");

  // Both routes carry the destination, so signing in lands back on Browse
  // rather than on a profile page.
  const signupHref = { pathname: "/signup", query: { next: "/browse" } };
  const loginHref = { pathname: "/login", query: { next: "/browse" } };

  return (
    <div className="flex flex-col">
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="mx-auto grid w-full max-w-[1240px] items-center gap-10 px-6 pt-8 pb-10 sm:px-14 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="flex flex-col items-start gap-4">
          {/* A Hebrew run inside an otherwise-English page, so lang and dir
              sit on the line itself rather than on the section. */}
          <p lang="he" dir="rtl" className="text-[22px] text-brass-deep">
            מי לומד כאן
          </p>

          <h1 className="text-[30px] leading-[1.08] font-semibold sm:text-[34px]">
            {t("heading")}
          </h1>

          <p className="max-w-[24em] text-[20px] font-semibold text-balance sm:text-[22px]">
            {t("count", { count: learnerCount })}
          </p>

          <p className="max-w-[34em] text-[16px] leading-relaxed">{t("body")}</p>

          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href={signupHref}
              className="bg-primary px-[26px] py-[14px] text-base font-semibold text-primary-foreground hover:bg-slate-600"
            >
              {t("createAccount")}
            </Link>
            <Link
              href={loginHref}
              className="border border-border px-[26px] py-[14px] text-base hover:bg-surface"
            >
              {t("signIn")}
            </Link>
          </div>

          <p className="flex items-start gap-2 pt-1 text-[13.5px] text-muted">
            <LockIcon className="mt-px h-[15px] w-[15px] shrink-0 text-brass" />
            <span>{t("reassurance")}</span>
          </p>
        </div>

        <ImageSlot
          direction={t("heroImageDirection")}
          src="/photos/p4-two-seforim.jpg"
          alt=""
          height={340}
          priority
        />
      </section>

      {/* ── Gated preview of what is behind the wall ─────────────── */}
      {/* Hidden rather than shown empty: a preview of nothing argues
          against the count above it. */}
      {subjects.length > 0 && (
        <section className="mx-auto w-full max-w-[1240px] px-6 pb-10 sm:px-14">
          <div className="border-t border-border pt-6">
            <h2 className="text-[24px] font-semibold">{t("previewTitle")}</h2>
          </div>

          {/*
            A list of what is being learned here, not four card-shaped
            blanks.

            Everything this section may honestly show is two facts per
            subject: its name and how many people here learn it. The
            cards this replaces dressed those two facts as four
            people — a grey portrait that stands for nobody, then
            sixteen blurred bars standing in for availability, place and
            frequency, each under its own copy of "Sign in to view full
            profile". That was the tallest block on the page and the one
            carrying the least: 520px on a desktop and 680px on a phone
            to say four names and four numbers, with the picture of
            absence louder than any of them.

            The rule about not inventing listings is kept exactly — no
            value here that isn't real. What goes is the decoration of
            what's missing, which was never the point: the lock says
            itself once, under the list, instead of four times inside it.
            The rows are the site's own hairline vocabulary, so the list
            reads as the same paper as a signed-in Browse row.
          */}
          <ul className="mt-6 grid border-border sm:grid-cols-2 sm:gap-x-12">
            {subjects.map(({ topic, learners }) => (
              /* The count follows the name rather than being pushed to
                 the far end of the row. Justified against the column
                 edge it sat 400px from the subject it counts, which is
                 the same stranding the signed-in Browse rows were
                 redesigned to stop — and the longest name then wrapped
                 its number onto a line of its own. */
              <li
                key={topic}
                className="flex flex-wrap items-baseline gap-x-3.5 gap-y-0.5 border-t border-border py-3.5"
              >
                <span className="flex flex-wrap items-baseline gap-x-2.5">
                  {/* A pure-Hebrew run with no dir of its own, so bidi
                      sets it right-to-left inside a line that keeps the
                      page's own direction — which is what lets the pair
                      start at the row's start edge in both locales. */}
                  <span
                    lang="he"
                    className="text-[21px] leading-tight text-brass-deep"
                  >
                    {topicNameHe(topic)}
                  </span>
                  <span className="text-[17px] leading-tight">
                    {topicNameEn(topic)}
                  </span>
                </span>

                <span className="text-[13px] text-muted">
                  {t("previewLearners", { count: learners })}
                </span>
              </li>
            ))}
          </ul>

          {/* The one sign-in line of the section, under the list it is
              true of, rather than above it and again inside each of four
              cards. "previewLocked" said the same thing in the singular
              for a single card and has nothing left to label. */}
          <p className="mt-5 flex items-start gap-2 text-[13.5px] text-muted">
            <LockIcon className="mt-px h-[15px] w-[15px] shrink-0 text-brass" />
            <span>{t("previewBody")}</span>
          </p>
        </section>
      )}

      {/*
        ── A photographic beat, edge to edge ──────────────────────────

        The page's middle was a hero photograph and then nothing but
        words and rules all the way to the footer, which is the reading
        this page came back with: plain. A band here is the cheapest
        visual event the layout has — it is a 3.4:1 panorama, so 180px
        of height shows most of the shot rather than a slice of it, and
        full bleed is what makes it read as a picture rather than a
        thumbnail dropped into a column.

        The beis medrash rather than another still life: it is the only
        photograph in the set that shows the thing this page is asking
        somebody to join. It is also on About, which is a different
        visit — and on a page whose whole subject is learning in pairs
        it earns the repeat.

        Hidden from assistive tech and carrying no caption, because it
        argues rather than informs; everything it says, the three steps
        under it say in words.
      */}
      <div className="mb-12">
        <ImageSlot
          direction="Beis medrash — shtenders and seforim, no faces"
          src="/photos/p6-beis-medrash.jpg"
          alt=""
          height={180}
        />
      </div>

      {/* ── How it works ─────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-[1240px] px-6 pb-12 sm:px-14">
        <h2 className="text-[24px] font-semibold">{t("howTitle")}</h2>

        {/* Hairline dividers between the steps rather than cards: the rule
            is the site's only separator. They are start-edge borders, so
            they land on the right of each column on the Hebrew site, and
            the first column's is suppressed. */}
        <div className="mt-8 grid gap-y-8 sm:grid-cols-3">
          {[1, 2, 3].map((step) => (
            <div
              key={step}
              className="flex items-start gap-4 border-border ps-0 sm:border-s sm:ps-6 sm:first:border-s-0 sm:first:ps-0"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brass-tint text-[17px] font-semibold text-slate-900">
                {step}
              </span>
              <div className="flex flex-col">
                <h3 className="mb-1 text-[19px] font-semibold text-balance">
                  {t(`step${step}Title`)}
                </h3>
                <p className="text-[15px] leading-[1.7] text-muted text-pretty">
                  {t(`step${step}Body`)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Closing band ─────────────────────────────────────────────── */}
      {/*
        The site's own closing band, which is the homepage's: deep slate,
        ivory text, brass button. It used to be a pale-blue panel
        (`bg-slate-100`), the one fill of that colour anywhere on the
        site and a stranger on a warm paper ground — and it was the
        loudest block on the page while carrying a near-repeat of the
        hero three sections above it.

        Full-bleed like the homepage's. The worry in the note this
        replaces was that a second colour event would fight the
        photograph; it doesn't, because they are a thousand pixels and
        three sections apart, which is exactly the homepage's own
        arrangement.
      */}
      <section className="bg-primary text-ivory">
        <div className="mx-auto flex w-full max-w-[1240px] flex-col items-start justify-between gap-6 px-6 py-12 sm:px-14 lg:flex-row lg:items-center">
          <div className="flex max-w-[34em] flex-col gap-2">
            <h2 className="text-[24px] font-semibold sm:text-[28px]">
              {t("finalTitle")}
            </h2>
            <p className="text-[15.5px] leading-relaxed text-ivory/90">
              {t("finalBody")}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-3">
            <Link
              href={signupHref}
              className="bg-brass px-[26px] py-[13px] text-base font-semibold text-slate-900 hover:bg-brass-tint"
            >
              {t("createAccount")}
            </Link>
            <Link
              href={loginHref}
              className="border border-ivory/35 px-[26px] py-[13px] text-base hover:bg-ivory/10"
            >
              {t("signIn")}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
