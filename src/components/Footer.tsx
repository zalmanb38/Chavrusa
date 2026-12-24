import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSafetyContent } from "@/content/safety";

export default async function Footer() {
  const t = await getTranslations("Footer");
  const safety = getSafetyContent(await getLocale());
  const common = await getTranslations("Common");

  return (
    <footer className="royal-footer border-t-2 border-brass bg-[#0a1a31] text-[#c9d2e3]">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-6 py-7 text-[13px] sm:flex-row sm:items-center sm:justify-between sm:px-14">
        <p>
          © {new Date().getFullYear()} {common("appName")}
        </p>

        <nav aria-label={t("navLabel")} className="flex flex-wrap items-center gap-x-5 gap-y-0 sm:gap-y-2">
          <Link href="/about" className="inline-flex min-h-[44px] items-center text-[#e8cd8a] hover:text-white sm:min-h-0">
            {t("about")}
          </Link>
          <Link href="/browse" className="inline-flex min-h-[44px] items-center text-[#e8cd8a] hover:text-white sm:min-h-0">
            {t("browse")}
          </Link>
          <Link href="/#faq" className="inline-flex min-h-[44px] items-center text-[#e8cd8a] hover:text-white sm:min-h-0">
            {t("faq")}
          </Link>
          <Link href="/privacy" className="inline-flex min-h-[44px] items-center text-[#e8cd8a] hover:text-white sm:min-h-0">
            {t("privacy")}
          </Link>
          <Link href="/terms" className="inline-flex min-h-[44px] items-center text-[#e8cd8a] hover:text-white sm:min-h-0">
            {t("terms")}
          </Link>
          <Link href="/safety" className="inline-flex min-h-[44px] items-center text-[#e8cd8a] hover:text-white sm:min-h-0">
            {safety.title}
          </Link>
          <Link href="/contact" className="inline-flex min-h-[44px] items-center text-[#e8cd8a] hover:text-white sm:min-h-0">
            {t("contact")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
