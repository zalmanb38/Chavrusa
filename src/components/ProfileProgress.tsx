"use client";

import { useTranslations } from "next-intl";
import type { ProfileProgress, ProgressStep } from "@/lib/profile-progress";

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
 * The full checklist folds away in a native <details>, so the closed
 * state costs no height and the open one costs no JavaScript.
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

  const { steps, essentialsDone, essentialsTotal, complete, next, extrasLeft } =
    progress;
  const essentials = steps.filter((step) => step.essential);
  const extras = steps.filter((step) => !step.essential);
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

  const checklist = (
    <div className="mt-3 flex flex-col gap-3">
      <StepList heading={t("requiredHeading")} steps={essentials} t={t} />
      {extras.length > 0 && (
        <StepList heading={t("suggestedHeading")} steps={extras} t={t} />
      )}
    </div>
  );

  return (
    <section aria-label={t("label")}>
      <details className="group border-b border-border pb-4">
        <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
          <Dial
            percent={percent}
            complete={complete}
            label={`${headline}. ${sub}`}
          />
          <span className="flex min-w-0 flex-1 flex-col text-sm">
            <span className="font-medium">{headline}</span>
            <span className="text-[13px] text-muted">{sub}</span>
          </span>
          <Chevron />
          <span className="sr-only">{t("toggle")}</span>
        </summary>
        {checklist}
      </details>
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
        className={`absolute inset-0 flex items-center justify-center text-[10.5px] font-semibold ${
          complete ? "text-sage-deep" : ""
        }`}
      >
        {complete ? <Check size={15} /> : `${percent}%`}
      </span>
    </span>
  );
}

function Chevron() {
  return (
    <span className="flex shrink-0 text-muted" aria-hidden="true">
      <svg
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        className="transition-transform group-open:rotate-180"
      >
        <path
          d="M2.5 4.5 6 8l3.5-3.5"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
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

function StepList({
  heading,
  steps,
  t,
}: {
  heading: string;
  steps: ProgressStep[];
  t: (key: string) => string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="text-[10.5px] tracking-[0.14em] text-muted uppercase">
        {heading}
      </h2>
      <ul className="flex flex-col gap-1 text-sm">
        {steps.map((step) => (
          <li key={step.id} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`flex shrink-0 ${
                step.done ? "text-sage" : "text-neutral-400"
              }`}
            >
              {step.done ? (
                <Check />
              ) : (
                <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                  <circle
                    cx="6.5"
                    cy="6.5"
                    r="4.5"
                    stroke="currentColor"
                    strokeWidth="1.3"
                  />
                </svg>
              )}
            </span>
            <span className="sr-only">
              {step.done ? t("doneSr") : t("todoSr")}
            </span>
            {step.done ? (
              <span className="text-muted">{t(`step_${step.id}`)}</span>
            ) : (
              /* Only what is still open is a link: a finished step has
                 nowhere useful to send anybody. */
              <a
                href={`#${step.anchor}`}
                className="underline decoration-border underline-offset-4 hover:decoration-current"
              >
                {t(`step_${step.id}`)}
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
