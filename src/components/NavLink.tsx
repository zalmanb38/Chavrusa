"use client";

import { usePathname } from "@/i18n/navigation";
import { Link } from "@/i18n/navigation";

/**
 * A nav link that knows whether it is the page you are on.
 *
 * The bar is otherwise undifferentiated — five words in a row, with
 * nothing saying which one you followed to get here. A brass underline
 * says it in the design's own vocabulary: a rule, not a fill or a chip.
 *
 * `usePathname` from the i18n navigation helpers returns the path with
 * the locale prefix already stripped, so "/browse" matches in all four
 * locales without a prefix dance here. A section link such as "/#how" is
 * a fragment of the homepage rather than a route, and is never marked.
 */
export default function NavLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const routable = href.startsWith("/") && !href.includes("#");
  const current =
    routable && (pathname === href || pathname.startsWith(`${href}/`));

  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`${className ?? ""} ${
        current ? "shadow-[inset_0_-2px_0_var(--brass)]" : ""
      }`}
    >
      {children}
    </Link>
  );
}
