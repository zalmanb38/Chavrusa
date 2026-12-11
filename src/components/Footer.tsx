import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSafetyContent } from "@/content/safety";

export default async function Footer() {
  const t = await getTranslations("Footer");
  const safety = getSafetyContent(await getLocale());
  const common = await getTranslations("Common");

  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-6 py-7 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-14">
        <p>
          © {new Date().getFullYear()} {common("appName")}
        </p>

        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/about" className="hover:text-foreground">
            {t("about")}
          </Link>
          <Link href="/browse" className="hover:text-foreground">
            {t("browse")}
          </Link>
          <Link href="/#faq" className="hover:text-foreground">
            {t("faq")}
          </Link>
          <Link href="/privacy" className="hover:text-foreground">
            {t("privacy")}
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            {t("terms")}
          </Link>
          <Link href="/safety" className="hover:text-foreground">
            {safety.title}
          </Link>
          <Link href="/contact" className="hover:text-foreground">
            {t("contact")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
