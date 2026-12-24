"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import LocaleSwitcher from "./LocaleSwitcher";
import LogoutButton from "./LogoutButton";
import NavMenu from "./NavMenu";
import NavLink from "./NavLink";
import ThemeToggle from "./ThemeToggle";
import AdTotals from "./AdTotals";
import { SESSION_REFRESH_EVENT } from "@/lib/session-refresh";
import NotificationBell from "./NotificationBell";
import MobileTabBar, { type MobileTabItem } from "./MobileTabBar";

export interface SessionState {
  signedIn: boolean;
  isAdmin: boolean;
  unreadMessages: number;
  needsCount: number | null;
  aiOffered: boolean;
  newAccount: boolean;
}

const ANON: SessionState = { signedIn: false, isAdmin: false, unreadMessages: 0, needsCount: 0, aiOffered: false, newAccount: false };

/** A browser session exists only if Supabase's auth cookie does. Without it there is nobody to ask about. */
export function hasAuthCookie(cookie: string): boolean {
  return /(?:^|;\s*)sb-[^=;]*-auth-token(?:\.\d+)?=/.test(cookie);
}

/** At most one refresh a minute from a tab coming back into view. */
const MIN_REFRESH_MS = 60_000;


/**
 * The header's links and the signed-in bits, filled in by the browser.
 *
 * The server renders the signed-out header for everyone, so the pages
 * around it can be built once and cached. A visitor with no auth cookie
 * never calls anything. A member's browser asks /api/session once, then
 * again when the tab returns to view, when /notifications or /requests is
 * opened, and when something dispatches SESSION_REFRESH_EVENT. Until the
 * answer arrives the signed-out links are hidden (a one-line script in
 * the document head marks the page), so a member never sees a login link
 * flash. If the answer cannot be read the header falls back to signed-out.
 */
export default function SessionNav({
  anonLinks,
  memberHead,
  memberTail,
  libraryLink,
  learningLink,
  aiLink,
  adminLink,
  attribution = false,
}: {
  anonLinks: { href: string; label: string }[];
  /** Browse, Requests: the Requests link carries the unread badge. */
  memberHead: { href: string; label: string; key?: "requests" }[];
  /** Profile, FAQ. */
  memberTail: { href: string; label: string }[];
  libraryLink: { href: string; label: string } | null;
  learningLink: { href: string; label: string } | null;
  aiLink: { href: string; label: string } | null;
  adminLink: { href: string; label: string };
  /** Advertising totals are switched on (ATTRIBUTION_START is set). */
  attribution?: boolean;
}) {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const [session, setSession] = useState<SessionState>(ANON);
  const last = useRef(0);
  const signedInRef = useRef(false);
  const inflight = useRef(false);

  const load = useCallback(async () => {
    if (inflight.current) return;
    if (!hasAuthCookie(document.cookie)) {
      signedInRef.current = false;
      setSession(ANON);
      document.documentElement.removeAttribute("data-session");
      document.documentElement.removeAttribute("data-member");
      return;
    }
    inflight.current = true;
    try {
      // A stalled answer must not leave the header hidden: give up after 5 seconds and show the signed-out links.
      const res = await fetch("/api/session", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(5000) });
      const body = res.ok ? await res.json() : null;
      signedInRef.current = Boolean(body?.signedIn);
      setSession(body?.signedIn ? { ...ANON, ...body } : ANON);
      // Pages built once for everyone show member-only or visitor-only parts by this mark (see globals.css).
      if (body?.signedIn) document.documentElement.dataset.member = "1";
      else document.documentElement.removeAttribute("data-member");
    } catch {
      signedInRef.current = false;
      setSession(ANON);
    } finally {
      inflight.current = false;
      last.current = Date.now();
      document.documentElement.removeAttribute("data-session");
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last.current >= MIN_REFRESH_MS) void load();
    };
    const onRefresh = () => void load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(SESSION_REFRESH_EVENT, onRefresh);
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(SESSION_REFRESH_EVENT, onRefresh);
    };
  }, [load]);

  // The bell would otherwise lag the page it links to.
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current !== null && previous.current !== pathname) {
      // Signing in or out changes the auth cookie without reloading the page: re-read when it no longer matches what is shown.
      const cookieSaysSignedIn = hasAuthCookie(document.cookie);
      if (cookieSaysSignedIn !== signedInRef.current || pathname === "/notifications" || pathname === "/requests") void load();
    }
    previous.current = pathname;
  }, [pathname, load]);

  const { signedIn } = session;

  const links: { href: string; label: string; badge?: number }[] = signedIn
    ? [
        ...memberHead.map((l) => (l.key === "requests" ? { ...l, badge: session.unreadMessages } : l)),
        ...(libraryLink ? [libraryLink] : []),
        ...(learningLink ? [learningLink] : []),
        ...(session.aiOffered && aiLink ? [aiLink] : []),
        ...memberTail,
        ...(session.isAdmin ? [adminLink] : []),
      ]
    : anonLinks;

  // Four sections at most, so the bar stays compact. Signed-in: the two
  // places a member returns to constantly (Browse, Requests), then the
  // learning section that's switched on, then Profile. Signed out: Home,
  // Browse, Login.
  const tabItems: MobileTabItem[] = signedIn
    ? [
        { href: "/browse", label: t("browse"), icon: "browse" },
        {
          href: "/requests",
          label: t("requests"),
          icon: "requests",
          badge: session.unreadMessages,
          badgeLabel: t("unreadMessages", { count: session.unreadMessages }),
        },
        ...(learningLink
          ? [{ href: learningLink.href, label: learningLink.label, icon: "learning" as const }]
          : libraryLink
            ? [{ href: libraryLink.href, label: libraryLink.label, icon: "learning" as const }]
            : []),
        { href: "/profile", label: t("profile"), icon: "profile" },
      ]
    : [
        { href: "/", label: t("home"), icon: "home" },
        { href: "/browse", label: t("browse"), icon: "browse" },
        { href: "/login", label: t("login"), icon: "login" },
      ];

  const linkClass = "whitespace-nowrap text-[15px] hover:text-slate-600 hover:underline underline-offset-4";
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
            className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-brass-tint px-1.5 text-[12.5px] leading-5 text-brass-deep"
            aria-label={t("unreadMessages", { count: link.badge })}
          >
            {link.badge}
          </span>
        )}
      </NavLink>
    ));

  return (
    <>
      {attribution && <AdTotals newAccount={session.newAccount} />}
      <div className="nav-bar-row hidden items-center gap-6 xl:flex 2xl:gap-8" data-nav-session>
        <div className="flex items-center gap-6 2xl:gap-8">{renderLinks()}</div>
        <div className="flex items-center gap-3 border-s border-border/70 ps-5">
          {signedIn ? <NotificationBell count={session.needsCount} /> : null}
          {signedIn ? <LogoutButton /> : null}
          <LocaleSwitcher />
          <ThemeToggle />
        </div>
      </div>
      {signedIn ? (
        <div className="xl:hidden">
          <NotificationBell count={session.needsCount} />
        </div>
      ) : null}
      <NavMenu label={t("menu")}>
        <div className="flex flex-wrap items-center gap-2" data-nav-session>
          {renderLinks("menu")}
          {signedIn && <LogoutButton className={chipClass} />}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <LocaleSwitcher />
          <ThemeToggle />
        </div>
      </NavMenu>
      {/* Admin has its own sticky save bars and is a desktop workflow;
          skip the tab bar there rather than stack two bottom bars. */}
      {!pathname.startsWith("/admin") && <MobileTabBar items={tabItems} />}
    </>
  );
}
