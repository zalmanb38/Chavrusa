"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { topicTitle } from "@/lib/topic-names";
import type { ConnectInfo } from "@/lib/connect";
import type { SuggestionGroup } from "@/lib/suggestions";
import SuggestedCard from "@/components/SuggestedCard";

/**
 * The suggested view of Browse: one section per subject the viewer
 * learns, strongest fit first inside each.
 *
 * Subjects are the organising idea rather than a filter, because that is
 * the question a person actually arrives with — not "who is a good fit?"
 * but "who can I learn Gemara with?". Each heading is a gold rule with
 * the subject in both its names, the count beside it, and a link out to
 * everyone else learning it, so a section is a doorway into Browse rather
 * than a dead end.
 */
export default function SuggestedSections({
  groups,
  heldBack,
  currentUserId,
  viewerTopics,
  connectStatuses,
  photoUrls,
  showFit = false,
}: {
  showFit?: boolean;
  groups: SuggestionGroup[];
  heldBack: number;
  currentUserId: string;
  viewerTopics: readonly string[];
  connectStatuses: Record<string, ConnectInfo>;
  /** Signed photo URLs by owner id, for the people who made theirs public. */
  photoUrls: Record<string, string>;
}) {
  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => (
        <SuggestedSection
          key={group.topic}
          group={group}
          currentUserId={currentUserId}
          viewerTopics={viewerTopics}
          connectStatuses={connectStatuses}
          photoUrls={photoUrls}
          showFit={showFit}
        />
      ))}

      {heldBack > 0 && <HeldBackNote count={heldBack} />}
    </div>
  );
}

function HeldBackNote({ count }: { count: number }) {
  const t = useTranslations("Suggested");
  return <p className="text-[13px] text-muted">{t("heldBack", { count })}</p>;
}

/**
 * One subject.
 *
 * The people are a row that scrolls sideways rather than a grid that
 * stops at three, so a popular subject can carry a dozen without the
 * page growing a dozen screens long. Arrows move it one screenful at a
 * time; a phone swipes. Nothing is hidden that the old cap of four
 * wasn't hiding already.
 */
function SuggestedSection({
  group,
  currentUserId,
  viewerTopics,
  connectStatuses,
  photoUrls,
  showFit,
}: {
  showFit: boolean;
  group: SuggestionGroup;
  currentUserId: string;
  viewerTopics: readonly string[];
  connectStatuses: Record<string, ConnectInfo>;
  photoUrls: Record<string, string>;
}) {
  const t = useTranslations("Suggested");
  const locale = useLocale();
  const trackRef = useRef<HTMLUListElement>(null);
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollOn, setCanScrollOn] = useState(false);

  // Both names here, unlike the rows below: a heading is read once
  // on the way past, where the pair is an ornament rather than
  // repetition, and Zalman prefers it (25 Nov 2026).
  const subject = topicTitle(group.topic, locale);

  /*
    In a right-to-left page the track starts at its right edge and
    scrollLeft runs negative, so distance from the start is the absolute
    value and the arrows swap sides on their own through the logical
    properties. One measurement covers both directions.
  */
  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const from = Math.abs(el.scrollLeft);
    setCanScrollBack(from > 1);
    setCanScrollOn(from + el.clientWidth < el.scrollWidth - 1);
  }, []);

  useEffect(() => {
    measure();
    const el = trackRef.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const page = (direction: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    el.scrollBy({
      left: direction * el.clientWidth * (rtl ? -1 : 1),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  };

  const arrows = canScrollBack || canScrollOn;

  return (
    <section className="flex flex-col">
      {/* Subject heading on a gold rule — the design's one ornament,
          used here because a section break has to be readable at a
          glance while scrolling past four of them. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-xl border-t-2 border-brass bg-surface px-4 py-2.5">
        <h2 className="text-[19px] leading-tight font-semibold">{subject}</h2>
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 sm:w-auto sm:flex-nowrap sm:items-baseline">
          <span className="text-[13px] text-muted">
            {t("sectionCount", { count: group.total })}
          </span>
          <Link
            href={{ pathname: "/browse", query: { topic: group.topic } }}
            className="text-[13px] text-slate-600 underline hover:text-brass"
          >
            {t("seeAll", { subject })}
          </Link>
          {/* The arrows sit in the heading rather than floating over the
              cards: over a card they would cover somebody's photo at the
              one size — the phone — where the carousel matters most. */}
          {arrows && (
            <div className="ms-auto flex items-center gap-1.5 self-center sm:ms-0">
              <CarouselArrow
                label={t("carouselPrev")}
                disabled={!canScrollBack}
                onClick={() => page(-1)}
                back
              />
              <CarouselArrow
                label={t("carouselNext")}
                disabled={!canScrollOn}
                onClick={() => page(1)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Three across on a wide screen, two on a tablet, one on a phone,
          and the rest a swipe away. A single column put the same four
          people down 700px of paper with the rest of the row empty. */}
      <ul
        ref={trackRef}
        onScroll={measure}
        className="-mx-1 flex snap-x snap-mandatory gap-x-4 overflow-x-auto px-1 py-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {group.suggestions.map((suggestion, index) => (
          <SuggestedCard
            key={suggestion.profile.id}
            className="w-full shrink-0 snap-start md:w-[calc((100%-1rem)/2)] xl:w-[calc((100%-2rem)/3)]"
            suggestion={suggestion}
            topic={group.topic}
            currentUserId={currentUserId}
            viewerTopics={viewerTopics}
            connectStatus={
              connectStatuses[suggestion.profile.id]?.status ?? "none"
            }
            requestId={connectStatuses[suggestion.profile.id]?.requestId ?? null}
            retryAfter={
              connectStatuses[suggestion.profile.id]?.retryAfter ?? null
            }
            photoUrl={photoUrls[suggestion.profile.id] ?? null}
            showFit={showFit}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * A chevron in a square, drawn rather than typed: an arrow glyph is a
 * different size in every font the four locales fall back to, and this
 * one flips with the page because the whole icon mirrors in RTL.
 */
function CarouselArrow({
  label,
  disabled,
  onClick,
  back = false,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  back?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex size-11 items-center justify-center border border-border text-slate-600 transition-colors hover:border-brass hover:text-brass disabled:cursor-default disabled:opacity-30 disabled:hover:border-border disabled:hover:text-slate-600"
    >
      <svg
        viewBox="0 0 16 16"
        aria-hidden
        className={`size-3.5 ${back ? "" : "rotate-180"} rtl:-scale-x-100`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10 3 5 8l5 5" />
      </svg>
    </button>
  );
}
