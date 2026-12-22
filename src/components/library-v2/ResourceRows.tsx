// Compact resource rows with language badges, and collapsible role sections (main text, Meforshim, additional).
import type { ReactNode } from "react";
import s from "./theme.module.css";

export interface Row { id: string; title: string; provider: string; reference?: string | null; langs: string[]; href: string }
export interface RowLabels { open: (title: string) => string; save: (title: string) => string }


export function ResourceRows({ rows, labels }: { rows: Row[]; labels: RowLabels }) {
  return (
    <ul className={s.rows}>
      {rows.map((r) => (
        <li key={r.id} className={s.row}>
          <div className={s.rowMain}>
            <bdi className={s.rowTitle}>{r.title}</bdi>
            <span className={s.rowMeta}>
              <bdi>{r.provider}</bdi>
              {r.reference ? <bdi>· {r.reference}</bdi> : null}
              {r.langs.map((l) => (
                <span key={l} className={s.lang} title={l}>{l.toUpperCase()}</span>
              ))}
            </span>
          </div>
          <a className={s.action} href={r.href} target="_blank" rel="noopener noreferrer" aria-label={labels.open(r.title)}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
          </a>
          {/* Saving is owned by the integrating page: this is the slot its SaveControl replaces. */}
          <button type="button" className={s.action} aria-label={labels.save(r.title)} data-save-slot={r.id}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 4h12v16l-6-4-6 4z" /></svg>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function RoleSection({ hebrew, latin, total, open, children }: { hebrew: string; latin: string | null; total: number; open?: boolean; children: ReactNode }) {
  return (
    <details className={s.role} open={open}>
      <summary className={s.roleSummary} dir="rtl">
        <h2 className={s.dividerHe} lang="he" style={{ margin: 0 }}>{hebrew}</h2>
        <span className={s.rule} aria-hidden="true" />
        <span className={s.dividerCount}>{total}</span>
        {latin ? <bdi className={s.dividerLatin} dir="ltr">{latin}</bdi> : null}
        <span aria-hidden="true">▾</span>
      </summary>
      {children}
    </details>
  );
}
