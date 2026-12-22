// Visual preview of the library-v2 presentation components, for review only. Off unless DESIGN_PREVIEW=1; not linked from
// anywhere and not part of the integration patch. Catalogue titles are the real public ones; all member data is synthetic.
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { ArchGrid, Crumbs, Masthead, Page, SectionDivider } from "@/components/library-v2/Shell";
import JumpTabs from "@/components/library-v2/JumpTabs";
import HierarchyNav, { type HierGroup, type HierItem } from "@/components/library-v2/HierarchyNav";
import { ResourceRows, RoleSection, type Row } from "@/components/library-v2/ResourceRows";
import { Dashboard, LearningNav } from "@/components/library-v2/Learning";
import s from "@/components/library-v2/theme.module.css";
import { Link } from "@/i18n/navigation";
import { libraryCategory, libraryCollection } from "@/lib/library/copy";
import { loadLibrary, workSlug } from "@/lib/library/data";
import { groupByCollection, sectionLabel, shortWorkTitles, subjectSlug } from "@/lib/library/view";
import { LEAD_WORK_IDS, leadFirst, splitLabel } from "@/lib/library/subjectnav";
import { LIVE } from "@/lib/library/livestructures";
import { bucketBySection, sectionSlugs } from "@/lib/library/hierarchy";
import { roleOf } from "@/lib/library/roles";
import { orderCommentary, type CommentaryOrderTable } from "@/lib/library/commentaryorder";
import orderFile from "@/content/library/commentary-order.json";
import { languagesOf } from "@/lib/library/language";
import type { Resource } from "@/lib/library/types";
import { ResourcesDemo, SettingsDemo } from "./Demo";
import { STRINGS } from "./strings";

type Props = { params: Promise<{ locale: string; view: string }>; searchParams: Promise<{ slug?: string; work?: string }> };

const row = (r: Resource, reference?: string | null): Row => ({ id: r.id, title: r.title, provider: r.provider, reference, langs: languagesOf(r), href: r.url });
const pair = (locale: string, key: string) => {
  const [he, latin] = [sectionLabel("he", key, LIVE.labels), sectionLabel("en", key, LIVE.labels).split(" — ")[1] ?? key];
  return { he, latin: locale === "he" ? null : latin };
};

