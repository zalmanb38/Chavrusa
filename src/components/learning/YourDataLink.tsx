import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { learningCenterEnabled } from "@/lib/learning-center/flag";
import { learningStorageState } from "@/lib/learning-center/server";

// A plain link to the member's data page (download and delete). It reuses the existing "Your learning data" heading
// text, so no new wording is introduced.
//
// Availability of a member's data rights does NOT depend on the feature flag:
//   * flag on                          -> shown (the storage exists whenever the feature is live)
//   * flag off, signed-in member       -> shown whenever the learning tables exist (so a rollback never hides it),
//                                         hidden only when the tables do not exist at all (before the migration)
//   * flag off, visitor not signed in  -> hidden: there is nothing to look up without a session, and the member finds
//                                         the link on My Profile after signing in
// A read that fails for any other reason is treated as "unknown" and the link is shown, because hiding a data right on
// a transient error is the worse mistake.
export default async function YourDataLink({ className = "" }: { className?: string }) {
  if (!learningCenterEnabled()) {
    // Cheap guard first: no session cookie means no member, so no database call for anonymous visitors.
    const jar = await cookies();
    if (!jar.getAll().some((c) => c.name.startsWith("sb-"))) return null;
    if ((await learningStorageState()) === "absent") return null;
  }
  const t = await getTranslations("Learning");
  return (
    <p className={className}>
      <Link href="/learning/your-data" className="inline-flex min-h-11 items-center text-[15px] font-medium text-[#1c4b8f] underline underline-offset-2 hover:text-[#16396f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
        {t("yourDataH")}
      </Link>
    </p>
  );
}
