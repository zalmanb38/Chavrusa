// TL-UX-07: subject and collection navigation, four-up and five-up rows, centred ornament, Parsha counts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const g = loadLib("grid");
const nav = loadLib("subjectnav");
const catalogue = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
const src = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("Nevi'im and Kesuvim: four per row from lg, phones one or two, a short row stays centred", () => {
  const c = g.fourUpRowClass();
  assert.ok(c.includes("flex-wrap") && c.includes("justify-center"));
  assert.ok(c.includes("[&>li]:lg:w-[calc((100%-3rem)/4)]"), "four columns at lg");
  assert.ok(/\[&>li\]:w-full/.test(c), "one column on phones");
  assert.ok(c.includes("[&>li]:min-[420px]:w-[calc((100%-1rem)/2)]"), "two columns from 420px");
});

test("Gemara and Mishnayos: compact cards, five per row on wide desktops, centred rows", () => {
  const c = g.fiveUpRowClass();
  assert.ok(c.includes("justify-center") && c.includes("flex-wrap"));
  assert.ok(c.includes("[&>li]:xl:w-[calc((100%-4rem)/5)]"));
  assert.ok(c.includes("[&>li]:lg:w-[calc((100%-3rem)/4)]") && c.includes("[&>li]:sm:w-[calc((100%-2rem)/3)]"));
  assert.ok(c.includes("[&>li]:w-[calc((100%-1rem)/2)]"), "two columns on phones");
});

test("compact rule: every Seder, and any collection of nine or more; Chumash-sized and Rebbe-sized collections keep arch cards", () => {
  assert.equal(nav.compactGroup("Gemara", 1), true);
  assert.equal(nav.compactGroup("Mishnah", 12), true);
  assert.equal(nav.compactGroup("Halacha", 9), true);
  assert.equal(nav.compactGroup("Halacha", 2), false);
  assert.equal(nav.compactGroup("Chabad Chassidus", 8), false);
  assert.equal(nav.compactGroup("Tanach", 5), false);
});

test("the seven Rebbeim are the Chabad Chassidus collections, in chronological catalogue order", () => {
  const works = catalogue.works.filter((w) => w.category === "Chabad Chassidus").sort((a, b) => a.order - b.order);
  const names = [...new Set(works.map((w) => w.collection))];
  assert.deepEqual(names, ["Alter Rebbe", "Mitteler Rebbe", "Tzemach Tzedek", "Rebbe Maharash", "Rebbe Rashab", "Frierdiker Rebbe", "The Rebbe"]);
  assert.ok(nav.PROMINENT_NAV_SUBJECTS.includes("Chabad Chassidus"));
});

test("Gemara and Mishnayos each have the six Sedarim, so quick Seder navigation has six stops", () => {
  for (const subject of ["Gemara", "Mishnah"]) {
    const names = new Set(catalogue.works.filter((w) => w.category === subject).map((w) => w.collection));
    assert.deepEqual([...names].sort(), ["Kodashim", "Moed", "Nashim", "Nezikin", "Taharos", "Zeraim"]);
  }
});

test("Bavli and Yerushalmi are told apart; the switch appears only when both exist", () => {
  const bavli = { title: "Talmud Bavli: Brachos", hebrewTitle: "תלמוד בבלי — ברכות" };
  const yer = { title: "Talmud Yerushalmi: Brachos", hebrewTitle: "תלמוד ירושלמי — ברכות" };
  assert.equal(nav.talmudKindOf(bavli), "bavli");
  assert.equal(nav.talmudKindOf(yer), "yerushalmi");
  assert.deepEqual(nav.talmudKindsIn([bavli, bavli]), ["bavli"]);
  assert.deepEqual(nav.talmudKindsIn([yer, bavli]), ["bavli", "yerushalmi"]);
  // The live catalogue may be Bavli only (as today) or gain Yerushalmi later: either way the result must be a valid, Bavli-first
  // list, and a switch (two kinds) is offered exactly when a Yerushalmi Sefer is catalogued.
  const gemara = catalogue.works.filter((w) => w.category === "Gemara");
  const kinds = nav.talmudKindsIn(gemara);
  assert.ok(kinds.length >= 1 && kinds[0] === "bavli", "Bavli always leads");
  assert.deepEqual(kinds, gemara.some((w) => nav.talmudKindOf(w) === "yerushalmi") ? ["bavli", "yerushalmi"] : ["bavli"]);
  assert.equal(kinds.length > 1, gemara.some((w) => nav.talmudKindOf(w) === "yerushalmi"), "the switch appears only with a Yerushalmi Sefer");
  // Both scenarios, on synthetic expansions of the catalogue.
  assert.deepEqual(nav.talmudKindsIn([bavli, bavli, { title: "Rashi on Brachos", hebrewTitle: "רש״י על ברכות" }]), ["bavli"], "Bavli-only scenario, no switch");
  const withYer = [...gemara, { title: "Talmud Yerushalmi: Brachos", hebrewTitle: "תלמוד ירושלמי — ברכות" }];
  assert.deepEqual(nav.talmudKindsIn(withYer), ["bavli", "yerushalmi"], "combined Bavli and Yerushalmi scenario");
});

