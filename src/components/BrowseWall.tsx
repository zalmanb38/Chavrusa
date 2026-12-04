import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ImageSlot from "@/components/ImageSlot";
import PhotoPlaceholder from "@/components/PhotoPlaceholder";
import { formatLocationShort } from "@/lib/locations";
import { topicNameEn, topicNameHe } from "@/lib/topic-names";
import {
  frequencyMessageKey,
  preferenceListKey,
  timeOfDayMessageKey,
  isTopicKey,
  type Frequency,
  type Preference,
  type TimeOfDay,
  type TopicKey,
} from "@/lib/profile-options";

/** One nameless row from `browse_preview_cards()`. */
export type PreviewCard = {
  topics: string[] | null;
  level: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  preference: string | null;
  frequency: string | null;
  time_of_day: string | null;
  /** Text in the database, not a number: blank is `''`, not null. */
  session_length: string | null;
  languages: string[] | null;
  study_languages: string[] | null;
};

// "Label — the only chrome voice": 11px here, matching ProfileDetails'
// own field labels rather than the page's section labels.
const labelClass = "text-[11px] tracking-[0.14em] text-muted uppercase";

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
  cards,
}: {
  learnerCount: number;
  /** Real subjects with at least one learner, most learners first. */
  subjects: { topic: TopicKey; learners: number }[];
  /**
   * Real members, nameless, in random order — see migration 0044 for
   * what the database will and won't hand out here.
   */
  cards: PreviewCard[];
}) {
  const t = await getTranslations("BrowseWall");
  const tProfile = await getTranslations("Profile");
  const tLocation = await getTranslations("Location");
  const tSuggested = await getTranslations("Suggested");
  const tLanguages = await getTranslations("Languages");

  // Both routes carry the destination, so signing in lands back on Browse
  // rather than on a profile page.
  const signupHref = { pathname: "/signup", query: { next: "/browse" } };
  const loginHref = { pathname: "/login", query: { next: "/browse" } };

  return (
    <div className="flex flex-col">
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      {/* On a phone the subject cards are the reason to read this page, and
          they used to sit below a 340px photograph. The section is a flex
          column there so the three blocks can be ordered — text, cards,
          photograph — and the identical two-column grid from lg up, where
          the photograph sits beside the text and the cards run full width
          underneath. */}
      <section className="mx-auto flex w-full max-w-[1240px] flex-col gap-10 px-6 pt-14 pb-12 sm:px-14 lg:grid lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
        <div className="flex flex-col items-start gap-4 lg:order-1">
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
          className="order-last lg:order-2"
          direction={t("heroImageDirection")}
          src="/photos/p4-two-seforim.jpg"
          alt=""
          height={340}
          priority
          /* This is the file #83 named: the same generated lettering as
             the homepage hero, and here it runs 620px wide. */
          blur
        />
      {/* ── Gated preview of what is behind the wall ─────────────── */}
      {/* Hidden rather than shown empty: a preview of nothing argues
          against the count above it. */}
      {(cards.length > 0 || subjects.length > 0) && (
        <div className="lg:order-3 lg:col-span-2">
          <div className="border-t border-border pt-6">
            <h2 className="text-[24px] font-semibold">{t("previewTitle")}</h2>
            <p className="mt-2 max-w-[40em] text-[15px] text-muted">
              {t("previewBody")}
            </p>
          </div>

          {/*
            Real people, with nothing on the card that names them.

            This section used to be a grid of subjects and their counts,
            which is the grid the homepage already carries — a visitor
            reaching Browse learned nothing new from it. These are rows
            from the same table a signed-in visitor browses, in random
            order, carrying what somebody learns, roughly where they are
            and when they are free.

            Everything that would identify a row is left in the database
            rather than hidden in the markup: no id, no name, no
            username, no photograph, no city or neighbourhood, and no
            free text, because people write their shul and their seder
            into those. Migration 0044 is where that list lives, and it
            is the function that enforces it — this component could not
            show a name if it wanted to.

            No blurred bars and no grey shapes. The card is short because
            there are only so many things that can honestly be said
            without a sign-in, not because something has been painted
            over, and the last version of that read as a page still
            loading.
          */}
          {cards.length === 0 ? (
            /*
              The subject grid this replaced, kept as the fallback.

              `browse_preview_cards` arrives in migration 0044, and on
              this project the code deploys before Zalman runs the
              migration by hand. Between those two moments the RPC does
              not exist, the call errors and `cards` is empty — and
              without this the whole preview would vanish from the live
              page for that window. It is also what the section shows if
              every member switches themselves off Browse.
            */
            <div className="mt-6 grid gap-[18px] sm:grid-cols-2 lg:grid-cols-4">
              {subjects.map(({ topic, learners }) => (
                <div
                  key={topic}
                  className="flex flex-col gap-1 bg-surface px-5 py-[18px]"
                >
                  <span className={labelClass}>{t("previewFocus")}</span>
                  <span
                    lang="he"
                    className="text-start text-[21px] leading-tight text-brass-deep"
                  >
                    {topicNameHe(topic)}
                  </span>
                  <span className="text-[17px] leading-tight">
                    {topicNameEn(topic)}
                  </span>
                  <span className="mt-1.5 text-[12.5px] text-muted">
                    {t("previewLearners", { count: learners })}
                  </span>
                </div>
              ))}
            </div>
          ) : (
          <ul className="mt-6 grid gap-x-7 gap-y-0 sm:grid-cols-2">
            {cards.map((card, i) => {
              const topics = (card.topics ?? []).filter(isTopicKey);

              // The place a signed-in Browse row shows, minus the
              // neighbourhood: "Brooklyn, New York", not "Crown
              // Heights, Brooklyn, New York". Zalman asked for the city
              // (3 Dec) because a bare country told a visitor nothing;
              // the neighbourhood is the one piece that, next to a
              // subject, names somebody to anybody local, and the
              // function does not hand it out at all.
              const place =
                formatLocationShort({
                  city: card.city,
                  region: card.region,
                  country: card.country,
                }) ||
                (card.country && card.country !== "OTHER"
                  ? tLocation(`country_${card.country}`)
                  : "");

              // Always the same four, in the same order, on every
              // card — Zalman's rule (3 Dec): a reader learns the shape
              // once and then reads down it. A box with nothing in it
              // shows a dash and goes quiet rather than disappearing,
              // which would shuffle the ones around it.
              const boxes: { label: string; value: string }[] = [
                {
                  label: tSuggested("dimSubject"),
                  value: topics.map((topic) => topicNameHe(topic)).join(" · "),
                },
                {
                  label: tSuggested("dimWhen"),
                  value: [
                    card.time_of_day &&
                      tProfile(
                        timeOfDayMessageKey[card.time_of_day as TimeOfDay],
                      ),
                    card.frequency &&
                      tProfile(frequencyMessageKey[card.frequency as Frequency]),
                    // The column is text and blank is an empty string,
                    // so this is parsed rather than cast: anything that
                    // isn't a positive number of minutes says nothing
                    // and is left off the line.
                    Number(card.session_length) > 0 &&
                      tProfile("sessionLengthValue", {
                        minutes: Number(card.session_length),
                      }),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                },
                {
                  label: tSuggested("dimLanguage"),
                  value: [
                    card.languages?.length
                      ? tProfile("speaksValue", {
                          languages: card.languages
                            .map((code) => tLanguages(code))
                            .join(", "),
                        })
                      : "",
                    card.study_languages?.length
                      ? tProfile("studiesInValue", {
                          languages: card.study_languages
                            .map((code) => tLanguages(code))
                            .join(", "),
                        })
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · "),
                },
                {
                  label: tSuggested("dimPlace"),
                  // The country rides here rather than on a line of its
                  // own, because the line it used to sit on is a smudge.
                  value: [
                    place,
                    card.preference &&
                      tProfile(preferenceListKey[card.preference as Preference]),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                },
              ];

              return (
                // BrowseCard's own row, drawn from data that never
                // carried a name. Same hairline, same photo slot, same
                // tags — a visitor should recognise
                // this row when they sign in and meet it again.
                // The hover tint a Suggested card carries, so the row
                // reads as one block under the pointer rather than as
                // loose boxes. Pulled out by its own padding so the
                // tinted area is the card, not the text inside it.
                <li
                  key={i}
                  className="-mx-3 flex flex-col border-t border-border px-3 py-4 transition-colors hover:bg-surface"
                >
                  <div className="flex items-start gap-3.5">
                    {/*
                      The photo slot, blurred, with the brass lock the
                      page already uses.

                      Nothing real is behind the blur: the function hands
                      out no photograph at all, so this is the ordinary
                      book placeholder with a filter on it. A CSS blur
                      over a real image would be no privacy — the file
                      would still be in the page.
                    */}
                    <div className="relative size-14 shrink-0">
                      <PhotoPlaceholder className="size-14 blur-[2.5px]" />
                      <span className="absolute inset-0 flex items-center justify-center">
                        <LockIcon className="h-4 w-4 text-brass" />
                      </span>
                    </div>

                    <div className="flex min-w-0 flex-col gap-2">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        {/*
                          Where the name goes.

                          Blurred, because that is what Zalman asked for
                          (3 Dec) — the row should look like the row you
                          meet after signing in, with the private part
                          smudged rather than missing. But the smudge is
                          drawn, not applied: no name is sent to the
                          browser, so there is nothing to read in the
                          page source. Two marks rather than one, so it
                          reads as a name rather than as a bar loading.
                        */}
                        <span
                          aria-hidden
                          className="flex h-[17px] items-center gap-1.5 blur-[3.5px]"
                        >
                          <span className="block h-[11px] w-[58px] bg-foreground/35" />
                          <span className="block h-[11px] w-[34px] bg-foreground/35" />
                        </span>
                        {/*
                          Where the city, region and country sit on a
                          signed-in row. Blurred for the same reason as
                          the name: in a community this size a
                          neighbourhood and a subject together are a
                          name. The country itself is readable, in the
                          Place box below, so the row still says where
                          somebody is without saying which street.
                        */}
                        <span
                          aria-hidden
                          className="flex h-[13px] items-center gap-1.5 blur-[3px]"
                        >
                          <span className="block h-[8px] w-[42px] bg-foreground/22" />
                          <span className="block h-[8px] w-[52px] bg-foreground/22" />
                          <span className="block h-[8px] w-[30px] bg-foreground/22" />
                        </span>
                      </div>

                      {/* The labelled boxes from the row Zalman
                          pointed at: Subject, When, Language, Place.
                          A grid rather than a wrapping line, so every
                          box on every card is the same width and the
                          four read as a block — the wrapping version
                          gave each card a different ragged shape. */}
                      <dl className="grid grid-cols-2 gap-x-2.5 gap-y-2">
                        {boxes.map(({ label, value }) => (
                          <div
                            key={label}
                            className={`flex min-w-0 flex-col gap-0.5 border-t-2 px-2.5 py-1.5 ${
                              value
                                ? "border-brass bg-neutral-100"
                                : "border-neutral-300 bg-transparent"
                            }`}
                          >
                            <dt className={labelClass}>{label}</dt>
                            <dd
                              className={`text-[14px] leading-snug ${
                                value ? "" : "text-neutral-400"
                              }`}
                            >
                              {value || "—"}
                            </dd>
                          </div>
                        ))}
                      </dl>

                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          )}
        </div>
      )}
      </section>

      {/* ── How it works ─────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-[1240px] px-6 pb-12 sm:px-14">
        <div className="border-t border-border pt-6">
          <h2 className="text-[24px] font-semibold">{t("howTitle")}</h2>
        </div>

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
