"use client";

import { useTranslations } from "next-intl";
import type { ProfileProgress } from "@/lib/profile-progress";

/**
 * The profile meter: how far this profile is from being listed.
 *
 * A 38px ring with the percentage inside it and two short lines beside
 * it — a headline and the one step to do next. It is the first thing on
 * the page because it is the only element that answers "is this working
 * yet?", and it earns that place by staying the size of a line of text:
 * a tinted panel here would read as a second notice stacked on the
 * phone card below.
 *
 * What is still open is shown beside each section in the section list
 * (ProfileSectionNav), so the ring no longer carries a checklist.
 *
 * The ring counts essentials only, and at 100% it turns sage and says
 * the profile is listed rather than inventing more to ask for — a meter
 * is only worth reading if "complete" means something true. Suggestions
 * sit under their own heading and never move it: somebody who will not
 * hand a new site their phone number should not be looking at a ring
 * stuck at four fifths for ever.
 */
export default function ProfileProgressStrip({
  progress,
}: {
  progress: ProfileProgress;
}) {
  const t = useTranslations("ProfileProgress");

  const { essentialsDone, essentialsTotal, complete, next, extrasLeft } =
    progress;
  const percent = Math.round((essentialsDone / essentialsTotal) * 100);

  const headline = complete
    ? t("completeShort")
    : t("counting", { done: essentialsDone, total: essentialsTotal });
  const sub = complete
    ? extrasLeft > 0
      ? `${t("listed")} ${t("suggestedLeft", { count: extrasLeft })}`
      : t("listed")
    : next
      ? t("next", { step: t(`step_${next.id}`) })
      : "";

  return (
    <section aria-label={t("label")}>
      <div className="flex items-center gap-3 border-b border-border pb-2 max-lg:border-b-0 max-lg:pb-1">
        <Dial
          percent={percent}
          complete={complete}
          label={`${headline}. ${sub}`}
        />
        <span className="flex min-w-0 flex-1 flex-col text-[13px] leading-tight">
          <span className="font-medium">{headline}</span>
          <span className="text-[12px] text-muted">{sub}</span>
        </span>
      </div>
    </section>
  );
}

/** The ring, drawn as two circles: track, then the arc as a dash offset. */
function Dial({
  percent,
  complete,
  label,
}: {
  percent: number;
  complete: boolean;
  label: string;
}) {
  const radius = 16;
  const circumference = 2 * Math.PI * radius;

  return (
    <span
      className="relative h-[38px] w-[38px] shrink-0"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={label}
      aria-label={label}
    >
      {/* Rotated so the arc starts at twelve o'clock; mirrored in RTL so
          it fills the way the page reads. */}
      <svg
        width="38"
        height="38"
        viewBox="0 0 38 38"
        className="-rotate-90 rtl:-scale-y-100"
        aria-hidden="true"
      >
        <circle
          cx="19"
          cy="19"
          r={radius}
          fill="none"
          strokeWidth="3.2"
          className="stroke-neutral-300"
        />
        <circle
          cx="19"
          cy="19"
          r={radius}
          fill="none"
          strokeWidth="3.2"
          strokeLinecap="round"
          className={complete ? "stroke-sage" : "stroke-brass"}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - percent / 100)}
        />
      </svg>
      <span
        aria-hidden="true"
        className={`absolute inset-0 flex items-center justify-center text-[13px] font-semibold ${
          complete ? "text-sage-deep" : ""
        }`}
      >
        {complete ? <Check size={15} /> : `${percent}%`}
      </span>
    </span>
  );
}

function Check({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 13 13" fill="none">
      <path
        d="M2.5 7l3 3 5-7"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