export default async function DesignPreview({ params, searchParams }: Props) {
  if (process.env.DESIGN_PREVIEW !== "1") notFound();
  const { locale, view } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const l = STRINGS[locale] ?? STRINGS.en;
  const lib = loadLibrary();
  if (!lib) notFound();
  const { works, resources } = lib.projection;
  const latin = (v: string) => (locale === "he" ? null : v);

  if (view === "subject") {
    const category = works.map((w) => w.category).find((c) => subjectSlug(c) === sp.slug);
    if (!category) notFound();
    const inSubject = leadFirst(works.filter((w) => w.category === category));
    const many = new Set(inSubject.map((w) => w.collection)).size > 1;
    const groups = many ? groupByCollection(inSubject) : [{ collection: null, works: inSubject }];
    const lead = inSubject.find((w) => LEAD_WORK_IDS.includes(w.id));
    const tabs = groups.filter((g) => g.collection).map((g) => {
      const x = splitLabel(libraryCollection(locale, g.collection as string));
      return { anchor: subjectSlug(g.collection as string), hebrew: x.hebrew, latin: latin(x.latin ?? "") };
    });
    return (
      <Page locale={locale}>
        <Masthead hebrew={libraryCategory("he", category)} latin={latin(libraryCategory(locale, category))} count={l.sefarim.replace("{n}", String(inSubject.length))}
          search={{ action: `/${locale}/library/subject/${sp.slug}`, label: l.search, button: l.search }} />
        <div className={s.wrap}>
          <Crumbs label={l.crumbs} items={[{ label: l.home, href: "/library" }, { label: libraryCategory(locale, category) }]} />
          {category === "Halacha" && lead ? (
            <Link href={`/library/${workSlug(lead)}`} className={s.shortcut}>
              <span className={s.shortcutLabel}>{l.shortcut}</span>
              <span lang="he">{lead.hebrewTitle ?? lead.title}</span>
              {locale === "he" ? null : <bdi>{lead.title}</bdi>}
            </Link>
          ) : null}
          {tabs.length > 1 ? <JumpTabs label={l.jump} items={tabs} /> : null}
          {groups.map((g) => {
            const x = g.collection ? splitLabel(libraryCollection(locale, g.collection)) : null;
            return (
              <section key={g.collection ?? "all"} id={g.collection ? subjectSlug(g.collection) : undefined} style={{ scrollMarginTop: "8rem" }}>
                {x ? <SectionDivider hebrew={x.hebrew} latin={latin(x.latin ?? "")} count={g.works.length} /> : <div style={{ height: ".9rem" }} />}
                <ArchGrid locale={locale} items={g.works.map((w) => { const t = shortWorkTitles(w); return { key: w.id, href: `/library/${workSlug(w)}`, primary: t.primary, secondary: t.secondary }; })} />
              </section>
            );
          })}
        </div>
      </Page>
    );
  }

  const work = works.find((w) => w.id === sp.work);
  const own = work ? resources.flatMap((r) => { const a = r.associations.find((x) => x.workId === work.id); return a ? [{ r, a }] : []; }) : [];
  const crumbs = work ? [{ label: l.home, href: "/library" }, { label: libraryCategory(locale, work.category), href: `/library/subject/${subjectSlug(work.category)}` }, { label: locale === "he" ? (work.hebrewTitle ?? work.title) : work.title }] : [];

  if (view === "hierarchy") {
    if (!work) notFound();
    const entry = (LIVE.structures.works as Record<string, unknown>)[work.id] as Parameters<typeof sectionSlugs>[0];
    const slugs = sectionSlugs(entry);
    if (!slugs || entry?.kind !== "sections") notFound();
    const sections = entry.sections as Record<string, { chapters: number[] }>;
    const counts = bucketBySection(own, (x) => x.r.url, slugs).bySection;
    const item = (key: string): HierItem => ({
      key, ...pair(locale, key), count: counts.get(key)?.length,
      perakim: sections[key].chapters.map((_, i) => ({ n: i + 1, href: `/library/${workSlug(work)}?sec=${encodeURIComponent(key)}&ref=${i + 1}` })),
    });
    const keys = Object.keys(sections);
    const approved = Object.hasOwn(LIVE.groups, work.id) ? LIVE.groups[work.id] : [];
    const groups: HierGroup[] = approved.length
      ? approved.map((g) => ({ key: g.key, he: g.he, latin: g.latin, items: g.sections.filter((k) => sections[k]).map(item) }))
      : [{ key: work.id, he: work.hebrewTitle ?? work.title, latin: work.title, items: keys.map(item) }];
    const general = own.filter((x) => ![...counts.values()].some((v) => v.includes(x))).filter((x) => roleOf(x.r, x.a, work.id) === "main").slice(0, 6);
    return (
      <Page locale={locale}>
        <Masthead hebrew={work.hebrewTitle ?? work.title} latin={latin(work.title)} count={l.resources.replace("{n}", own.length.toLocaleString("en-US"))} />
        <div className={s.wrap}>
          <Crumbs label={l.crumbs} items={crumbs} />
          {general.length ? <><SectionDivider hebrew={STRINGS.he.main} latin={latin(l.main)} /><ResourceRows rows={general.map((x) => row(x.r))} labels={{ open: (t) => `${l.open}: ${t}`, save: (t) => `${l.save}: ${t}` }} /></> : null}
          <HierarchyNav locale={locale} groups={groups} initialOpen={groups.length === 1 ? undefined : undefined}
            labels={{ filter: l.filter, none: l.none, perek: l.perek, resources: l.resources, parts: l.parts }} />
        </div>
      </Page>
    );
  }

  if (view === "work") {
    if (!work) notFound();
    const by = (role: string) => own.filter((x) => roleOf(x.r, x.a, work.id) === role);
    const labels = { open: (t: string) => `${l.open}: ${t}`, save: (t: string) => `${l.save}: ${t}` };
    const roles = [
      { key: "main", he: STRINGS.he.main, name: l.main, items: by("main") },
      { key: "commentary", he: STRINGS.he.mef, name: l.mef, items: orderCommentary(by("commentary"), (x) => x.r.title, work.category, orderFile as unknown as CommentaryOrderTable) },
      { key: "targum", he: STRINGS.he.tar, name: l.tar, items: by("targum") },
      { key: "additional", he: STRINGS.he.add, name: l.add, items: by("additional") },
    ].filter((r) => r.items.length);
    return (
      <Page locale={locale}>
        <Masthead hebrew={work.hebrewTitle ?? work.title} latin={latin(work.title)} count={l.resources.replace("{n}", own.length.toLocaleString("en-US"))} />
        <div className={s.wrap}>
          <Crumbs label={l.crumbs} items={crumbs} />
          {roles.map((r, i) => (
            <RoleSection key={r.key} hebrew={r.he} latin={latin(r.name)} total={r.items.length} open={i === 0 || r.key === "commentary"}>
              <ResourceRows rows={r.items.slice(0, 12).map((x) => row(x.r))} labels={labels} />
              {r.items.length > 12 ? <button type="button" className={s.more}>{l.more} ({r.items.length - 12})</button> : null}
            </RoleSection>
          ))}
        </div>
      </Page>
    );
  }

  if (view === "resources") {
    const category = new Map(works.map((w) => [w.id, w.category]));
    const items = resources.map((r) => ({ ...row(r), format: r.format, category: category.get(r.associations[0]?.workId) ?? "" }));
    const options = (values: string[], name: (v: string) => string) => {
      const m = new Map<string, number>();
      for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
      return [...m].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, label: name(value), count }));
    };
    return (
      <Page locale={locale}>
        <Masthead hebrew={STRINGS.he.allRes} latin={latin(l.allRes)} count={l.resources.replace("{n}", resources.length.toLocaleString("en-US"))}
          search={{ action: `/${locale}/library/resources`, label: l.search, button: l.search }} />
        <div className={s.wrap}>
          <Crumbs label={l.crumbs} items={[{ label: l.home, href: "/library" }, { label: l.allRes }]} />
          <ResourcesDemo l={l} items={items.slice(0, 1500)}
            categories={options(items.slice(0, 1500).map((i) => i.category), (v) => libraryCategory(locale, v))}
            providers={options(items.slice(0, 1500).map((i) => i.provider), (v) => v)}
            languages={options(items.slice(0, 1500).flatMap((i) => i.langs), (v) => v)} />
        </div>
      </Page>
    );
  }

  if (view === "learning" || view === "settings") {
    const tabs = [["overview", "/learning"], ["shelf", "/learning/shelf"], ["settings", "/learning/settings"]] as const;
    const item = (id: string, he: string, title: string, detail: string) => ({ id, he, title, detail, href: "/library" });
    const current = item("a", "בראשית", "Bereishis", `${l.perek} 3 · ${l.learningN}`);
    return (
      <Page locale={locale}>
        <Masthead hebrew={STRINGS.he.learning} latin={latin(l.learning)}>
          <LearningNav label={l.learning} tabs={tabs.map(([k, href]) => ({ href, label: l[k], current: view === "settings" ? k === "settings" : k === "overview" }))} />
        </Masthead>
        <div className={s.wrap}>
          {view === "settings" ? <SettingsDemo l={l} /> : (
            <Dashboard labels={{ continueH: l.cont, continueEmpty: l.contEmpty, shelfH: l.shelf, all: l.viewAll, resume: l.resume, open: l.open }}
              stats={[{ label: l.savedN, value: 7 }, { label: l.learningN, value: 2 }, { label: l.doneN, value: 4 }]}
              continueItem={current}
              shelf={[current, item("b", "תניא", "Tanya", l.savedN), item("c", "ברכות", "Brachos", `2a · ${l.savedN}`), item("d", "משנה תורה", "Mishneh Torah", l.doneN)]}
              side={{ title: l.side, lines: [{ primary: "Test Chavrusa", secondary: "Mon · 8:00 PM" }, { primary: "Test Chavrusa 2", secondary: "Thu · 9:30 PM" }] }} />
          )}
        </div>
      </Page>
    );
  }

  notFound();
}
