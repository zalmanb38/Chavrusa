import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import ResultCard from "@/components/library/ResultCard";
import { Link } from "@/i18n/navigation";
import { libraryCategory, libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { findWork, loadLibrary, workSlug } from "@/lib/library/data";
import { languageName, numericRefLabel, sectionLabel, parseFormatFilter, stateQuery, subjectSlug, type LibraryState } from "@/lib/library/view";
import { Ornament } from "@/components/library/Ornament";
import BackLinks from "@/components/library/BackLinks";
import { ROWS } from "@/lib/library/grid";
import { orderChoices } from "@/lib/library/providers";
import type { Classified } from "@/lib/library/classify";
import ParshiyosIndex from "@/components/library/ParshiyosIndex";
import { findParsha, parshaRange, parshiyosOf, scopeWithinParsha } from "@/lib/library/parshiyos";
import { unitCopyKey, unitOf } from "@/lib/library/units";
import { FormatIcon } from "@/components/library/ResultCard";
import { dafKey } from "@/lib/library/reference";
import { buildWorkView } from "@/lib/library/workview";
import type { AssociationRole, Relevance } from "@/lib/library/types";
import { ROLE_HEADING, roleOf, splitByRole } from "@/lib/library/roles";
import { dafDisplay, heroTitles, safeDecode, refLabel, scopeLabel } from "@/lib/library/view";
import { pageMetadata } from "@/lib/seo";
import { getTranslations } from "next-intl/server";
import SaveControl from "@/components/learning/SaveControl";
import { refScopeFor, refKey, resourceKey, workKey } from "@/lib/learning-center/item-key";
import { learningLibraryContext } from "@/lib/learning-center/server";
import STRUCTURES from "@/content/library/structures.json";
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
  const transient = Boolean(ref || first(sp.format) || many(sp.lang).length || first(sp.ed));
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
  const hero = heroTitles(work);
  const parent = work.parentWorkId ? (lib.projection.works.find((w) => w.id === work.parentWorkId) ?? null) : null;
  const base = `/library/${workSlug(work)}`;

  // Tanach works can offer separate Perek / Possuk fields (once their labels are approved); they compose the same reference as the single box.
  const perekRaw = (first(sp.perek) ?? "").trim();
  const possukRaw = (first(sp.possuk) ?? "").trim();
  const composed = /^[0-9]{1,3}$/.test(perekRaw) ? (/^[0-9]{1,3}$/.test(possukRaw) ? `${perekRaw}:${possukRaw}` : perekRaw) : "";
  const refRaw = ((first(sp.ref) ?? "") || composed).slice(0, 40);
  const format = parseFormatFilter(first(sp.format));
  const lang = many(sp.lang).slice(0, 6);
  const ed = (first(sp.ed) ?? "").slice(0, 80);
  const sec = (first(sp.sec) ?? "").slice(0, 80);
  const perekFields = work.category === "Tanach" && work.scheme === "numeric" && !work.sections?.length && !work.subunits && t.has("jumpPerek") && t.has("jumpPossuk");
  const state: LibraryState = { ref: refRaw || undefined, format, lang, ed: ed || undefined, sec: sec || undefined };

  const view = buildWorkView(lib.projection, work, { ref: refRaw, format, lang, ed, sec }, STRUCTURES as unknown as Structures);
  const req = view.request;
  const refLine =
    req?.scheme === "bavli"
      ? locale === "he"
        ? { latin: `${t("dafL")} ${dafDisplay(req.daf, req.amud).hebrew}`, hebrew: null }
        : { latin: `${t("dafL")} ${dafDisplay(req.daf, req.amud).latin}`, hebrew: dafDisplay(req.daf, req.amud).hebrew }
      : req
        ? (() => {
            // A plain chapter/verse/siman request reads with its traditional unit words: Hebrew on Hebrew pages, transliterated elsewhere.
            const plain = !req.section && req.portion === undefined ? numericRefLabel(work, req.parts) : null;
            if (plain) return locale === "he" ? { latin: plain.hebrew, hebrew: null } : { latin: plain.latin, hebrew: plain.hebrew };
            return { latin: [req.section ? sectionLabel(locale, req.section) : null, req.parts.join(":"), req.portion ? `${t("portionW")} ${req.portion}` : null].filter(Boolean).join(" "), hebrew: null };
          })()
        : null;

  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center rounded-full border px-4 text-[14.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${
      active ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#d9dee6] bg-white text-[#1b2430]"
    }`;
  const filterChips = (
    <div className="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label={t("filters")}>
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
  const exactCount = view.byRelevance.exact.length + (view.derived ? 1 : 0);
  const showing = !["ambiguous-daf", "choose-section", "out-of-range"].includes(view.refStatus);

  const here = `/${locale}${base}${refRaw ? `?ref=${encodeURIComponent(refRaw)}` : ""}`;
  const signInHref = `/${locale}/login?next=${encodeURIComponent(here)}`;
  const bookmarkScope = showing ? refScopeFor(view.request) : null;
  const saveSlot = (resource: { id: string; title: string }) =>
    lc && saveLabels ? (
      <SaveControl variant="row" itemKey={resourceKey(resource.id)} initialSaved={lc.saved.has(resourceKey(resource.id))} signedIn={lc.signedIn} signInHref={signInHref} title={resource.title} labels={saveLabels} />
    ) : undefined;
  // ---- Sections: Main Text, Meforshim, Targumim, Additional Learning (empty ones omitted) ----
  type Entry = { item: Classified; kicker?: string; covers?: string; relation?: string; derived?: boolean };
  const stored = (entries: Entry[]) => entries.filter((e) => !e.derived).length;
  const ROLE_ORDER_VIEW: AssociationRole[] = ["main", "commentary", "targum", "additional"];
  const isFeatured = (e: Entry) => Boolean(req && !parshaSel && view.featured?.item.resource.id === e.item.resource.id);
  const card = (e: Entry) => (
    <ResultCard
      work={work}
      locale={locale}
      compact
      key={e.item.resource.id + e.item.association.workId}
      saveSlot={e.derived ? undefined : saveSlot(e.item.resource)}
      item={e.item}
      t={t}
      showBadge={false}
      kicker={e.kicker}
      covers={e.covers}
      relation={e.relation}
      featured={isFeatured(e)}
      featuredCaption={
        isFeatured(e)
          ? `${t("best")}${view.featured!.reasons.includes("language") ? ` ${t("bestLang")}` : ""}`
          : undefined
      }
      blockedUntilEdition={view.blocked.has(e.item.resource.id)}
    />
  );
  const list = (entries: Entry[], cap = Infinity) => (
    <>
      <ul dir="rtl" className={`mt-4 ${ROWS}`}>{entries.slice(0, cap).map(card)}</ul>
      {entries.length > cap ? (
        <details className="mt-3">
          <summary className={`${chip(false)} w-fit cursor-pointer list-none`}>
            {t("more")}
            <span className="ms-2 text-[13px] opacity-75">{entries.length - cap}</span>
          </summary>
          <ul dir="rtl" className={`mt-4 ${ROWS}`}>{entries.slice(cap).map(card)}</ul>
        </details>
      ) : null}
    </>
  );
  /** Main Text and Additional Learning keep the existing organization: relevance groups for a reference, the Sefer's own parts (e.g. Tanya's) otherwise. */
  const organised = (role: AssociationRole, entries: Entry[], level: 2 | 3) => {
    const H = (level === 2 ? "h3" : "h4") as "h3" | "h4";
    if (req && !parshaSel) {
      return GROUPS.map((g) => {
        const inGroup = entries.filter((e) => e.item.relevance === g.relevance);
        const part: Entry[] = [...inGroup.filter((e) => e.derived), ...orderRows(inGroup.filter((e) => !e.derived).map((e) => e.item)).map((item) => ({ item }))];
        if (part.length === 0) return null;
        return (
          <div key={g.relevance} className="mt-6">
            <H className="font-serif text-xl text-[#0e2445]">
              <span aria-hidden="true" className="me-3 inline-block rounded-full border border-[#d9dee6] bg-white px-3 py-0.5 align-middle font-sans text-[13px] font-medium">{t(g.badge)}</span>
              {t(g.head)} {part.some((e) => e.derived) && stored(part) === 0 ? null : <span className="text-[16px] text-slate-600">· {t("resCount", { count: stored(part) })}</span>}
            </H>
            <p className="mt-1 text-slate-700">{t(g.desc)}</p>
            {list(part)}
          </div>
        );
      });
    }
    if (view.sections && !view.section && !parshaSel) {
      return sectionGroups(entries.map((e) => e.item), view.sections, view.section).map((g, gi) => (
        <div key={g.section ?? "whole"} className={gi === 0 ? "" : "mt-6"}>
          {g.section ? <H className="mt-4 font-serif text-xl text-[#0e2445]"><bdi>{sectionLabel(locale, g.section)}</bdi></H> : null}
          {list(g.items.map((item) => ({ item })))}
        </div>
      ));
    }
    return list(entries);
  };
  function renderSections(groups: { role: AssociationRole; entries: Entry[] }[], level: 2 | 3) {
    const live = groups.filter((g) => g.entries.length > 0);
    const H = (level === 2 ? "h2" : "h3") as "h2" | "h3";
    const idp = parshaSel ? "p-" : "";
    return (
      <>
        {live.length > 1 ? (
          <nav aria-label={t("resCount", { count: live.reduce((n, g) => n + stored(g.entries), 0) })} className="mt-6 flex flex-wrap gap-2">
            {live.map((g) => (
              <a key={g.role} href={`#${idp}sec-${g.role}`} className={chip(false)}>
                {t(ROLE_HEADING[g.role])}
                {stored(g.entries) > 0 ? <span className="ms-2 text-[13px] opacity-75">{stored(g.entries)}</span> : null}
              </a>
            ))}
          </nav>
        ) : null}
        {live.map((g) => (
          <section key={g.role} id={`${idp}sec-${g.role}`} className="mt-9 scroll-mt-6" aria-labelledby={`${idp}sec-${g.role}-h`}>
            <H id={`${idp}sec-${g.role}-h`} className="font-serif text-2xl text-[#0e2445]">
              {t(ROLE_HEADING[g.role])} {stored(g.entries) > 0 ? <span className="text-[16px] text-slate-600">· {t("resCount", { count: stored(g.entries) })}</span> : null}
            </H>
            <Ornament variant="rule" className="mt-2" />
            {g.role === "commentary" ? list(g.entries, 8) : g.role === "targum" ? list(g.entries) : organised(g.role, g.entries, level)}
          </section>
        ))}
      </>
    );
  }
  function generalSections(): { role: AssociationRole; entries: Entry[] }[] {
    const wk = work!;
    const structured: Entry[] = view.mefarshim.map((m) => ({
      item: { resource: m.resource, association: m.association, relevance: "related" as Relevance },
      kicker: m.commentator,
      covers: scopeLabel(m.association.commentary!.baseScope, locale),
      relation: t(`rel.${m.covers}`, { unit }),
    }));
    const seen = new Set(structured.map((e) => e.item.resource.id));
    const independent: Entry[] = view.commentaries.flatMap((c) => c.items.map((item) => ({ item })));
    independent.forEach((e) => seen.add(e.item.resource.id));
    const byRole = new Map(splitByRole(view.ranked).map((s) => [s.role, s.items]));
    return ROLE_ORDER_VIEW.map((role) => {
      const items = byRole.get(role) ?? [];
      if (role === "commentary") {
        return { role, entries: [...structured, ...independent, ...orderRows(items.filter((i) => !seen.has(i.resource.id))).map((item) => ({ item }))] };
      }
      const base: Entry[] = role === "targum" ? orderRows(items).map((item) => ({ item })) : (req ? items : orderRows(items)).map((item) => ({ item }));
      if (role === "main" && view.derived && req && !view.ranked.some((i) => i.relevance === "exact" && i.resource.provider === view.derived!.provider) && (format === "all" || format === "text") && lang.length === 0) {
        const d = view.derived;
        const derivedItem: Classified = {
          relevance: "exact",
          association: { workId: wk.id, relationship: "text_reference", scope: d.scope, referenceLabel: d.key },
          resource: { id: `derived:${wk.id}:${d.key}`, url: d.url, title: `${wk.title} ${d.key}`, provider: d.provider, format: "text", language: null, associations: [], order: -1 },
        };
        return { role, entries: [{ item: derivedItem, derived: true }, ...base] };
      }
      return { role, entries: base };
    });
  }

  return (
    <div className="library-parchment pb-16">
      <section className="library-pattern pb-14 pt-10 text-white">
        <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
          {hero.kicker && locale !== "he" ? (
            <p className="text-center text-[13px] font-semibold uppercase tracking-[0.2em] text-[#e8cd8a]">
              <bdi>{hero.kicker.en}</bdi>
              {" · "}
              <bdi dir="rtl">{hero.kicker.he}</bdi>
            </p>
          ) : null}
          <div className="mt-2 flex flex-col items-center gap-y-1 text-center">
            <h1 className="font-serif text-6xl leading-tight sm:text-8xl" dir={locale === "he" ? "rtl" : "ltr"}>
              <bdi>{hero.primary}</bdi>
            </h1>
            {hero.secondary && locale !== "he" ? (
              <p className="text-[26px] text-[#e8cd8a]">
                <bdi>{hero.secondary}</bdi>
              </p>
            ) : null}
          </div>
          {refLine ? (
            <p className="mt-3 text-center text-[17px] text-[#e8cd8a]">
              <bdi>{refLine.latin}</bdi>
              {refLine.hebrew ? (
                <>
                  {" · "}
                  <bdi dir="rtl">{refLine.hebrew}</bdi>
                </>
              ) : null}
            </p>
          ) : null}
          <Ornament className="mt-5" />
          {lc && saveLabels ? (
            <div className="mt-5 flex flex-wrap items-start justify-center gap-3">
              <SaveControl variant="hero" itemKey={workKey(work.id)} initialSaved={lc.saved.has(workKey(work.id))} signedIn={lc.signedIn} signInHref={signInHref} title={hero.primary} labels={saveLabels} />
              {bookmarkScope ? (
                <SaveControl variant="hero" kind="bookmark" itemKey={refKey(work.id, bookmarkScope)} initialSaved={lc.saved.has(refKey(work.id, bookmarkScope))} signedIn={lc.signedIn} signInHref={signInHref} title={hero.primary} labels={saveLabels} />
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
        {view.box ? (
          <form
            action={`/${locale}${base}`}
            method="get"
            className="-mt-6 rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-4 shadow-[0_6px_18px_rgba(14,36,69,.09)]"
          >
            {format !== "all" ? <input type="hidden" name="format" value={format} /> : null}
            {view.section ? <input type="hidden" name="sec" value={view.section} /> : null}
            {lang.map((l) => (
              <input key={l} type="hidden" name="lang" value={l} />
            ))}
            {perekFields ? (
              <p id="ref-h" className="block text-[14px] font-semibold text-[#0e2445]">{t.has("jumpTitleTanach") ? t("jumpTitleTanach") : t("jumpT")}</p>
            ) : (
              <label htmlFor="ref" className="block text-[14px] font-semibold text-[#0e2445]">
                {t("jumpT")}
              </label>
            )}
            <div className={`mt-2 flex gap-2 ${perekFields ? "items-end" : ""}`} {...(perekFields ? { role: "group", "aria-labelledby": "ref-h" } : {})}>
              {perekFields ? (
                <>
                  <div className="flex-1">
                    <label htmlFor="perek" className="mb-1 block text-[13.5px] text-slate-700">{t("jumpPerek")}</label>
                    <input id="perek" name="perek" type="number" inputMode="numeric" min={1} max={150} defaultValue={req && req.scheme === "numeric" ? req.parts[0] : undefined} autoComplete="off" className="min-h-11 w-full rounded-full border border-[#d9dee6] px-4 text-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]" />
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
                placeholder={view.box === "bavli" ? t("jumpPh") : work.subunits === "portion" ? t("jumpPhPortion") : t("jumpPhNum")}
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

            {view.refStatus === "ambiguous-daf" && view.ambiguousDaf ? (
              <div role="status" className="mt-4 rounded-xl border border-dashed border-[#7a5713] bg-[#fbf3df] p-4">
                <p className="font-semibold text-[#6b4c10]">{t("ambT")}</p>
                <p className="mt-1 text-[15px] text-[#6b4c10]">{t("ambB", { daf: view.ambiguousDaf })}</p>
                <div className="mt-3 flex gap-2">
                  {(["a", "b"] as const).map((amud) => (
                    <Link
                      key={amud}
                      href={`${base}${stateQuery(state, { ref: dafKey(view.ambiguousDaf!, amud) })}`}
                      className="inline-flex min-h-11 items-center rounded-full border border-[#7a5713] bg-white px-5 font-semibold text-[#6b4c10] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                    >
                      {locale === "he" ? null : (
                        <>
                          <bdi>{dafDisplay(view.ambiguousDaf!, amud).latin}</bdi>
                          {" · "}
                        </>
                      )}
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
                    <p className="font-semibold text-[#6b4c10]">{t("secT")}</p>
                    <p className="mt-1 text-[15px] text-[#6b4c10]">{t("secB")}</p>
                  </div>
                ) : (
                  <p className="text-[14px] font-semibold text-[#0e2445]">{t("secT")}</p>
                )}
                <div dir="rtl" className="mt-2 flex flex-wrap gap-2">
                  {view.sections.map((s) => (
                    <Link
                      key={s}
                      href={`${base}${stateQuery(state, { sec: view.section === s ? undefined : s })}`}
                      aria-current={view.section === s ? "true" : undefined}
                      className={chip(view.section === s)}
                    >
                      <bdi>{sectionLabel(locale, s)}</bdi>
                    </Link>
                  ))}
                </div>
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
                    <bdi>{refLine.latin.replace(`${t("dafL")} `, "")}</bdi>
                    {refLine.hebrew ? (
                      <>
                        {" "}
                        <bdi dir="rtl">{refLine.hebrew}</bdi>
                      </>
                    ) : null}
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
                    <span aria-hidden="true" className="rtl:rotate-180">‹</span>&nbsp;{t("seqPrev")}&nbsp;<bdi>{refLabel(view.sequence.previous, locale, work.scheme)}</bdi>
                  </Link>
                ) : null}
                {view.sequence.next ? (
                  <Link href={`${base}${stateQuery(state, { ref: view.sequence.next })}`} className={chip(false)} rel="next">
                    {t("seqNext")}&nbsp;<bdi>{refLabel(view.sequence.next, locale, work.scheme)}</bdi>&nbsp;<span aria-hidden="true" className="rtl:rotate-180">›</span>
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
                      <bdi>{refLabel(k, locale, work.scheme)}</bdi>
                    </Link>
                  ) : null,
                )}
              </p>
            ) : null}
            {showing && !(parshaSel && parshiyos.length > 0) ? filterChips : null}
          </form>
        ) : null}

        <BackLinks
          label="breadcrumb"
          className={view.box ? "mt-4" : "mt-6"}
          items={[
            { href: "/library", label: t("crumbLib") },
            locale === "he"
              ? { href: `/library/subject/${subjectSlug(work.category)}`, label: libraryCategory("he", work.category) }
              : { href: `/library/subject/${subjectSlug(work.category)}`, hebrew: libraryCategory("he", work.category), label: libraryCategory(locale, work.category) },
            ...(parent ? [{ href: `/library/${workSlug(parent)}`, label: locale === "he" && parent.hebrewTitle ? parent.hebrewTitle : parent.title }] : []),
          ]}
        />

        {parshiyos.length > 0 ? <ParshiyosIndex parshiyos={parshiyos} base={base} locale={locale} heading={t("parshiyotH")} selected={parshaSel?.slug ?? null} /> : null}

        {parshaSel && parshiyos.length > 0 ? (
          <section className="mt-8" aria-labelledby="parsha-view-h">
            <h2 id="parsha-view-h" dir={locale === "he" ? "rtl" : "ltr"} className="font-serif text-2xl text-[#0e2445]">
              <span lang="he">{parshaSel.hebrew}</span>
              {locale === "he" ? null : <> · <bdi>{parshaSel.latin}</bdi></>}
              <span className="ms-3 text-[16px] text-slate-600"><bdi dir="ltr">{parshaRange(parshaSel)}</bdi></span>
              <span className="ms-3 text-[16px] text-slate-600">· <bdi>{t("resCount", { count: parshaCount })}</bdi></span>
            </h2>
            <Ornament variant="rule" className="mt-2" />
            <Link href={base} className="mt-3 inline-flex min-h-11 items-center rounded-full border border-[#0e2445] bg-white px-5 font-semibold text-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
              <span aria-hidden="true" className="me-2 rtl:rotate-180">‹</span>
              {t("parshaBack")}
            </Link>
            {parshaItems.length + parshaMefarshim.length === 0 ? (
              <p className="mt-4 text-slate-700">{t("parshaNone")}</p>
            ) : (
              renderSections(
                ROLE_ORDER_VIEW.map((role) => ({
                  role,
                  entries:
                    role === "commentary"
                      ? parshaMefarshim.map((item) => ({ item, kicker: item.association.commentary?.commentator }))
                      : orderRows(parshaItems.filter((i) => roleOf(i.resource, i.association) === role)).map((item) => ({ item })),
                })),
                3,
              )
            )}
          </section>
        ) : null}

        {showing && !(parshaSel && parshiyos.length > 0) ? (
          <>
            {!view.box ? filterChips : null}

            {view.facets.length > 0 ? (
              <details className="relative mt-3 w-fit" open={lang.length > 0}>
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
            ) : null}

            {view.editionMatters ? (
              <div className="mt-3" role="group" aria-label={t("edT")}>
                <p className="text-[14px] font-semibold text-[#0e2445]">{t("edT")}</p>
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
                <p className="mt-2 text-[13.5px] text-slate-600">{t("edB")}</p>
              </div>
            ) : null}


            {req && exactCount === 0 ? (
              <div className="mt-8 rounded-2xl border border-dashed border-[#d9dee6] bg-white p-5">
                <h2 className="font-serif text-xl text-[#0e2445]">{t("noneT")}</h2>
                <p className="mt-1 text-slate-700">{t("noneB")}</p>
              </div>
            ) : null}

            {renderSections(generalSections(), 2)}
          </>
        ) : null}

        <p className="mt-12 border-t border-[rgba(196,143,42,.42)] pt-5 text-[14px] text-slate-600">{t("disc")}</p>
      </div>
    </div>
  );
}
