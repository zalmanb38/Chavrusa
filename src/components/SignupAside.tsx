import { getTranslations } from "next-intl/server";
import { getLaunchProgress } from "@/lib/launch-progress";
import MenOnlyNotice from "@/components/MenOnlyNotice";

/**
 * The right-hand rail on the sign-up page, wide screens only.
 *
 * Sign-up is the one page where somebody is deciding whether to join, and
 * today it answers that with 1000px of empty paper beside a 420px form.
 * This fills it with the two things that bear on the decision: how far
 * along the community is, and who the site is currently for.
 *
 * Every string here is already on the site and already approved — the
 * soft-launch heading and counts from the homepage band, and the men-only
 * notice that was sitting under the sign-up title. Nothing new is said
 * here; it is said in the space that was going to waste.
 *
 * A Server Component so it can read the member count, passed into the
 * sign-up layout beside the form, which is a Client Component. When the
 * count is unavailable or the goal has been met, getLaunchProgress()
 * returns null and the rail falls back to the notice alone rather than
 * printing a number it cannot stand behind.
 */
export default async function SignupAside() {
  const t = await getTranslations("Launch");
  const progress = await getLaunchProgress();

  return (
    <aside className="hidden lg:flex lg:flex-col lg:gap-7 lg:border-s lg:border-border lg:ps-10">
      {progress && (
        <div className="flex flex-col gap-3">
          <h2 className="text-[17px] leading-[1.3] font-semibold text-balance">
            {t("heading")}
          </h2>

          <div className="flex items-baseline justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[13.5px] text-muted">
              <MemberIcon className="size-[13px] text-brass" />
              {t("joinedCount", { count: progress.count })}
            </span>
            {/* Not a translated string: the same number in every language. */}
            <span className="text-[22px] leading-none font-bold text-brass">
              {progress.percent}%
            </span>
          </div>

          <div
            className="h-[6px] w-full bg-foreground/10"
            role="progressbar"
            aria-valuenow={progress.count}
            aria-valuemin={0}
            aria-valuemax={progress.goal}
            aria-label={t("goalLine")}
          >
            {/* Floored at a sliver so the bar reads as a bar from the
                first member rather than as an empty track. */}
            <div
              className="h-full bg-brass"
              style={{ width: `${Math.max(progress.percent, 2)}%` }}
            />
          </div>

          <p className="text-[13px] text-muted">
            {t("toGo", { remaining: progress.remaining })}
          </p>
        </div>
      )}

      <MenOnlyNotice className="text-[13px] leading-snug text-muted" />
    </aside>
  );
}

/* The same mark as the homepage popup and stats card, so the member count
   reads as one thing wherever it appears. */
function MemberIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="8" r="3.4" />
      <path d="M5 20c0-3.3 3.1-5.6 7-5.6s7 2.3 7 5.6" />
    </svg>
  );
}
