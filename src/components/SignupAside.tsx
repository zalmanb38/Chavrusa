import MenOnlyNotice from "@/components/MenOnlyNotice";

/**
 * The right-hand rail on the sign-up page, wide screens only.
 *
 * Sign-up is the one page where somebody is deciding whether to join, and
 * without this rail it answers that with 1000px of empty paper beside a
 * 420px form. What belongs here is the thing that bears on the decision:
 * who the site is currently for.
 *
 * It used to carry the soft-launch meter as well. Two independent
 * first-visitor reviews in December 2026 reached the same conclusion
 * about it: a shortfall shown at the moment of commitment argues against
 * committing, and it was already said on the home page. The notice is
 * what is left, and it is the part a visitor actually needs before
 * filling in the form.
 */
export default function SignupAside() {
  return (
    <aside className="hidden lg:flex lg:flex-col lg:gap-7 lg:border-s lg:border-border lg:ps-10">
      <MenOnlyNotice className="text-[13px] leading-snug text-muted" />
    </aside>
  );
}