test("bilingual collection labels split Hebrew first", () => {
  assert.deepEqual(nav.splitLabel("סדר זרעים — Seder Zeraim"), { hebrew: "סדר זרעים", latin: "Seder Zeraim" });
  assert.deepEqual(nav.splitLabel("סדר זרעים"), { hebrew: "סדר זרעים", latin: null });
});

test("the section divider puts its diamond between two lines, equal on both sides", () => {
  const o = src("src/components/library/Ornament.tsx");
  const rule = o.slice(o.indexOf('variant === "rule"'), o.indexOf("return (", o.indexOf('variant === "rule"') + 40) + 400);
  const lines = [...rule.matchAll(/h-px flex-1/g)].length;
  assert.equal(lines, 2, "a line on each side");
  assert.ok(rule.indexOf("h-px flex-1") < rule.indexOf("rotate-45"), "line, then the diamond");
  assert.ok(rule.lastIndexOf("h-px flex-1") > rule.indexOf("rotate-45"), "then a line again");
});

test("the Sefer page: Perek / Possuk fields use the approved wording; Parsha counts come from the Parsha's own resources", () => {
  const p = src("src/app/[locale]/library/[work]/page.tsx");
  assert.match(p, /t\.has\("jumpPerek"\) && t\.has\("jumpPossuk"\)/);
  assert.match(p, /const parshaCount = new Set\(\[\.\.\.parshaItems\.map/);
  assert.match(p, /resCount", \{ count: parshaCount \}/);
  assert.match(p, /showing && !\(parshaSel && parshiyos\.length > 0\) \? filterChips : null/, "format chips are not shown over a Parsha list they do not filter");
  const copy = JSON.parse(src("src/content/library/draft-copy.json"));
  const want = {
    en: ["Perek", "Possuk", "Possuk (optional)", "Go to a Perek and Possuk", "No learning resources are listed for this Parsha yet."],
    he: ["פרק", "פסוק", "פסוק (לא חובה)", "מעבר לפרק ולפסוק", "עדיין לא רשומים מקורות לימוד לפרשה זו."],
    fr: ["Perek", "Pasouk", "Pasouk (facultatif)", "Aller à un perek et un pasouk", "Aucune ressource d’étude n’est encore répertoriée pour cette Parasha."],
    es: ["Perek", "Pasuk", "Pasuk (opcional)", "Ir a un perek y un pasuk", "Todavía no hay recursos de estudio listados para esta Parashá."],
  };
  for (const l of Object.keys(want)) {
    const L = copy[l].Library;
    assert.deepEqual([L.jumpPerek, L.jumpPossuk, L.jumpPossukOpt, L.jumpTitleTanach, L.parshaNone], want[l], `approved wording live in ${l}`);
  }
});

test("the reference box is followed directly by Library and subject navigation", () => {
  const p = src("src/app/[locale]/library/[work]/page.tsx");
  const form = p.indexOf("</form>\n        ) : null}\n");
  const crumb = p.indexOf("<BackLinks");
  assert.ok(form > 0 && crumb > form && crumb - form < 200, "back links immediately after the reference box");
  assert.equal((p.match(/<BackLinks/g) ?? []).length, 1, "one set of back links, no duplicate breadcrumb in the hero");
  assert.ok(!p.includes('<nav aria-label="breadcrumb"'), "no small text breadcrumb left");
});

test("signed-in navigation order: Browse, Requests, Torah Library, My Profile, FAQ, then admin", () => {
  const nav = src("src/components/NavBar.tsx");
  const block = nav.slice(nav.indexOf("const links"), nav.indexOf("    : [", nav.indexOf("const links")));
  const order = ["/browse", "/requests", "...libraryLink", "/profile", "/#faq", "/admin"].map((k) => block.indexOf(k));
  assert.ok(order.every((i) => i > 0), "all entries present");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "in the requested order");
});
