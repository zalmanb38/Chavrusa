import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getLaunchProgress } from "@/lib/launch-progress";

/**
 * The invitation in the closing CTA band.
 *
 * It used to be the soft-launch meter: the member count, the percentage
 * of the first hundred, and how many were still to go. Two first-visitor
 * reviews in December 2026, written without sight of each other, came to
 * the same conclusion about it — a visitor deciding whether to join read
 * a bar sitting at six percent and concluded there was nobody here yet.
 * The honesty was never the problem; the framing was. "Be one of the
 * first" and "94 to go" are the same fact, and only one of them recruits.
 *
 * So the numbers go and the invitation stays. It still reads the launch
 * progress, for the one thing that number is still good for: once the
 * goal is met, there is nothing to be among the first of, and the card
 * stops rendering rather than inviting people to a milestone already
 * passed.
 */
export default async function LaunchStatsCard({ signedIn = false }: { signedIn?: boolean }) {
  // An invitation to join means nothing to someone who already has.
  if (signedIn) return null;
  const progress = await getLaunchProgress();
  if (!progress) return null;

  const t = await getTranslations("Launch");

  return (
    <div className="flex h-full flex-col justify-center gap-5 border border-ivory/20 bg-ivory/[0.06] p-7">
      <p className="text-[19px] leading-[1.3] font-semibold text-balance text-ivory">
        {t("invite")}
      </p>

      {/* Outlined rather than brass-filled: the band's email form already
          has a solid brass button, and a second one here would compete
          with it for attention instead of reading as a lighter-weight
          second path to the same place. */}
      <Link
        href="/signup"
        className="flex min-h-[44px] items-center justify-center border border-ivory/50 text-[14px] font-semibold text-ivory hover:bg-ivory/10"
      >
        {t("joinButton")}
      </Link>
    </div>
  );
}
