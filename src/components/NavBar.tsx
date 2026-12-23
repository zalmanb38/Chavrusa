import { getLocale, getTranslations } from "next-intl/server";
import { libraryNavLabel } from "@/lib/library/copy";
import { libraryEnabled } from "@/lib/library/release";
import { learningCenterEnabled } from "@/lib/learning-center/flag";
import { aiChavrusaConfigured } from "@/lib/ai-chavrusa/offered";
import { Link } from "@/i18n/navigation";
import Logo from "./Logo";
import SessionNav from "./SessionNav";

// The header is the same for everyone, so every page around it can be built
// once and cached. Who is signed in is filled in by the browser (SessionNav);
// this component only prepares the words and which features are switched on.
export default async function NavBar() {
  const t = await getTranslations("Nav");
  const common = await getTranslations("Common");
  const locale = await getLocale();

  // The Torah Library link exists only while the library is switched on
  // (private testing, or after a separate release approval).
  const libraryLink = libraryEnabled() ? { href: "/library", label: libraryNavLabel(locale) } : null;
  // My Learning Center link: only while the feature is on, and only for members.
  const learningLink = learningCenterEnabled() ? { href: "/learning", label: t("myLearning") } : null;
  // Offered per member (private evaluation allow-list); the browser asks.
  const aiLink = aiChavrusaConfigured()
    ? { href: "/ai-chavrusa", label: (await getTranslations("AiChavrusa"))("navLabel") }
    : null;

  const anonLinks = [
    { href: "/browse", label: t("browse") },
    ...(libraryLink ? [libraryLink] : []),
    // "How it works" is a homepage section, not a route.
    { href: "/#how", label: t("howItWorks") },
    // The FAQ is the last section of the homepage, reached by anchor.
    { href: "/#faq", label: t("faq") },
    { href: "/about", label: t("about") },
    { href: "/login", label: t("login") },
  ];

  return (
    // A hairline, not a shadow or a tinted bar: the design uses elevation
    // only for the modal layer.
    <header className="royal-header royal-lattice sticky top-0 z-20 border-b border-border bg-background">
      <nav aria-label={t("primaryNavLabel")} className="relative mx-auto flex max-w-[1240px] items-center gap-3 px-4 py-3 sm:gap-6 sm:px-14 xl:gap-5 xl:px-8 xl:py-3.5 2xl:gap-6 2xl:px-14">
        {/* Wordmark pushed left, everything else trailing it. */}
        <Link
          href="/"
          className="me-auto flex shrink-0 items-center gap-3 whitespace-nowrap text-[19px] sm:me-0 xl:me-auto"
        >
          <Logo className="size-[26px] xl:size-[29px]" />
          {common("appName")}
        </Link>

        <SessionNav
          anonLinks={anonLinks}
          memberHead={[
            { href: "/browse", label: t("browse") },
            { href: "/requests", label: t("requests"), key: "requests" },
          ]}
          memberTail={[
            { href: "/profile", label: t("profile") },
            { href: "/#faq", label: t("faq") },
          ]}
          libraryLink={libraryLink}
          learningLink={learningLink}
          aiLink={aiLink}
          adminLink={{ href: "/admin", label: t("admin") }}
          attribution={Boolean(process.env.ATTRIBUTION_START)}
        />
      </nav>
    </header>
  );
}
