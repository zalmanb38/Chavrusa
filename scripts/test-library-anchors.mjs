// TL-UX-08: same-page section anchors, back links under the search/reference controls, scaling to a very large catalogue.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const nav = loadLib("subjectnav");
const view = loadLib("view");
const catalogue = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
const src = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const subject = src("src/app/[locale]/library/subject/[slug]/page.tsx");

function groupsOf(works) {
  return view.groupByCollection(works).filter((g) => g.collection).map((g) => ({ collection: g.collection, count: g.works.length }));
}

test("every subject with collections gets one unique, stable anchor per collection, derived from the collection name", () => {
  const cats = [...new Set(catalogue.works.map((w) => w.category))];
  let multi = 0;
  for (const c of cats) {
    const works = catalogue.works.filter((w) => w.category === c);
    const groups = groupsOf(works);
    if (groups.length < 2) continue;
    multi++;
    const plan = nav.planSections(groups, view.subjectSlug);
    assert.equal(plan.length, groups.length, `${c}: a section for every collection`);
    assert.equal(new Set(plan.map((p) => p.anchor)).size, plan.length, `${c}: anchors unique`);
    for (const p of plan) assert.match(p.anchor, /^[a-z0-9][a-z0-9-]*$/, `${c}: ${p.anchor} is URL-safe`);
    assert.deepEqual(plan.map((p) => p.anchor), nav.planSections(groups, view.subjectSlug).map((p) => p.anchor), "stable between calls");
  }
  assert.ok(multi >= 5, "Tanach, Mishnah, Gemara, Halacha and Chabad Chassidus are all covered");
  const tanach = nav.planSections(groupsOf(catalogue.works.filter((w) => w.category === "Tanach")), view.subjectSlug).map((p) => p.anchor);
  assert.deepEqual(tanach, ["chumash", "neviim", "kesuvim"], "shareable Tanach anchors");
});

test("Halacha collections read in a traditional learning order, not catalogue-addition order (master audit item 19)", () => {
  const halacha = catalogue.works.filter((w) => w.category === "Halacha");
  const names = groupsOf(halacha).map((g) => g.collection);
  assert.deepEqual(names, ["Codes", "Mitzvos", "Alter Rebbe", "Tzemach Tzedek", "Rebbe Rashab", "Practical Halacha"]);
});

test("Chabad Chassidus collections are already the seven Rebbeim in chronological order; groupByCollection leaves them as catalogued", () => {
  const chabad = catalogue.works.filter((w) => w.category === "Chabad Chassidus");
  const names = groupsOf(chabad).map((g) => g.collection);
  assert.deepEqual(names, ["Alter Rebbe", "Mitteler Rebbe", "Tzemach Tzedek", "Rebbe Maharash", "Rebbe Rashab", "Frierdiker Rebbe", "The Rebbe"]);
});

test("an anchor is only ever planned for a section that renders; huge collections are capped, never dropped", () => {
  // 40 collections x 250 Sefarim = 10,000 Sefarim.
  const groups = Array.from({ length: 40 }, (_, i) => ({ collection: `Collection ${i + 1}`, count: 250 }));
  const plan = nav.planSections(groups, view.subjectSlug);
  assert.equal(plan.length, 40);
  for (const p of plan) {
    assert.ok(p.shown >= 1 && p.shown <= nav.SECTION_PAGE_WHEN_MANY, "many collections: small pages");
    assert.equal(p.truncated, true);
  }
  const rendered = plan.reduce((n, p) => n + p.shown, 0);
  assert.ok(rendered <= 40 * 12, "the page stays light however large the catalogue");
  // A single subject of 5,000 Sefarim in 6 collections.
  const six = nav.planSections(Array.from({ length: 6 }, (_, i) => ({ collection: `Seder ${i + 1}`, count: 800 })), view.subjectSlug);
  assert.ok(six.every((p) => p.shown === nav.SECTION_PAGE && p.truncated));
  // Empty collections never get an anchor.
  assert.equal(nav.planSections([{ collection: "Empty", count: 0 }, { collection: "Full", count: 3 }], view.subjectSlug).length, 1);
});

test("anchors never collide with each other or with ids the page already uses", () => {
  const plan = nav.planSections([{ collection: "Main", count: 1 }, { collection: "Top", count: 1 }, { collection: "Moed", count: 1 }, { collection: "moed", count: 1 }], view.subjectSlug);
  const ids = plan.map((p) => p.anchor);
  assert.equal(new Set(ids).size, 4);
  assert.ok(!ids.includes("main") && !ids.includes("top"), "reserved ids are never reused");
});

