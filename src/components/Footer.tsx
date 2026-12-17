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

        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/about" className="text-brass-tint hover:text-white">
            {t("about")}
          </Link>
          <Link href="/browse" className="text-brass-tint hover:text-white">
            {t("browse")}
          </Link>
          <Link href="/#faq" className="text-brass-tint hover:text-white">
            {t("faq")}
          </Link>
          <Link href="/privacy" className="text-brass-tint hover:text-white">
            {t("privacy")}
          </Link>
          <Link href="/terms" className="text-brass-tint hover:text-white">
            {t("terms")}
          </Link>
          <Link href="/safety" className="text-brass-tint hover:text-white">
            {safety.title}
          </Link>
          <Link href="/contact" className="text-brass-tint hover:text-white">
            {t("contact")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
