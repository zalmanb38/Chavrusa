import { getLocale, getTranslations } from "next-intl/server";
import { libraryNavLabel } from "@/lib/library/copy";
import { libraryEnabled } from "@/lib/library/release";
import { learningCenterEnabled } from "@/lib/learning-center/flag";
import { aiChavrusaOffered } from "@/lib/ai-chavrusa/offered";
import { Link } from "@/i18n/navigation";
import LocaleSwitcher from "./LocaleSwitcher";
import LogoutButton from "./LogoutButton";
import NavMenu from "./NavMenu";
import Logo from "./Logo";
import NavLink from "./NavLink";
import ThemeToggle from "./ThemeToggle";

// Auth state is resolved once in the locale layout and passed down, so the
// nav doesn't repeat the same profile query on every page render.
export default async function NavBar({
  signedIn,
  isAdmin,
  unreadMessages,
  userId,
}: {
  signedIn: boolean;
  isAdmin: boolean;
  unreadMessages: number;
  userId?: string | null;
}) {
  const t = await getTranslations("Nav");
  const common = await getTranslations("Common");

  const linkClass = "whitespace-nowrap text-[15px] hover:text-slate-600 hover:underline underline-offset-4";

  /**
   * The links, written once and rendered twice — inline on a wide screen,
   * inside the menu on a narrow one. Only one copy is ever displayed, so
   * only one is ever in the accessibility tree.
   */
  // The Torah Library link exists only while the library is switched on
  // (private testing, or after a separate release approval).
  const libraryLink = libraryEnabled()
    ? [{ href: "/library", label: libraryNavLabel(await getLocale()) }]
    : [];

  // My Learning Center link: only while the feature is on, and only for members.
  const learningLink = learningCenterEnabled() ? [{ href: "/learning", label: t("myLearning") }] : [];
  const aiLink = aiChavrusaOffered(userId)
    ? [{ href: "/ai-chavrusa", label: (await getTranslations("AiChavrusa"))("navLabel") }]
    : [];

  const links: { href: string; label: string; badge?: number }[] = signedIn
    ? [
        { href: "/browse", label: t("browse") },
        { href: "/requests", label: t("requests"), badge: unreadMessages },
        ...libraryLink,
        ...learningLink,
        ...aiLink,
        { href: "/profile", label: t("profile") },
        { href: "/#faq", label: t("faq") },
        ...(isAdmin ? [{ href: "/admin", label: t("admin") }] : []),
      ]
    : [
        { href: "/browse", label: t("browse") },
        ...libraryLink,
        // "How it works" is a homepage section, not a route.
        { href: "/#how", label: t("howItWorks") },
        // The FAQ is the last section of the homepage, reached by anchor.
        { href: "/#faq", label: t("faq") },
        { href: "/about", label: t("about") },
        { href: "/login", label: t("login") },
      ];

  /**
   * Inside the menu the links are chips — a pale slate fill, square like
   * everything else in this design — so the four of them read as one group
   * sitting in the bar rather than as loose text under the wordmark.
   */
  const chipClass =
    "whitespace-nowrap bg-slate-100 px-3 py-1.5 text-[14.5px] text-slate-700 hover:bg-slate-200 focus-visible:bg-slate-200 active:bg-slate-200";

  const renderLinks = (variant: "bar" | "menu" = "bar") =>
    links.map((link) => (
      <NavLink
        key={link.href}
        href={link.href}
        className={`${variant === "menu" ? chipClass : linkClass} flex items-center gap-2`}
      >
        {link.label}
        {!!link.badge && link.badge > 0 && (
          <span
            className="bg-brass-tint px-1.5 text-[13px] text-brass-deep"
            aria-label={t("unreadMessages", { count: link.badge })}
          >
            {link.badge}
          </span>
        )}
      </NavLink>
    ));

  return (
    // A hairline, not a shadow or a tinted bar: the design uses elevation
    // only for the modal layer.
    <header className="royal-header royal-lattice sticky top-0 z-20 border-b border-border bg-background">
      <nav className="relative mx-auto flex max-w-[1240px] items-center gap-6 px-6 py-3 sm:px-14 xl:gap-5 xl:px-8 xl:py-3.5 2xl:gap-6 2xl:px-14">
        {/* Wordmark pushed left, everything else trailing it. */}
        <Link
          href="/"
          className="me-auto flex shrink-0 items-center gap-3 whitespace-nowrap text-[19px] sm:me-0 xl:me-auto"
        >
          <Logo className="size-[26px] xl:size-[29px]" />
          {common("appName")}
        </Link>

        {/* ── Wide screens: everything on the one row ──────────────── */}
        <div className="nav-bar-row hidden items-center gap-5 xl:flex 2xl:gap-6">
          {renderLinks()}
          {signedIn ? (
            <LogoutButton />
          ) : (
            <Link
              href="/signup"
              className="whitespace-nowrap bg-primary px-4 py-1.5 text-[14.5px] font-semibold text-primary-foreground hover:bg-slate-600"
            >
              {t("signup")}
            </Link>
          )}
          <LocaleSwitcher />
          <ThemeToggle />
        </div>

        {/*
          ── Narrow screens: one row and a menu ─────────────────────────

          The links used to wrap instead, which cost four rows and 252px
          of a 640px phone in French — the header alone was a third of the
          screen before anything else loaded, and the sign-up button
          landed wherever the wrapping left it, which is why it looked
          like a different button in every language.

          Still a <details> underneath — the browser builds the disclosure
          and it works unhydrated. NavMenu is the thin client wrapper that
          closes it again once a link is picked; everything here stays a
          server component.

          The switch is at xl, not lg: French is the longest of the four
          languages and still wrapped to two rows at 1024px, which is the
          same defect one breakpoint up. The menu has to cover the widest
          screen that any language wraps on, not the narrowest.
        */}
        <NavMenu label={t("menu")}>
          {/* The links are their own group, so the gap that separates
              them from the language picker stays a little wider than the
              gap between the chips themselves — just enough that the
              picker doesn't read as a fifth link. */}
          <div className="flex flex-wrap items-center gap-2">
            {renderLinks("menu")}
            {signedIn && <LogoutButton className={chipClass} />}
          </div>

          {signedIn ? null : (
            /* Full width on a phone, where it's the one line of the menu
               that should carry weight; in the bar it sits in the row
               with everything else. */
            <Link
              href="/signup"
              className="w-full bg-primary px-5 py-1.5 text-center text-[14.5px] font-semibold text-primary-foreground hover:bg-slate-600 sm:w-auto"
            >
              {t("signup")}
            </Link>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
        </NavMenu>
      </nav>
    </header>
  );
}