test("the subject page: chips are in-page anchors, sections carry the anchors, and nothing reloads", () => {
  assert.match(src("src/components/library/SectionNavBar.tsx"), /<a href=\{`#\$\{it\.anchor\}`\}/, "the section bar entries are plain in-page anchors");
  assert.match(subject, /<SectionNavBar/, "the subject page uses the section navigation bar");
  assert.match(subject, /id=\{g\.collection \? planOf\.get\(g\.collection\)\?\.anchor : undefined\}/, "each collection section carries its anchor");
  assert.match(subject, /scroll-mt-24/, "sections stop below the sticky header");
  assert.match(subject, /anchorMode\s+\? navGroups\.map/, "all collections render, none are hidden");
  assert.match(subject, /anchorMode && g\.collection && planOf\.get\(g\.collection\)\?\.truncated/, "a capped section offers its own paged view");
  assert.match(subject, /colSel \? \(\s*<p className="mt-3">/, "the All link appears only on a scoped view");
  // Bavli / Yerushalmi remains a real filter.
  assert.match(subject, /\?talmud=\$\{talmudParam\(/);
  assert.match(subject, /selectTalmudKind\(talmudKinds, first\(sp\.talmud\)\)/);
  assert.match(src("src/lib/library/subjectnav.ts"), /"yerushalmi" \|\| k === "ketanos"/);
});

test("smooth scrolling is only for visitors who have not asked for reduced motion, and only on pages with section anchors", () => {
  const css = src("src/app/[locale]/globals.css");
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*html:has\(\[data-anchor-nav\]\) \{\s*scroll-behavior: smooth;/);
  assert.match(subject, /data-anchor-nav/);
  assert.equal((css.match(/scroll-behavior/g) ?? []).length, 1, "no unconditional smooth scrolling anywhere");
});

test("subject pages: the return link sits at the upper start of the banner; no tiny duplicate breadcrumb", () => {
  // Owner, 22 December: Torah Library back navigation consistently at the upper left (upper right in Hebrew).
  const back = subject.indexOf("<BackLinks");
  assert.ok(back > 0 && back < subject.indexOf("<BannerTitle"));
  assert.match(subject.slice(back - 200, back), /flex-wrap items-center justify-between/, "a flex row, so the link never covers the title");
  assert.ok(!subject.includes('<nav aria-label="breadcrumb" className="text-[14px]'));
  const comp = src("src/components/library/BackLinks.tsx");
  assert.match(comp, /min-h-11/, "touch-sized");
  assert.match(comp, /rtl:hidden/, "chevron flips in Hebrew");
});

test("pagination: every Sefer in a very large collection is reachable, one page of cards at a time (no 500 ceiling)", () => {
  const browse = loadLib("browse");
  const works = Array.from({ length: 1234 }, (_, i) => ({ id: "W" + i }));
  const seen = new Set();
  let pages = 0;
  for (let p = 1; ; p++) {
    const pg = browse.paginate(works, p, nav.SECTION_PAGE);
    assert.ok(pg.items.length <= nav.SECTION_PAGE, "never more than one page of cards");
    pg.items.forEach((w) => seen.add(w.id));
    pages = pg.pages;
    if (p >= pg.pages) break;
  }
  assert.equal(pages, Math.ceil(1234 / 60));
  assert.equal(seen.size, 1234, "all 1,234 works are reachable, including those beyond 500");
  const last = browse.paginate(works, 9999, 60);
  assert.equal(last.page, last.pages, "an out-of-range page clamps to the last page");
  assert.ok(!/Math\.min\([^)]*500\)/.test(subject), "no 500-item ceiling in the subject page");
  assert.ok(!subject.includes("limit + PAGE"), "no cumulative 'show more' that can stall");
  assert.match(subject, /paginate\(scoped, Number\(first\(sp\.page\)\) \|\| 1, PAGE\)/);
  assert.match(subject, /aria-current=\{n === pg\.page \? "page" : undefined\}/);
});

test("the Sefer page offers Torah Library and the subject (and parent Sefer) as visible links under the reference controls", () => {
  const w = src("src/app/[locale]/library/[work]/page.tsx");
  assert.match(w, /\{ href: "\/library", label: t\("crumbLib"\) \}/);
  assert.match(w, /href: `\/library\/subject\/\$\{subjectSlug\(work\.category\)\}`/);
  assert.match(w, /parent \? \[\{ href: `\/library\/\$\{workSlug\(parent\)\}`/);
});
