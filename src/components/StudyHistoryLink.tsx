import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";

const LINK =
  "inline-flex min-h-11 items-center text-[15px] font-medium text-[var(--heading)] underline underline-offset-2 hover:text-[#16396f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";

/**
 * A plain link to the member's preserved study history with former members. Shown only once there is something
 * preserved to see (an entry exists only after a study partner has left), so most members never see it. A read that
 * fails hides the link rather than the page: the screen itself is still reachable by its address.
 */
export default async function StudyHistoryLink({ className = "" }: { className?: string }) {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("session_history")
    .select("id", { count: "exact", head: true });
  if (error || !count) return null;
  const t = await getTranslations("StudyHistory");
  return (
    <p className={className}>
      <Link href="/profile/history" className={LINK}>
        {t("title")}
      </Link>
    </p>
  );
}
