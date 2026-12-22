// My Learning: compact header navigation and a dashboard that shows each saved item once.
import { Link } from "@/i18n/navigation";
import s from "./theme.module.css";

export interface LearnItem { id: string; he: string; title: string; detail: string; href: string }

export function LearningNav({ label, tabs }: { label: string; tabs: { href: string; label: string; current?: boolean }[] }) {
  return (
    <nav aria-label={label}>
      <ul className={s.learnNav}>
        {tabs.map((t) => (
          <li key={t.href}><Link href={t.href} aria-current={t.current ? "page" : undefined}>{t.label}</Link></li>
        ))}
      </ul>
    </nav>
  );
}

export function Dashboard({ stats, continueItem, shelf, side, labels }: {
  stats: { label: string; value: number }[];
  continueItem: LearnItem | null;
  shelf: LearnItem[];
  side: { title: string; lines: { primary: string; secondary: string }[]; note?: string };
  labels: { continueH: string; continueEmpty: string; shelfH: string; all: string; resume: string; open: string };
}) {
  // An item being learned appears under "Continue" only, never twice on the overview.
  const rest = shelf.filter((i) => i.id !== continueItem?.id);
  return (
    <div className={s.dash}>
      <div>
        <dl className={s.stats}>
          {stats.map((x) => (
            <div key={x.label} className={s.stat}><dd style={{ margin: 0 }}><b>{x.value}</b></dd><dt><span>{x.label}</span></dt></div>
          ))}
        </dl>
        <section className={s.panel} aria-labelledby="v2-continue">
          <h2 id="v2-continue" className={s.panelHead}>{labels.continueH}</h2>
          {continueItem ? (
            <div className={s.continue}>
              <div>
                <span className={s.rowTitle}><bdi lang="he">{continueItem.he}</bdi> · <bdi>{continueItem.title}</bdi></span>
                <span className={s.rowMeta}>{continueItem.detail}</span>
              </div>
              <Link href={continueItem.href} className={s.primaryBtn}>{labels.resume}</Link>
            </div>
          ) : <p className={s.note}>{labels.continueEmpty}</p>}
        </section>
        <section className={s.panel} aria-labelledby="v2-shelf" style={{ marginTop: ".75rem" }}>
          <h2 id="v2-shelf" className={s.panelHead}>{labels.shelfH}<Link href="/learning/shelf">{labels.all}</Link></h2>
          <ul className={s.rows} style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
            {rest.map((i) => (
              <li key={i.id} className={s.row}>
                <div className={s.rowMain}>
                  <span className={s.rowTitle}><bdi lang="he">{i.he}</bdi> · <bdi>{i.title}</bdi></span>
                  <span className={s.rowMeta}>{i.detail}</span>
                </div>
                <Link href={i.href} className={s.more} style={{ marginTop: 0 }}>{labels.open}</Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <aside className={s.panel} aria-labelledby="v2-side">
        <h2 id="v2-side" className={s.panelHead}>{side.title}</h2>
        <ul className={s.rows} style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
          {side.lines.map((l) => (
            <li key={l.primary} className={s.row}>
              <div className={s.rowMain}><bdi className={s.rowTitle}>{l.primary}</bdi><span className={s.rowMeta}>{l.secondary}</span></div>
            </li>
          ))}
        </ul>
        {side.note ? <p className={s.note}>{side.note}</p> : null}
      </aside>
    </div>
  );
}
