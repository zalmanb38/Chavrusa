import type { Metadata } from "next";
import SearchablePicker from "@/components/library/SearchablePicker";
import DafAmudFields from "@/components/library/DafAmudFields";
import PerekPossukFields from "@/components/library/PerekPossukFields";
import BannerTitle from "@/components/library/BannerTitle";
import SectionRule from "@/components/library/SectionRule";
import { notFound, permanentRedirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import ResultCard from "@/components/library/ResultCard";
import { Link } from "@/i18n/navigation";
import { libraryCategory, libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { findWork, loadLibrary, workSlug } from "@/lib/library/data";
import { languageName, numericRefLabel, sectionLabel, parseFormatFilter, stateQuery, subjectSlug, type LibraryState } from "@/lib/library/view";
import BackLinks from "@/components/library/BackLinks";
import { TORAH_ORDER_DIR } from "@/lib/library/direction";
import { rowsClass } from "@/lib/library/grid";
import { orderChoices } from "@/lib/library/providers";
import type { Classified } from "@/lib/library/classify";
import orderTable from "@/content/library/commentary-order.json";
import { orderCommentary } from "@/lib/library/commentaryorder";
import MeforshimList from "@/components/library/MeforshimList";
import meforshimRegistry from "@/content/library/meforshim.json";
import { CONTROL_LABELS, SECTION_LABELS, buildNameIndex, groupMeforshim, labelLocale, type MeforshimRegistry } from "@/lib/library/meforshim";
import OpenOnHash from "@/components/library/OpenOnHash";
import ParshiyosIndex from "@/components/library/ParshiyosIndex";
import { findParsha, parshaRange, parshiyosOf, scopeWithinParsha } from "@/lib/library/parshiyos";
import { unitCopyKey, unitOf } from "@/lib/library/units";
import { FormatIcon } from "@/components/library/ResultCard";
import { dafKey, toHebrewNumeral } from "@/lib/library/reference";
import { buildWorkView } from "@/lib/library/workview";
import type { Relevance } from "@/lib/library/types";
import { perakimOf } from "@/lib/library/perakim";
import { PERAKIM } from "@/lib/library/perakimdata";
import { dafDisplay, heroTitles, safeDecode, refLabel, scopeLabel } from "@/lib/library/view";
import { pageMetadata } from "@/lib/seo";
import { getTranslations } from "next-intl/server";
import SaveControl from "@/components/learning/SaveControl";
import { refScopeFor, refKey, resourceKey, workKey } from "@/lib/learning-center/item-key";
import { learningLibraryContext } from "@/lib/learning-center/server";
import { ROLE_HEADING } from "@/lib/library/roles";
import { buildSections, type SectionEntry } from "@/lib/library/sections";
import { bounded, bucketBySection, sectionOfUrl, sectionSlugs } from "@/lib/library/hierarchy";
import { LIVE } from "@/lib/library/livestructures";
import type { SectionGroup } from "@/lib/library/structuredata";
import type { Structures } from "@/lib/library/referencelinks";

type Props = {
  params: Promise<{ locale: string; work: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

// Strategy for reference URLs: a reference view (?ref=2a) is shareable and
// restored on reload, but it is noindex and canonical to the sefer page, so
// no thin per-reference pages are created. Substantive reference pages can be
// promoted to their own indexed route later, once enough resources exist.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, work: segment } = await params;
  const lib = loadLibrary();
  const work = lib && findWork(lib, segment);
  if (!lib || !work) return {};
  const sp = await searchParams;
  const m = libraryMetaCopy(locale);
  const name = work.hebrewTitle && locale === "he" ? work.hebrewTitle : work.title;
  const rawRef = (first(sp.ref) ?? "").slice(0, 40).trim().replace(/\s+/g, " ");
  const ref = refLabel(work.scheme === "bavli" ? rawRef.toLowerCase().replace(/\s+/g, "") : rawRef, locale, work.scheme);
  const transient = Boolean(ref || first(sp.format) || many(sp.lang).length || first(sp.ed) || first(sp.sec) || Object.keys(sp).some((k) => k.startsWith("n_")));
  const base = { locale, path: `/library/${workSlug(work)}`, noindex: transient };
  return ref
    ? pageMetadata({
        ...base,
        title: m("referenceTitle", { reference: `${name} ${ref}` }),
        description: m("referenceDescription", { reference: `${name} ${ref}` }),
      })
    : pageMetadata({
        ...base,
        title: m("seferTitle", { sefer: name }),
        description: m("seferDescription", { sefer: name }),
      });
}

const GROUPS: { relevance: Relevance; head: string; desc: string; badge: string }[] = [
  { relevance: "exact", head: "exH", desc: "exD", badge: "bEx" },
  { relevance: "partial", head: "paH", desc: "paD", badge: "bPa" },
  { relevance: "related", head: "reH", desc: "reD", badge: "bRe" },
  { relevance: "discovery", head: "diH", desc: "diD", badge: "bDi" },
];

/** Same relationship, section, range and format: put Chabad.org first, then Sefaria, then other providers alphabetically. Nothing is merged or hidden. */
function orderRows(items: readonly Classified[]): Classified[] {
  return orderChoices(
    items,
    (i) => [i.association.relationship, JSON.stringify(i.association.scope ?? null), i.resource.format].join("|"),
    (i) => i.resource.provider,
  );
}

/** With sections and none chosen, the unfiltered list is grouped under each section (a resource tied to no section stays in the first, unlabelled group). Order within a group is unchanged. */
function sectionGroups(items: readonly Classified[], sections: string[] | null, chosen: string | null): { section: string | null; items: Classified[] }[] {
  if (!sections || chosen) return [{ section: null, items: [...items] }];
  const whole = items.filter((i) => !sections.includes((i.association.scope as { section?: string } | undefined)?.section ?? ""));
  const out: { section: string | null; items: Classified[] }[] = whole.length ? [{ section: null, items: whole }] : [];
  for (const s of sections) {
    const hit = items.filter((i) => (i.association.scope as { section?: string } | undefined)?.section === s);
    if (hit.length) out.push({ section: s, items: hit });
  }
  return out;
}

/** Resources shown at first in any one list; "Show more" reveals the next page of the same size. Every resource stays reachable. */
const PAGE = 20;
/** Above this many, sections are a searchable list rather than a button each. */
const MANY = 12;

const headingId = (key: string) => `group-${key.replace(/[^A-Za-z]+/g, "-")}`;

/** The section buttons under their headings, where the work has them; a part under no heading stays in a last, unheaded set. */
function sectionSets(sections: readonly string[], groups: readonly SectionGroup[]): { group: SectionGroup | null; sections: string[] }[] {
  const sets: { group: SectionGroup | null; sections: string[] }[] = groups
    .map((group) => ({ group, sections: group.sections.filter((s) => sections.includes(s)) }))
    .filter((set) => set.sections.length > 0);
  const rest = sections.filter((s) => !sets.some((set) => set.sections.includes(s)));
  return rest.length ? [...sets, { group: null, sections: rest }] : sets;
}

// Rambam's Pirush HaMishnayos (W0189) is listed by Masechta; its Sedarim and Mishnah counts come from the Mishnah works.
const SEDARIM = [["Zeraim", "זרעים"], ["Moed", "מועד"], ["Nashim", "נשים"], ["Nezikin", "נזיקין"], ["Kodashim", "קדשים"], ["Taharos", "טהרות"]] as const;

export default async function WorkPage({ params, searchParams }: Props) {
  const { locale, work: segment } = await params;
  setRequestLocale(locale);
  const lib = loadLibrary();
  if (!lib) notFound();
  const work = findWork(lib, segment);
  if (!work) notFound();
  const sp = await searchParams;
  if (safeDecode(segment) !== workSlug(work)) {
    // Canonical URL, keeping every query parameter (reference, format, language, edition, section) so bookmarks still work.
    const keep = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) keep.append(k, x);
    const qs = keep.toString();
    permanentRedirect(`/${locale}/library/${workSlug(work)}${qs ? `?${qs}` : ""}`);
  }

  const t = libraryCopy(locale);
  // My Learning Center: Save controls exist only while the feature is on.
  const lc = await learningLibraryContext();
  const lt = lc ? await getTranslations({ locale, namespace: "Learning" }) : null;
  const saveLabels = lt
    ? { save: lt("save"), saved: lt("saved"), saveAria: lt("saveAria", { title: "{title}" }), savedAria: lt("savedAria", { title: "{title}" }), bookmark: lt("bookmark"), bookmarked: lt("bookmarked"), signIn: lt("signInToSave"), failed: lt("failed"), shelfFull: lt("shelfFull") }
    : null;
  const dir = locale === "he" ? "rtl" : "ltr";
  const hero = heroTitles(work);
  const parent = work.parentWorkId ? (lib.projection.works.find((w) => w.id === work.parentWorkId) ?? null) : null;
  const base = `/library/${workSlug(work)}`;

  // Tanach works can offer separate Perek / Possuk fields (once their labels are approved); they compose the same reference as the single box.
  const perekRaw = (first(sp.perek) ?? "").trim();
  const possukRaw = (first(sp.possuk) ?? "").trim();
  const composed = /^[0-9]{1,3}$/.test(perekRaw) ? (/^[0-9]{1,3}$/.test(possukRaw) ? `${perekRaw}:${possukRaw}` : perekRaw) : "";
  // Bavli Daf / Amud selectors compose the same reference too; a chosen Daf replaces what the address already held.
  const dafRaw = (first(sp.daf) ?? "").trim();
  const amudRaw = (first(sp.amud) ?? "").trim();
  const composedDaf = /^[0-9]{1,3}$/.test(dafRaw) ? `${dafRaw}${amudRaw === "a" || amudRaw === "b" ? amudRaw : ""}` : "";
  const refRaw = (composedDaf || (first(sp.ref) ?? "") || composed).slice(0, 40);
  const format = parseFormatFilter(first(sp.format));
  const lang = many(sp.lang).slice(0, 6);
  const ed = (first(sp.ed) ?? "").slice(0, 80);
  const sec = (first(sp.sec) ?? "").slice(0, 80);
  const entryNow = LIVE.structures.works[work.id] as { kind?: string; chapters?: number[] } | undefined;
  // Mishnah has the same two bounded levels as Tanach, offered only where the verified counts exist.
  const mishnahFields = work.category === "Mishnah" && entryNow?.kind === "chapter-mishnah" && Array.isArray(entryNow.chapters) && t.has("jumpMishnahOpt");
  const perekFields = (work.category === "Tanach" || mishnahFields) && work.scheme === "numeric" && !work.sections?.length && !work.subunits && t.has("jumpPerek") && t.has("jumpPossuk");
  const bavli = work.category !== "Mishnah" ? (LIVE.structures.works[work.id] as { kind?: string; first?: [number, string]; last?: [number, string] } | undefined) : undefined;
  const dafFields = bavli?.kind === "amud" && bavli.first && bavli.last && t.has("amudL") ? { first: bavli.first[0], last: bavli.last[0] } : null;
  const perekChapters = (perekFields || work.category === "Mishnah") && t.has("jumpPerek") && entryNow && entryNow.kind !== "amud" && entryNow.kind !== "sections" && Array.isArray(entryNow.chapters) ? entryNow.chapters.length : 0;
  const bavliPerakim = work.scheme === "bavli" ? perakimOf(PERAKIM, work.id) : null;
  const perekNow = /^[0-9]{1,3}/.test(refRaw) ? Number.parseInt(refRaw, 10) : null;
  // The Perek picker stays closed (compact); the chosen Perek is shown in its summary and highlighted inside it.
  const perekOpen = undefined;
  const state: LibraryState = { ref: refRaw || undefined, format, lang, ed: ed || undefined, sec: sec || undefined };

  // Bounded lists: ?n_<list>=2 shows two pages of that list, and so on. Other parameters are kept.
  const pagesOf = (key: string) => Math.min(60, Math.max(1, Math.floor(Number(first(sp[`n_${key}`])) || 1)));
  const hrefWith = (changes: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) for (const x of many(v)) p.append(k, x);
    for (const [k, v] of Object.entries(changes)) {
      p.delete(k);
      if (v !== undefined) p.set(k, v);
    }
    const s = p.toString();
    return `${base}${s ? `?${s}` : ""}`;
  };

  const view = buildWorkView(lib.projection, work, { ref: refRaw, format, lang, ed, sec }, LIVE.structures as unknown as Structures, lib.withdrawn, LIVE.chabad, PERAKIM);
  const req = view.request;
  // One label per reference (owner, 24 December): the Hebrew one in every language when it is known, never doubled with Latin.
  const refLine =
    req?.scheme === "bavli"
      ? { text: `דף ${dafDisplay(req.daf, req.amud).hebrew}`, short: dafDisplay(req.daf, req.amud).hebrew, hebrew: true }
      : req
        ? (() => {
            const plain = !req.section && req.portion === undefined ? numericRefLabel(work, req.parts) : null;
            if (plain) return { text: plain.hebrew, short: plain.hebrew, hebrew: true };
            const text = [req.section ? sectionLabel(locale, req.section, LIVE.labels) : null, req.parts.join(":"), req.portion ? `${t("portionW")} ${req.portion}` : null].filter(Boolean).join(" ");
            return { text, short: text, hebrew: false };
          })()
        : null;

  const unitSlug = (LIVE.structures.works[work.id] as { slug?: string } | undefined)?.slug ?? "";
  // The Shulchan Aruch family is entered by Siman.
  const simanWork = /^(Shulchan_Arukh|Tur|Arukh_HaShulchan|Mishnah_Berurah)/.test(unitSlug) && t.has("jumpTitleSiman");
  // A reference as shown: Hebrew letters where the unit is known, otherwise the plain key.
  const heRef = (key: string) =>
    work.scheme === "bavli" ? refLabel(key, "he", work.scheme) : /^\d+(:\d+)?$/.test(key) && !work.sections?.length && !work.subunits ? numericRefLabel(work, key.split(":").map(Number))?.hebrew ?? key : key;
  // Perakim or Simanim only when every entry in the group is exactly one; a mixed group keeps the general label.
  const partsLabel = (items: readonly Classified[]) => {
    const unit = simanWork ? "textSimanim" : work.category === "Tanach" || work.category === "Mishnah" ? "textPerakim" : null;
    const whole = items.every((i) => i.association.scope?.scheme === "numeric" && i.association.scope.from.length === 1);
    return unit && whole && t.has(unit) ? t(unit) : t("textParts");
  };

  // Halacha numbers are offered only where the verified structure counts them (two levels: Perek, then Halacha).
  const sectionEntry = view.section
    ? (LIVE.structures.works[work.id] as { sections?: Record<string, { levels?: number; chapters?: number[] }> } | undefined)?.sections?.[view.section]
    : undefined;
  const mishnayos = work.id === "W0189" ? lib.projection.works.filter((w) => w.category === "Mishnah") : [];
  const mishnah = mishnayos.find((w) => w.title === `Mishnah ${view.section}`);
  const mishnahEntry = mishnah ? (LIVE.structures.works[mishnah.id] as { chapters?: number[] } | undefined) : undefined;
  const halachos = !perekNow ? 0 : mishnahEntry ? (mishnahEntry.chapters?.[perekNow - 1] ?? 0) : sectionEntry?.levels === 2 ? (sectionEntry.chapters?.[perekNow - 1] ?? 0) : 0;
  // Sefer HaMitzvos numbers its sections by Shoresh or Mitzvah, not by Perek.
  const sectionUnit = /^(Shulchan_Arukh|Tur|Arukh_HaShulchan|Mishnah_Berurah)/.test((LIVE.structures.works[work.id] as { slug?: string } | undefined)?.slug ?? "") ? "jumpSiman" : work.id !== "W0188" ? "jumpPerek" : view.section === "Shorashim" ? "jumpShoresh" : "jumpMitzvah";
  // Each work's own words for its two levels: Siman and Se'if in the Shulchan Aruch family, Perek and Siman in Midrash Rabbah.
  const sectionSlug = (LIVE.structures.works[work.id] as { slug?: string } | undefined)?.slug ?? "";
  const siman = /^(Shulchan_Arukh|Tur|Arukh_HaShulchan|Mishnah_Berurah)/.test(sectionSlug);
  const unitKey = mishnahEntry ? "jumpMishnah" : siman ? "jumpSeif" : work.id === "W0197" ? "jumpSiman" : "jumpHalacha";
  const sectionGroupList = mishnayos.length
    ? SEDARIM.map(([latin, he]) => ({ key: `seder-${latin}`, he: `סדר ${he}`, latin: `Seder ${latin}`, sections: mishnayos.filter((w) => w.collection === latin).map((w) => w.title.replace(/^Mishnah /, "")) }))
    : Object.hasOwn(LIVE.groups, work.id) ? LIVE.groups[work.id] : [];
  const chip = (active: boolean) =>
    `inline-flex min-h-10 items-center rounded-full border px-3.5 text-[14.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${
      active ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#d9dee6] bg-white text-[#1b2430]"
    }`;
  // Languages sit in the same row as the formats, so all filtering is in one place.
  const langFilter = view.facets.length > 0 ? (
              <details className="relative w-fit open:basis-full" open={lang.length > 0}>
                <summary className={`${chip(lang.length > 0)} cursor-pointer list-none`}>
                  <bdi>{lang.length ? lang.map(languageName).join(" · ") : t("langAll")}</bdi>
                  <span aria-hidden="true" className="ms-2 text-[12px]">▾</span>
                </summary>
                <div className="mt-2 flex max-w-xl flex-wrap items-center gap-2 rounded-2xl border border-[#d9dee6] bg-white p-3 shadow-[0_6px_18px_rgba(14,36,69,.09)]" role="group" aria-label={t("langAll")}>
                  <Link href={`${base}${stateQuery(state, { lang: [] })}`} className={chip(lang.length === 0)}>
                    {t("langAll")}
                  </Link>
                  {view.facets.map((f) => (
                    <Link
                      key={f.code}
                      href={`${base}${stateQuery(state, {
                        lang: lang.includes(f.code) ? lang.filter((l) => l !== f.code) : [...lang, f.code],
                      })}`}
                      aria-current={lang.includes(f.code) ? "true" : undefined}
                      className={chip(lang.includes(f.code))}
                    >
                      <bdi>{languageName(f.code)}</bdi>
                    </Link>
                  ))}
                  {view.unknownPresent ? <p className="basis-full text-[13.5px] text-slate-600">{t("langNote")}</p> : null}
                </div>
              </details>
            ) : null;
  const filterChips = (
    <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={t("filters")}>
      {(
        [
          ["all", "fAll"],
          ["text", "fRead"],
          ["audio", "fListen"],
          ["video", "fWatch"],
        ] as const
      ).map(([value, label]) => {
        const count = view.formatCounts[value];
        const inner = (
          <>
            {value !== "all" ? <FormatIcon format={value} className="me-2 h-4 w-4" /> : null}
            {t(label)}
            <span className="ms-2 text-[13px] opacity-75">{count}</span>
          </>
        );
        // A format with nothing to show stays visible but cannot be chosen.
        return value !== "all" && count === 0 ? (
          <span
            key={value}
            aria-disabled="true"
            className="inline-flex min-h-11 cursor-not-allowed items-center rounded-full border border-[#e6e9ee] bg-[#f1f3f6] px-4 text-[14.5px] text-slate-400"
          >
            {inner}
          </span>
        ) : (
          <Link
            key={value}
            href={`${base}${stateQuery(state, { format: value })}`}
            aria-current={format === value ? "true" : undefined}
            className={chip(format === value)}
          >
            {inner}
          </Link>
        );
      })}
      {langFilter}
    </div>
  );
  // Parshiyos index of a Chumash (shown only once its heading wording is approved; until then the page is as before).
  const parshiyos = t.has("parshiyotH") ? parshiyosOf(work.id) : [];
  const parshaSel = findParsha(work.id, first(sp.parsha));
  const parshaItems: Classified[] = parshaSel
    ? view.ranked.filter((i) => i.association.relationship !== "work_landing" && !i.association.commentary && scopeWithinParsha(i.association.scope, parshaSel))
    : [];
  const parshaMefarshim = parshaSel
    ? lib.projection.resources.flatMap((r) =>
        r.associations
          .filter((a) => a.commentary?.baseWorkId === work.id && scopeWithinParsha(a.commentary.baseScope, parshaSel))
          .map((a): Classified => ({ resource: r, association: a, relevance: "related" })),
      )
    : [];
  const parshaCount = new Set([...parshaItems.map((i) => i.resource.id), ...parshaMefarshim.map((i) => i.resource.id)]).size;
  const unit = t(unitCopyKey(unitOf(work, view.request)));
  // A Direct link is an exact answer but never a counted catalogue resource: counts and chips use stored resources only.
  const exactCount = view.byRelevance.exact.length + (view.derived ? 1 : 0) + (view.derivedChabad ? 1 : 0);
  const showing = !["ambiguous-daf", "choose-section", "out-of-range"].includes(view.refStatus);

  const here = `/${locale}${base}${refRaw ? `?ref=${encodeURIComponent(refRaw)}` : ""}`;
  const signInHref = `/${locale}/login?next=${encodeURIComponent(here)}`;
  const bookmarkScope = showing ? refScopeFor(view.request) : null;
  const saveSlot = (resource: { id: string; title: string }) =>
    lc && saveLabels ? (
      <SaveControl variant="row" itemKey={resourceKey(resource.id)} initialSaved={lc.saved.has(resourceKey(resource.id))} signedIn={lc.signedIn} signInHref={signInHref} title={resource.title} labels={saveLabels} />
    ) : undefined;
  // ---- TL-UX-10: Main Text, Meforshim, Targumim, Additional Learning (empty sections omitted) ----
  // Every card appears exactly once. The role is the association's own, so a resource can be Meforshim here and Additional Learning elsewhere.
  type Entry = SectionEntry;
  const ranked = view.ranked;
  const sectionsOnPage = buildSections({
    ranked,
    mefarshim: view.mefarshim,
    commentaries: view.commentaries,
    viewedWorkId: work.id,
    order: orderRows,
    covers: (m) => scopeLabel(m.association.commentary!.baseScope, locale),
    relation: (m) => t(`rel.${m.covers}`, { unit }),
    directLink: view.derived !== null || view.derivedChabad !== null,
  });
  // Large sectioned works (Mishneh Torah): resources are filed under the Hilchos their own address names. With no Hilchos chosen the
  // lists show what is filed under none; choosing a Hilchos shows that Hilchos. Counts below come from the same rule, so every
  // resource is in exactly one place.
  const slugsAll = sectionSlugs(LIVE.structures.works[work.id] as never);
  const hier = !req ? slugsAll : null;
  const inScope = (url: string) => !hier || (view.section ? sectionOfUrl(url, hier) === view.section : sectionOfUrl(url, hier) === null);
  const hierCounts = new Map<string, number>();
  if (slugsAll) {
    const seen = new Set<string>();
    const all = sectionsOnPage.flatMap((x) => x.entries.map((e) => e.item.resource)).filter((r) => !seen.has(r.id) && seen.add(r.id));
    for (const [k, list] of bucketBySection(all, (r) => r.url, slugsAll).bySection) hierCounts.set(k, list.length);
  }
  const pageSections = hier
    ? sectionsOnPage
        .map((x) => ({ ...x, items: x.items.filter((i) => inScope(i.resource.url)), entries: x.entries.filter((e) => inScope(e.item.resource.url)) }))
        .filter((x) => x.entries.length > 0 || (x.role === "main" && (view.derived !== null || view.derivedChabad !== null)))
    : sectionsOnPage;
  const roleCount = (x: { items: Classified[] }) => x.items.length;
  const meforshimIndex = buildNameIndex(meforshimRegistry as unknown as MeforshimRegistry);
  const moreLink = (key: string, anchor: string, shown: number, total: number) =>
    total > shown ? (
      <p className="mt-3 flex flex-wrap items-center gap-3 text-[14px] text-slate-600">
        {t("showing", { shown, total })}
        <Link href={`${hrefWith({ [`n_${key}`]: String(pagesOf(key) + 1) })}#${anchor}`} scroll={false} className={chip(false)}>
          {t("more")}
        </Link>
      </p>
    ) : null;
  const page = <T,>(list: readonly T[], key: string) => bounded(list, PAGE, pagesOf(key));

  return (
    <div className="library-parchment pb-16">
      <section className="library-pattern border-b-2 border-[#c48f2a] py-2 text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-y-1 px-6 sm:px-10 lg:px-14">
          <div className="w-full min-w-0">
          {hero.kicker && locale !== "he" ? (
            <p className="text-center text-[12px] font-semibold text-[#e8cd8a]">
              <bdi lang="he" dir="rtl">{hero.kicker.he}</bdi>
              <span className="sr-only"> ({hero.kicker.en})</span>
            </p>
          ) : null}
          {/* The five Chumashim read "ספר בראשית" (owner, 25 December). */}
          <BannerTitle locale={locale} titles={[hero.primary, hero.secondary].map((v) => (v && work.collection === "Chumash" && /[\u0590-\u05FF]/.test(v) && !v.startsWith("ספר ") ? `ספר ${v}` : v))} />
          {refLine ? (
            <p className="text-center text-[16px] text-[#e8cd8a]">
              <bdi {...(refLine.hebrew ? { lang: "he", dir: "rtl" as const } : {})}>{refLine.text}</bdi>
            </p>
          ) : null}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
        {view.box ? (
          <form
            action={`/${locale}${base}`}
            method="get"
            className="mt-3 rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-3 shadow-[0_6px_18px_rgba(14,36,69,.09)] sm:p-4"
          >
            {format !== "all" ? <input type="hidden" name="format" value={format} /> : null}
            {view.section ? <input type="hidden" name="sec" value={view.section} /> : null}
            {lang.map((l) => (
              <input key={l} type="hidden" name="lang" value={l} />
            ))}
            {dafFields ? (
              <p id="ref-h" className="block text-[14px] font-semibold text-[#0e2445]">{t("jumpTitleBavli")}</p>
            ) : perekFields ? (
              <p id="ref-h" className="block text-[14px] font-semibold text-[#0e2445]">{mishnahFields ? t("jumpTitleMishnah") : t.has("jumpTitleTanach") ? t("jumpTitleTanach") : t("jumpT")}</p>
            ) : (
              <label htmlFor="ref" className="block text-[14px] font-semibold text-[#0e2445]">
                {simanWork ? t("jumpTitleSiman") : t("jumpT")}
              </label>
            )}
            <div className={`mt-2 flex gap-2 ${perekFields || dafFields ? "items-end" : ""}`} {...(perekFields || dafFields ? { role: "group", "aria-labelledby": "ref-h" } : {})}>
              {dafFields ? (
                <DafAmudFields
                  first={dafFields.first}
                  last={dafFields.last}
                  daf={req && req.scheme === "bavli" ? req.daf : view.ambiguousDaf ?? undefined}
                  amud={req && req.scheme === "bavli" ? req.amud : undefined}
                  dafLabel={t("dafL")}
                  amudLabel={t("amudL")}
                />
              ) : perekFields && entryNow && "chapters" in entryNow && Array.isArray(entryNow.chapters) ? (
                <PerekPossukFields
                  verses={entryNow.chapters}
                  perek={req && req.scheme === "numeric" ? req.parts[0] : undefined}
                  possuk={req && req.scheme === "numeric" ? req.parts[1] : undefined}
                  // Tanach: the two field names are Hebrew in every language (owner, 25 December).
                  perekLabel={work.category === "Tanach" ? "פרק" : t("jumpPerek")}
                  possukLabel={work.category === "Tanach" ? "פסוק" : mishnahFields ? t("jumpMishnahOpt") : t.has("jumpPossukOpt") ? t("jumpPossukOpt") : t("jumpPossuk")}
                />
              ) : perekFields ? (
                <>
                  <div className="flex-1">
                    <label htmlFor="perek" className="mb-1 block text-[13.5px] text-slate-700">{t("jumpPerek")}</label>
                    <input id="perek" name="perek" type="number" inputMode="numeric" min={1} max={150} {...(perekChapters > 1 ? { list: "perek-options" } : {})} defaultValue={req && req.scheme === "numeric" ? req.parts[0] : undefined} autoComplete="off" className="min-h-11 w-full rounded-full border border-[#d9dee6] px-4 text-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]" />
                                      {perekChapters > 1 ? (
                      <datalist id="perek-options">
                        {Array.from({ length: perekChapters }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={String(n)} label={locale === "he" ? toHebrewNumeral(n) : undefined} />
                        ))}
                      </datalist>
                    ) : null}
                  </div>
                  <div className="flex-1">
                    <label htmlFor="possuk" className="mb-1 block text-[13.5px] text-slate-700">{t.has("jumpPossukOpt") ? t("jumpPossukOpt") : t("jumpPossuk")}</label>
                    <input id="possuk" name="possuk" type="number" inputMode="numeric" min={1} max={176} defaultValue={req && req.scheme === "numeric" ? req.parts[1] : undefined} autoComplete="off" className="min-h-11 w-full rounded-full border border-[#d9dee6] px-4 text-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]" />
                  </div>
                </>
              ) : (
              <input
                id="ref"
                name="ref"
                type="text"
                maxLength={40}
                defaultValue={refRaw}
                placeholder={view.box === "bavli" ? t("jumpPh") : simanWork ? t("jumpPhSiman") : work.subunits === "portion" ? t("jumpPhPortion") : t("jumpPhNum")}
                autoComplete="off"
                className="min-h-11 w-full rounded-full border border-[#d9dee6] px-4 text-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
              />
              )}
              <button
                type="submit"
                className="min-h-11 shrink-0 rounded-full bg-[#1c4b8f] px-6 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
              >
                {t("jumpGo")}
              </button>
            </div>

            {perekChapters > 1 && !perekFields ? (
              <details className="mt-3 rounded-xl border border-[#e1e5ec] px-3 py-1.5" open={perekOpen || work.category === "Mishnah"}>
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-semibold text-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
                  <span>{t("jumpPerek")}</span>
                  <span className="text-[13px] font-normal text-slate-600">{perekNow !== null && perekNow >= 1 && perekNow <= perekChapters ? <><bdi className="font-semibold text-[#0e2445]">{toHebrewNumeral(perekNow)}</bdi>{" · "}</> : null}<bdi dir="rtl">{toHebrewNumeral(1)}–{toHebrewNumeral(perekChapters)}</bdi> <span aria-hidden="true">▾</span></span>
                </summary>
                <div dir={TORAH_ORDER_DIR} className="flex flex-wrap gap-2 pb-2 pt-1" role="group" aria-label={t("jumpPerek")}>
                  {Array.from({ length: perekChapters }, (_, i) => i + 1).map((n) => (
                    <Link key={n} href={`${base}${stateQuery(state, { ref: String(n) })}`} aria-current={perekNow === n ? "true" : undefined} className={`${chip(perekNow === n)} min-w-10 justify-center`}>
                      {toHebrewNumeral(n)}
                    </Link>
                  ))}
                </div>
              </details>
            ) : null}

            {bavliPerakim && bavliPerakim.length > 1 && t.has("jumpPerek") ? (
              <details className="mt-3 rounded-xl border border-[#e1e5ec] px-3 py-1.5">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-semibold text-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
                  <span>{t("jumpPerek")}</span>
                  <span className="text-[13px] font-normal text-slate-600">
                    {view.perek ? <><bdi className="font-semibold text-[#0e2445]">{toHebrewNumeral(view.perek.n)}</bdi>{" · "}<bdi dir="rtl">{view.perek.he}</bdi>{" · "}</> : null}<bdi dir="rtl">{toHebrewNumeral(1)}–{toHebrewNumeral(bavliPerakim.length)}</bdi> <span aria-hidden="true">▾</span>
                  </span>
                </summary>
                <div dir={TORAH_ORDER_DIR} className="flex flex-wrap gap-2 pb-2 pt-1" role="group" aria-label={t("jumpPerek")}>
                  {bavliPerakim.map((pk) => (
                    <Link
                      key={pk.n}
                      href={`${base}${stateQuery(state, { ref: dafKey(pk.from[0], pk.from[1]) })}`}
                      aria-current={view.perek?.n === pk.n ? "true" : undefined}
                      title={`${pk.he} · ${dafDisplay(pk.from[0], pk.from[1]).hebrew}–${dafDisplay(pk.to[0], pk.to[1]).hebrew}`}
                      className={`${chip(view.perek?.n === pk.n)} min-w-10 justify-center`}
                    >
                      {toHebrewNumeral(pk.n)}
                    </Link>
                  ))}
                </div>
              </details>
            ) : null}

            {view.refStatus === "ambiguous-daf" && view.ambiguousDaf ? (
              <div role="status" className="mt-4 rounded-xl border border-dashed border-[#7a5713] bg-[#fbf3df] p-4">
                <p className="font-semibold text-[#6b4c10]">{t("ambT")}</p>
                <p className="mt-1 text-[15px] text-[#6b4c10]">{t("ambB", { daf: view.ambiguousDaf })}</p>
                <div dir={TORAH_ORDER_DIR} className="mt-3 flex gap-2">
                  {(["a", "b"] as const).map((amud) => (
                    <Link
                      key={amud}
                      href={`${base}${stateQuery(state, { ref: dafKey(view.ambiguousDaf!, amud) })}`}
                      className="inline-flex min-h-11 items-center rounded-full border border-[#7a5713] bg-white px-5 font-semibold text-[#6b4c10] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                    >
                      <bdi dir="rtl">{dafDisplay(view.ambiguousDaf!, amud).hebrew}</bdi>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
            {view.refStatus === "perek-unavailable" ? (
              <p role="status" className="mt-3 text-[15px] text-[#6b4c10]">{t("perekNA")}</p>
            ) : null}
            {view.sections ? (
              <div className="mt-4" role="group" aria-label={t("secT")}>
                {view.refStatus === "choose-section" ? (
                  <div role="status" className="mb-3 rounded-xl border border-dashed border-[#7a5713] bg-[#fbf3df] p-4">
                    {view.sections.length > MANY ? null : <p className="font-semibold text-[#6b4c10]">{t("secT")}</p>}
                    <p className="mt-1 text-[15px] text-[#6b4c10]">{t("secB")}</p>
                  </div>
                ) : view.sections.length > MANY ? null : (
                  <p className="text-[14px] font-semibold text-[#0e2445]">{t("secT")}</p>
                )}
                {view.sections.length > MANY ? (
                  <SearchablePicker
                    dir={TORAH_ORDER_DIR}
                    label={t("secT")}
                    searchLabel={t("searchGo")}
                    items={sectionSets(view.sections, sectionGroupList).flatMap((set) => set.sections.map((s) => ({
                      href: `${base}${stateQuery(state, { sec: view.section === s ? undefined : s })}`,
                      label: sectionLabel(locale, s, LIVE.labels),
                      current: view.section === s,
                      count: hierCounts.get(s),
                      group: set.group ? sectionLabel(locale, set.group.key, { [set.group.key]: set.group }) : undefined,
                    })))}
                  />
                ) : (
                <div dir={TORAH_ORDER_DIR} className={sectionGroupList.length ? "grid items-start gap-x-3 lg:grid-cols-2" : ""}>
                {sectionSets(view.sections, sectionGroupList).map((set) => {
                  const total = set.sections.reduce((n, s) => n + (hierCounts.get(s) ?? 0), 0);
                  const chosenHere = view.section !== null && set.sections.includes(view.section);
                  const body = (
                    <div dir={TORAH_ORDER_DIR} className="mt-2 flex flex-wrap gap-2">
                      {set.sections.map((s) => (
                        <Link
                          key={s}
                          href={`${base}${stateQuery(state, { sec: view.section === s ? undefined : s })}`}
                          aria-current={view.section === s ? "true" : undefined}
                          className={chip(view.section === s)}
                        >
                          <bdi>{sectionLabel(locale, s, LIVE.labels)}</bdi>
                          {hierCounts.get(s) ? <span className="ms-2 text-[13px] opacity-75">{hierCounts.get(s)}</span> : null}
                        </Link>
                      ))}
                    </div>
                  );
                  return set.group ? (
                    <details key={set.group.key} dir={dir} open={chosenHere} className="mt-2 rounded-xl border border-[#e1e5ec] px-3 py-1.5">
                      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
                        <h3 id={headingId(set.group.key)} className="font-serif text-[17px] text-[#0e2445]">
                          <bdi>{sectionLabel(locale, set.group.key, { [set.group.key]: set.group })}</bdi>
                        </h3>
                        <span className="text-[13px] text-slate-600">{total > 0 ? total : null} <span aria-hidden="true">▾</span></span>
                      </summary>
                      <div className="pb-2">{body}</div>
                    </details>
                  ) : (
                    <div key="" dir={dir}>{body}</div>
                  );
                })}
                </div>
                )}
                {view.section && slugsAll && t.has("jumpPerek") ? (
                  <div className="mt-3" role="group" aria-label={t(sectionUnit)}>
                    {/* A Siman the source does not have (0) is not offered. */}
                    <SearchablePicker
                      grid
                      dir={TORAH_ORDER_DIR}
                      label={`${sectionLabel(locale, view.section, LIVE.labels)} · ${t(sectionUnit)}`}
                      searchLabel={t("searchGo")}
                      items={Array.from({ length: slugsAll.list.find((s) => s.key === view.section)?.chapters ?? 0 }, (_, i) => String(i + 1)).filter((n) => sectionEntry?.chapters?.[Number(n) - 1] !== 0).map((n) => ({ href: `${base}${stateQuery(state, { ref: n })}`, label: n, current: perekNow === Number(n) }))}
                    />
                  </div>
                ) : null}
                {halachos > 0 && t.has(unitKey) ? (
                  <div className="mt-3" role="group" aria-label={t(unitKey)}>
                    <SearchablePicker
                      grid
                      dir={TORAH_ORDER_DIR}
                      label={`${t(sectionUnit)} ${perekNow} · ${t(unitKey)}`}
                      searchLabel={t("searchGo")}
                      items={Array.from({ length: halachos }, (_, i) => `${perekNow}:${i + 1}`).map((ref) => ({ href: `${base}${stateQuery(state, { ref })}`, label: ref.split(":")[1], current: refRaw === ref }))}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
            {view.refStatus === "out-of-range" ? (
              <p role="status" className="mt-3 text-[15px] text-[#6b4c10]">{t("outRange")}</p>
            ) : null}
            {view.refStatus === "unreadable" ? (
              <p role="status" className="mt-3 text-[15px] text-[#6b4c10]">{t("badRef")}</p>
            ) : null}

            {req && view.box === "bavli" && refLine ? (
              <nav aria-label={t("seqL")} className="mt-3 flex w-fit items-center gap-2 rounded-full bg-[#eef1f6] p-1">
                {view.sequence.previous ? (
                  <Link
                    href={`${base}${stateQuery(state, { ref: view.sequence.previous })}`}
                    rel="prev"
                    aria-label={`${t("seqPrev")} ${refLabel(view.sequence.previous, locale, work.scheme)}`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#d9dee6] bg-white text-[20px] text-[#1c4b8f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                  >
                    <span aria-hidden="true" className="rtl:rotate-180">‹</span>
                  </Link>
                ) : (
                  <span aria-hidden="true" className="h-11 w-11" />
                )}
                <span className="min-w-28 px-2 text-center">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-600">{t("dafL")}</span>
                  <span className="block font-serif text-[17px] text-[#0e2445]">
                    <bdi {...(refLine.hebrew ? { lang: "he", dir: "rtl" as const } : {})}>{refLine.short}</bdi>
                  </span>
                </span>
                {view.sequence.next ? (
                  <Link
                    href={`${base}${stateQuery(state, { ref: view.sequence.next })}`}
                    rel="next"
                    aria-label={`${t("seqNext")} ${refLabel(view.sequence.next, locale, work.scheme)}`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#d9dee6] bg-white text-[20px] text-[#1c4b8f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                  >
                    <span aria-hidden="true" className="rtl:rotate-180">›</span>
                  </Link>
                ) : (
                  <span aria-hidden="true" className="h-11 w-11" />
                )}
              </nav>
            ) : req ? (
              <nav aria-label={t("seqL")} className="mt-3 flex flex-wrap items-center gap-2">
                {view.sequence.previous ? (
                  <Link href={`${base}${stateQuery(state, { ref: view.sequence.previous })}`} className={chip(false)} rel="prev">
                    <span aria-hidden="true" className="rtl:rotate-180">‹</span>&nbsp;{t("seqPrev")}&nbsp;<bdi>{heRef(view.sequence.previous)}</bdi>
                  </Link>
                ) : null}
                {view.sequence.next ? (
                  <Link href={`${base}${stateQuery(state, { ref: view.sequence.next })}`} className={chip(false)} rel="next">
                    {t("seqNext")}&nbsp;<bdi>{heRef(view.sequence.next)}</bdi>&nbsp;<span aria-hidden="true" className="rtl:rotate-180">›</span>
                  </Link>
                ) : null}
              </nav>
            ) : null}

            {view.available.previous || view.available.next ? (
              <p className="mt-3 flex flex-wrap items-center gap-2 text-[14.5px] text-slate-700">
                {t("availT")}
                {[view.available.previous, view.available.next].map((k) =>
                  k ? (
                    <Link key={k} href={`${base}${stateQuery(state, { ref: k })}`} className={chip(false)}>
                      <bdi>{heRef(k)}</bdi>
                    </Link>
                  ) : null,
                )}
              </p>
            ) : null}
            {showing && !(parshaSel && parshiyos.length > 0) ? filterChips : null}
          </form>
        ) : null}


        {parshiyos.length > 0 ? <ParshiyosIndex parshiyos={parshiyos} base={base} locale={locale} heading={t("parshiyotH")} selected={parshaSel?.slug ?? null} /> : null}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <BackLinks
            label="breadcrumb"
            className="min-w-0 max-w-full"
            items={[
              { href: "/library", label: t("crumbLib") },
              locale === "he"
                ? { href: `/library/subject/${subjectSlug(work.category)}`, label: libraryCategory("he", work.category) }
                : { href: `/library/subject/${subjectSlug(work.category)}`, hebrew: libraryCategory("he", work.category), label: libraryCategory(locale, work.category) },
              ...(parent ? [{ href: `/library/${workSlug(parent)}`, label: locale === "he" && parent.hebrewTitle ? parent.hebrewTitle : parent.title }] : []),
            ]}
          />

          {lc && saveLabels ? (
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              <SaveControl variant="bar" itemKey={workKey(work.id)} initialSaved={lc.saved.has(workKey(work.id))} signedIn={lc.signedIn} signInHref={signInHref} title={hero.primary} labels={saveLabels} />
              {bookmarkScope && lc.signedIn ? (
                <SaveControl variant="bar" kind="bookmark" itemKey={refKey(work.id, bookmarkScope)} initialSaved={lc.saved.has(refKey(work.id, bookmarkScope))} signedIn={lc.signedIn} signInHref={signInHref} title={hero.primary} labels={saveLabels} />
              ) : null}
            </div>
          ) : null}
        </div>

        {parshaSel && parshiyos.length > 0 ? (
          <section className="mt-8" aria-labelledby="parsha-view-h">
            <h2 id="parsha-view-h" dir={locale === "he" ? "rtl" : "ltr"} className="font-serif text-2xl text-[#0e2445]">
              <span lang="he">{parshaSel.hebrew}</span>
              {locale === "he" ? null : <> · <bdi>{parshaSel.latin}</bdi></>}
              <span className="ms-3 text-[16px] text-slate-600"><bdi dir="ltr">{parshaRange(parshaSel)}</bdi></span>
              <span className="ms-3 text-[16px] text-slate-600">· <bdi>{t("resCount", { count: parshaCount })}</bdi></span>
            </h2>
            <Link href={base} className="mt-3 inline-flex min-h-11 items-center rounded-full border border-[#0e2445] bg-white px-5 font-semibold text-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
              <span aria-hidden="true" className="me-2 rtl:rotate-180">‹</span>
              {t("parshaBack")}
            </Link>
            {parshaItems.length + parshaMefarshim.length === 0 ? (
              <p className="mt-4 text-slate-700">{t("parshaNone")}</p>
            ) : (
              <ul dir={TORAH_ORDER_DIR} className={`mt-3 ${rowsClass(parshaItems.length + parshaMefarshim.length)}`}>
                {orderRows(parshaItems).map((item) => (
                  <ResultCard saveSlot={saveSlot(item.resource)} work={work} locale={locale} compact key={item.resource.id} item={item} t={t} showBadge={false} blockedUntilEdition={view.blocked.has(item.resource.id)} />
                ))}
                {parshaMefarshim.map((item) => (
                  <ResultCard saveSlot={saveSlot(item.resource)} work={work} locale={locale} compact key={item.resource.id + item.association.workId} item={item} t={t} showBadge={false} kicker={item.association.commentary?.commentator} />
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {showing && !(parshaSel && parshiyos.length > 0) ? (
          <>
            {!view.box ? filterChips : null}


            {view.editionMatters ? (
              <div className="mt-3" role="group" aria-label={t("edT")}>
                {view.editions.length > 4 ? null : <p className="text-[14px] font-semibold text-[#0e2445]">{t("edT")}</p>}
                {view.editions.length > 4 ? (
                  <SearchablePicker
                    label={t("edT")}
                    searchLabel={t("searchGo")}
                    items={view.editions.map((e) => ({ href: `${base}${stateQuery(state, { ed: ed === e ? undefined : e })}`, label: e, current: ed === e }))}
                  />
                ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {view.editions.map((e) => (
                    <Link
                      key={e}
                      href={`${base}${stateQuery(state, { ed: ed === e ? undefined : e })}`}
                      aria-current={ed === e ? "true" : undefined}
                      className={chip(ed === e)}
                    >
                      <bdi>{e}</bdi>
                    </Link>
                  ))}
                </div>
                )}
                <p className="mt-2 text-[13.5px] text-slate-600">{t("edB")}</p>
              </div>
            ) : null}


            {req && exactCount === 0 ? (
              <div className="mt-8 rounded-2xl border border-dashed border-[#d9dee6] bg-white p-5">
                <h2 className="font-serif text-xl text-[#0e2445]">{t("noneT")}</h2>
                <p className="mt-1 text-slate-700">{t("noneB")}</p>
              </div>
            ) : null}

            {/* The section headers below are the navigation: each is a collapsed header with its count, so a second row of the same names is not repeated. */}

            {pageSections.map((x) => {
              // Progressive disclosure: the main text is open; the other sections open on request, when asked for by a link or
              // "Show more", or when they are the only section.
              const openRole = (role: string) =>
                role === "main" || pageSections.length === 1 || Object.keys(sp).some((k) => k === `n_${role}` || k.startsWith(`n_${role}-`)) ? true : undefined;
              // Meforshim in the traditional order for this subject; Targumim keep their own order. Same entries, only reordered.
              const roleEntries = (r: { role: string; entries: Entry[] }) =>
                r.role === "commentary" ? orderCommentary(r.entries, (e) => e.item.resource.title, work.category, orderTable) : r.entries;
              const card = (e: Entry) => {
                const item = e.item;
                const isFeatured = Boolean(req && view.featured?.item.resource.id === item.resource.id && x.role !== "commentary");
                return (
                  <ResultCard saveSlot={saveSlot(item.resource)} work={work} locale={locale} compact
                    key={item.resource.id + item.association.workId}
                    item={item}
                    t={t}
                    showBadge={false}
                    kicker={e.kicker}
                    covers={e.covers}
                    relation={e.relation}
                    featured={isFeatured}
                    featuredCaption={isFeatured ? `${t("best")}${view.featured!.reasons.includes("language") ? ` ${t("bestLang")}` : ""}` : undefined}
                    blockedUntilEdition={view.blocked.has(item.resource.id)}
                  />
                );
              };
              const byRelevance = req && (x.role === "main" || x.role === "additional");
              return (
                <details key={x.role} id={`sec-${x.role}`} open={openRole(x.role)} className="group mt-4 scroll-mt-20">
                  <summary dir={dir} className="flex min-h-11 cursor-pointer list-none items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
                    <SectionRule id={`sec-${x.role}-h`} title={t(ROLE_HEADING[x.role])} count={roleCount(x) > 0 ? t("resCount", { count: roleCount(x) }) : null} />
                    <span aria-hidden="true" className="text-[14px] text-slate-600 transition-transform group-open:rotate-180">▾</span>
                  </summary>
                  {byRelevance ? (
                    GROUPS.map((g) => {
                      // Pirush HaMishnayos: the chosen Masechta's own link comes first, not behind "Show more".
                      const chosen = work.id === "W0189" && view.section ? `Rambam on Mishnah ${view.section}` : null;
                      const fullList = orderRows(x.items.filter((i) => i.relevance === g.relevance)).sort((a, b) => Number(b.resource.title.startsWith(chosen ?? "\u0000")) - Number(a.resource.title.startsWith(chosen ?? "\u0000")));
                      const gk = `${x.role}-${g.relevance}`;
                      const { shown: list } = page(fullList, gk);
                      const direct = x.role === "main" && g.relevance === "exact" ? view.derived : null;
                      const chabad = x.role === "main" && g.relevance === "exact" ? view.derivedChabad : null;
                      if (list.length === 0 && !direct && !chabad) return null;
                      return (
                        <div key={g.relevance} className="mt-6" id={`g-${x.role}-${g.relevance}`}>
                          <h3 className="font-serif text-xl text-[#0e2445]">
                            {t(g.head)} {fullList.length > 0 ? <span className="text-[16px] text-slate-600">· {t("resCount", { count: fullList.length })}</span> : null}
                            {(chabad ? 1 : 0) + (direct ? 1 : 0) > 0 ? <span className="text-[14px] text-slate-600"> · {t("directCount", { count: (chabad ? 1 : 0) + (direct ? 1 : 0) })}</span> : null}
                          </h3>
                          <p className="mt-0.5 text-[14px] text-slate-600">{t(g.desc)}</p>
                          <ul dir={TORAH_ORDER_DIR} className={`mt-3 ${rowsClass(list.length + (chabad ? 1 : 0) + (direct ? 1 : 0))}`}>
                            {/* Chabad.org is the preferred provider, so its direct link leads; then the stored cards (Chabad.org before Sefaria), then the Sefaria direct link. */}
                            {chabad ? <ResultCard work={work} locale={locale} compact key={chabad.resource.id} item={chabad} t={t} showBadge={false} note={t("directLink")} /> : null}
                            {list.map((item) => card({ item }))}
                            {direct ? <ResultCard work={work} locale={locale} compact key={direct.resource.id} item={direct} t={t} showBadge={false} note={t("directLink")} /> : null}
                          </ul>
                          {moreLink(gk, `g-${x.role}-${g.relevance}`, list.length, fullList.length)}
                        </div>
                      );
                    })
                  ) : x.role === "commentary" ? (
                    <MeforshimList
                      locale={locale}
                      torahDir={TORAH_ORDER_DIR}
                      labels={CONTROL_LABELS[labelLocale(locale)]}
                      sections={groupMeforshim(x.entries, (e) => e.item.resource.title, work, meforshimRegistry as unknown as MeforshimRegistry, orderTable, meforshimIndex).map((s) => ({
                        key: s.key,
                        title: SECTION_LABELS[s.key][labelLocale(locale)],
                        groups: s.groups.map((g) => ({
                          id: g.id,
                          en: g.en,
                          he: g.he,
                          countLabel: t("resCount", { count: g.entries.length }),
                          links: g.entries.map((e) => {
                            const r = e.item.resource;
                            const full = locale === "he" && r.hebrewTitle ? r.hebrewTitle : r.title;
                            const label = locale === "he" ? (full.split(" על ").slice(1).join(" על ") || full) : (full.split(/ on | al | to /).slice(1).join(" on ") || full);
                            return { key: r.id + e.item.association.workId, url: r.url, label, provider: r.provider, save: saveSlot(r) };
                          }),
                        })),
                      }))}
                    />
                  ) : x.role === "targum" ? (
                    <>
                      <ul dir={TORAH_ORDER_DIR} className={`mt-3 ${rowsClass(page(roleEntries(x), x.role).shown.length)}`}>{page(roleEntries(x), x.role).shown.map(card)}</ul>
                      {moreLink(x.role, `sec-${x.role}`, page(roleEntries(x), x.role).shown.length, x.entries.length)}
                    </>
                  ) : (
                    sectionGroups(x.items, view.sections, view.section)
                      .flatMap((g) => {
                        const whole = x.role === "main" ? g.items.filter((i) => i.association.relationship === "work_landing") : [];
                        const rest = g.items.filter((i) => !whole.includes(i));
                        return whole.length && rest.length && t.has("textWhole")
                          ? [{ ...g, items: whole, part: "textWhole", suffix: "-whole" }, { ...g, items: rest, part: "textParts", suffix: "" }]
                          : [{ ...g, part: "", suffix: "" }];
                      })
                      .map((g, gi) => (
                      <div key={`${g.section ?? "whole"}${g.suffix}`} className={gi === 0 ? "" : "mt-4"}>
                        {g.part ? <h3 className={g.part === "textWhole" || (g.part === "textParts" && g.items.length > MANY) ? "sr-only" : "mt-2 text-[13.5px] font-semibold text-[#55657c]"}>{g.part === "textParts" ? partsLabel(g.items) : t(g.part)}</h3> : null}
                        {g.section ? <h3 className="mt-4 font-serif text-xl text-[#0e2445]"><bdi>{sectionLabel(locale, g.section, LIVE.labels)}</bdi></h3> : null}
                        {g.part === "textParts" && g.items.length > MANY ? (
                          <SearchablePicker
                            dir={TORAH_ORDER_DIR}
                            label={partsLabel(g.items)}
                            searchLabel={t("searchGo")}
                            items={orderRows(g.items).map((i) => ({ href: i.resource.url, label: i.resource.title, external: true }))}
                          />
                        ) : null}
                        <ul dir={TORAH_ORDER_DIR} className={`mt-3 ${rowsClass(page(orderRows(g.items), `${x.role}-${g.section ?? "whole"}${g.suffix}`).shown.length)}`}>{page(orderRows(g.items), `${x.role}-${g.section ?? "whole"}${g.suffix}`).shown.map((item) => card({ item }))}</ul>
                        {moreLink(`${x.role}-${g.section ?? "whole"}${g.suffix}`, `sec-${x.role}`, page(orderRows(g.items), `${x.role}-${g.section ?? "whole"}${g.suffix}`).shown.length, g.items.length)}
                      </div>
                    ))
                  )}
                </details>
              );
            })}
            <OpenOnHash />
          </>
        ) : null}

        <p className="mt-8 border-t border-[rgba(196,143,42,.42)] pt-5 text-[14px] text-slate-600">{t("disc")}</p>
      </div>
    </div>
  );
}
