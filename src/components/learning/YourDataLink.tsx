import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { learningCenterEnabled } from "@/lib/learning-center/flag";

// A plain link to the member's data page (download and delete). Shown only while the Learning Center is switched on,
// because until then no member can hold Learning Center data. It reuses the existing "Your learning data" heading
// text, so no new wording is introduced.
export default async function YourDataLink({ className = "" }: { className?: string }) {
  if (!learningCenterEnabled()) return null;
  const t = await getTranslations("Learning");
  return (
    <p className={className}>
      <Link href="/learning/your-data" className="inline-flex min-h-11 items-center text-[15px] font-medium text-[#1c4b8f] underline underline-offset-2 hover:text-[#16396f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
        {t("yourDataH")}
      </Link>
    </p>
  );
}
