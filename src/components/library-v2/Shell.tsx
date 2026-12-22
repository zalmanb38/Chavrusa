// Server-safe presentation pieces shared by the refined Library and Learning layouts. Data and labels come in as props:
// nothing here reads the catalogue, a route parameter or a session.
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { TORAH_ORDER_DIR } from "@/lib/library/direction";
import s from "./theme.module.css";

export interface Crumb { label: string; href?: string }

export function Page({ locale, children }: { locale: string; children: ReactNode }) {
  return <div className={s.root} dir={locale === "he" ? "rtl" : "ltr"}>{children}</div>;
}

export function Crumbs({ items, label }: { items: Crumb[]; label: string }) {
  return (
    <nav aria-label={label}>
      <ul className={s.crumbs}>
        {items.map((c, i) => (
          <li key={i}>
            {c.href ? <Link href={c.href} className={s.crumb}>{c.label}</Link> : <span className={s.crumb} aria-current="page">{c.label}</span>}
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Masthead({ hebrew, latin, count, search, children }: {
  hebrew: string;
  latin: string | null;
  count?: string;
  search?: { action: string; label: string; button: string; value?: string };
  children?: ReactNode;
}) {
  return (
    <header className={s.mast}>
      <div className={s.wrap}>
        <div className={s.mastRow}>
          <h1 className={s.title}>
            <span lang="he" dir="rtl">{hebrew}</span>
            {latin ? <bdi className={s.titleLatin}>{latin}</bdi> : null}
            {count ? <span className={s.count}>{count}</span> : null}
          </h1>
          {search ? (
            <form className={s.search} action={search.action} method="get" role="search">
              <input type="search" name="q" defaultValue={search.value} aria-label={search.label} placeholder={search.label} />
              <button type="submit">{search.button}</button>
            </form>
          ) : null}
        </div>
        {children}
      </div>
    </header>
  );
}

/** Hebrew on the right, the Latin name on the left, a gold rule between them: the same in every language. */
export function SectionDivider({ id, hebrew, latin, count }: { id?: string; hebrew: string; latin: string | null; count?: number }) {
  return (
    <div className={s.divider} dir="rtl">
      <h2 id={id} className={s.dividerHe} lang="he">{hebrew}</h2>
      <span className={s.rule} aria-hidden="true" />
      {count ? <span className={s.dividerCount}>{count}</span> : null}
      {latin ? <bdi className={s.dividerLatin} dir="ltr">{latin}</bdi> : null}
    </div>
  );
}

export interface Arch { key: string; href: string; primary: string; secondary: string | null }

export function ArchGrid({ items, locale }: { items: Arch[]; locale: string }) {
  return (
    <ul dir={TORAH_ORDER_DIR} className={s.arches}>
      {items.map((w) => (
        <li key={w.key}>
          <Link href={w.href} className={s.arch} dir={locale === "he" ? "rtl" : "ltr"}>
            <span className={s.archPrimary} lang={/[\u0590-\u05FF]/.test(w.primary) ? "he" : undefined}>{w.primary}</span>
            {w.secondary && locale !== "he" ? <bdi className={s.archSecondary}>{w.secondary}</bdi> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
