import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { learningCenterEnabled } from "@/lib/learning-center/flag";
import { learningStorageState } from "@/lib/learning-center/server";

// A plain link to the member's data page (download and delete). It reuses the existing "Your learning data" heading
// text, so no new wording is introduced.
//
// Availability of a member's data rights does NOT depend on the feature flag:
//   * signed-in member                 -> shown whenever the learning tables exist (so a rollback never hides it),
//                                         hidden when they do not exist, flag on or off: the page would be "not found"
//   * flag on, visitor not signed in   -> shown (it leads to sign-in)
//   * flag off, visitor not signed in  -> hidden: there is nothing to look up without a session, and the member finds
//                                         the link on My Profile after signing in
// A read that fails for any other reason is treated as "unknown" and the link is shown, because hiding a data right on
// a transient error is the worse mistake. A caller that sets `onlyWhenPresent` (the 18+ screen, which has its own
// Contact link as the alternative) shows the link only once the tables are known to exist.
const LINK = "inline-flex min-h-11 items-center text-[15px] font-medium text-[var(--heading)] underline underline-offset-2 hover:text-[#16396f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";

export default async function YourDataLink({ className = "", linkClassName = LINK, onlyWhenPresent = false }: { className?: string; linkClassName?: string; onlyWhenPresent?: boolean }) {
  // Cheap guard first: no session cookie means no member, so no database call for anonymous visitors.
  const jar = await cookies();
  const signedIn = jar.getAll().some((c) => c.name.startsWith("sb-"));
  if (!signedIn && !learningCenterEnabled()) return null;
  if (signedIn) {
    const state = await learningStorageState();
    if (state === "absent") return null;
    if (onlyWhenPresent && state !== "present") return null;
  }
  const t = await getTranslations("Learning");
  return (
    <p className={className}>
      <Link href="/learning/your-data" className={linkClassName}>
        {t("yourDataH")}
      </Link>
    </p>
  );
}
