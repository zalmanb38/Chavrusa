// TL-UX-07: subject and collection navigation, four-up and five-up rows, centred ornament, Parsha counts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const g = loadLib("grid");
const nav = loadLib("subjectnav");
const view = loadLib("view");
const catalogue = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
const src = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("Nevi'im and Kesuvim: four per row from lg, phones one or two, a short row stays centred", () => {
  const c = g.fourUpRowClass();
  assert.ok(c.includes("flex-wrap") && c.includes("justify-center"));
  assert.ok(c.includes("[&>li]:lg:w-[calc((100%-3rem)/4)]"), "four columns at lg");
  assert.ok(/\[&>li\]:w-full/.test(c), "one column on phones");
  assert.ok(c.includes("[&>li]:min-[420px]:w-[calc((100%-1rem)/2)]"), "two columns from 420px");
});

test("Gemara and Mishnayos: compact cards, five per row on wide desktops, short rows start on the reading side", () => {
  const c = g.fiveUpRowClass();
  assert.ok(c.includes("justify-start") && c.includes("flex-wrap"));
  assert.ok(c.includes("[&>li]:lg:w-[calc((100%-4rem)/5)]"), "five per row on wide desktops");
  assert.ok(c.includes("[&>li]:md:w-[calc((100%-3rem)/4)]") && c.includes("[&>li]:sm:w-[calc((100%-2rem)/3)]"));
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
    const sedarim = ["Kodashim", "Moed", "Nashim", "Nezikin", "Taharos", "Zeraim"];
    const allowed = subject === "Gemara" && names.has(nav.KETANOS_COLLECTION) ? [...sedarim, nav.KETANOS_COLLECTION].sort() : sedarim;
    assert.deepEqual([...names].sort(), allowed);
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
  assert.deepEqual(kinds.filter((k) => k !== "ketanos"), gemara.some((w) => nav.talmudKindOf(w) === "yerushalmi") ? ["bavli", "yerushalmi"] : ["bavli"]);
  assert.equal(kinds.includes("ketanos"), gemara.some((w) => w.collection === nav.KETANOS_COLLECTION));
  assert.equal(kinds.length > 1, gemara.some((w) => nav.talmudKindOf(w) !== "bavli"), "the switch appears only with a distinct kind");
  // Both scenarios, on synthetic expansions of the catalogue.
  assert.deepEqual(nav.talmudKindsIn([bavli, bavli, { title: "Rashi on Brachos", hebrewTitle: "רש״י על ברכות" }]), ["bavli"], "Bavli-only scenario, no switch");
  const withYer = [...gemara, { title: "Talmud Yerushalmi: Brachos", hebrewTitle: "תלמוד ירושלמי — ברכות" }];
  assert.deepEqual(nav.talmudKindsIn(withYer).filter((k) => k !== "ketanos"), ["bavli", "yerushalmi"], "combined Bavli and Yerushalmi scenario");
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
    fr: ["Perek", "Possuk", "Possuk (facultatif)", "Aller à un Perek et un Possuk", "Aucune ressource d’étude n’est encore répertoriée pour cette Parasha."],
    es: ["Perek", "Possuk", "Possuk (opcional)", "Ir a un Perek y un Possuk", "Todavía no hay recursos de estudio listados para esta Parashá."],
  };
  for (const l of Object.keys(want)) {
    const L = copy[l].Library;
    assert.deepEqual([L.jumpPerek, L.jumpPossuk, L.jumpPossukOpt, L.jumpTitleTanach, L.parshaNone], want[l], `approved wording live in ${l}`);
  }
});

test("Library and subject navigation sits outside the header, just above the results", () => {
  // Design review, 25 December (replaces 24 December): choosers first, then the way back, then the text.
  const p = src("src/app/[locale]/library/[work]/page.tsx");
  const crumb = p.indexOf("<BackLinks");
  assert.ok(crumb > p.indexOf("</section>", p.indexOf("<BannerTitle")), "outside the blue header");
  assert.ok(crumb > p.indexOf("<ParshiyosIndex") && crumb < p.indexOf("parshaSel && parshiyos.length > 0 ? (", crumb), "after the choosers, before the results");
  assert.equal((p.match(/<BackLinks/g) ?? []).length, 1, "one set of back links, no duplicate");
  assert.ok(!p.includes('<nav aria-label="breadcrumb"'), "no small text breadcrumb left");
});

test("signed-in navigation order: Browse, Requests, Torah Library, My Profile, FAQ, then admin", () => {
  // The header is prepared by NavBar (words) and ordered by SessionNav (who is signed in).
  const nav = src("src/components/NavBar.tsx");
  const head = nav.indexOf("memberHead={[");
  const tail = nav.indexOf("memberTail={[");
  const inHead = ["/browse", "/requests"].map((k) => nav.indexOf(`"${k}"`, head));
  const inTail = ["/profile", "/#faq"].map((k) => nav.indexOf(`"${k}"`, tail));
  assert.ok([...inHead, ...inTail].every((i) => i > 0), "all entries present");
  assert.deepEqual([...inHead], [...inHead].sort((x, y) => x - y), "Browse before Requests");
  assert.deepEqual([...inTail], [...inTail].sort((x, y) => x - y), "My Profile before FAQ");
  const session = src("src/components/SessionNav.tsx");
  const block = session.slice(session.indexOf("const links"), session.indexOf("    : anonLinks"));
  const order = ["memberHead", "libraryLink", "learningLink", "aiLink", "memberTail", "adminLink"].map((k) => block.indexOf(k));
  assert.ok(order.every((i) => i > 0), "all groups present");
  assert.deepEqual([...order].sort((x, y) => x - y), order, "in the requested order");
});



test("Tosefta uses six Sedarim and Ketanos is a distinct kind, with safe URL fallback", () => {
  const tos = catalogue.works.filter((w) => w.category === "Tosefta");
  if (tos.length) assert.deepEqual([...new Set(tos.map((w) => w.collection))].sort(), ["Kodashim", "Moed", "Nashim", "Nezikin", "Taharos", "Zeraim"]);
  assert.equal(nav.compactGroup("Tosefta", 1), true);
  const bavli = { title: "Talmud Bavli: Brachos" };
  const yer = { title: "Talmud Yerushalmi: Brachos" };
  const ketanos = { title: "Avot DeRabbi Natan", collection: nav.KETANOS_COLLECTION };
  assert.equal(nav.talmudKindOf(ketanos), "ketanos");
  assert.deepEqual(nav.talmudKindsIn([ketanos,bavli,yer]), ["bavli","yerushalmi","ketanos"]);
  assert.equal(nav.selectTalmudKind(["bavli","yerushalmi"],"ketanos"), "bavli");
  assert.equal(nav.selectTalmudKind(["bavli","ketanos"],"yerushalmi"), "bavli");
  assert.equal(nav.selectTalmudKind(["bavli","ketanos"],"ketanos"), "ketanos");
  assert.equal(nav.selectTalmudKind(["bavli"],"ketanos"), null);
  assert.equal(nav.selectTalmudKind([],undefined), null);
  assert.equal(nav.talmudParam("bavli"), "");
  assert.equal(nav.talmudParam("yerushalmi"), "yerushalmi");
  assert.equal(nav.talmudParam("ketanos"), "ketanos");
});
test("approved Tefillah and Tosefta order and multilingual labels", () => {
  const order = view.SUBJECT_ORDER;
  assert.equal(order.indexOf("Tosefta"), order.indexOf("Mishnah")+1);
  assert.equal(order.indexOf("Tefillah"), order.indexOf("Mussar and Hashkafa")+1);
  const tf = catalogue.works.filter((w) => w.category === "Tefillah");
  const ok = ["Chabad Tefillah","Haggados","Machzorim","Other Tefillos","Piyutim","Selichos","Siddurim"];
  assert.deepEqual([...new Set(tf.map((w) => w.collection))].sort(),ok);
  const copy = JSON.parse(src("src/content/library/draft-copy.json"));
  const expected = {
  "en": {
    "cat": {
      "Tefillah": "Tefillah (Prayer)",
      "Tosefta": "Tosefta"
    },
    "coll": {
      "Siddurim": "סידורים — Siddurim",
      "Machzorim": "מחזורים — Machzorim",
      "Selichos": "סליחות — Selichos",
      "Haggados": "הגדות — Haggados",
      "Piyutim": "פיוטים — Piyutim",
      "Chabad Tefillah": "תפילת חב״ד — Chabad Tefillah",
      "Other Tefillos": "תפילות נוספות — Other Tefillos",
      "Maharal": "מהר״ל — Maharal",
      "Masechtos Ketanos": "מסכתות קטנות — Masechtos Ketanos"
    }
  },
  "he": {
    "cat": {
      "Tefillah": "תפילה",
      "Tosefta": "תוספתא"
    },
    "coll": {
      "Siddurim": "סידורים",
      "Machzorim": "מחזורים",
      "Selichos": "סליחות",
      "Haggados": "הגדות",
      "Piyutim": "פיוטים",
      "Chabad Tefillah": "תפילת חב״ד",
      "Other Tefillos": "תפילות נוספות",
      "Maharal": "מהר״ל",
      "Masechtos Ketanos": "מסכתות קטנות"
    }
  },
  "fr": {
    "cat": {
      "Tefillah": "Prière",
      "Tosefta": "Tossefta"
    },
    "coll": {
      "Siddurim": "סידורים — Siddourim",
      "Machzorim": "מחזורים — Mahzorim",
      "Selichos": "סליחות — Sélihot",
      "Haggados": "הגדות — Haggadot",
      "Piyutim": "פיוטים — Piyoutim",
      "Chabad Tefillah": "תפילת חב״ד — Prière Habad",
      "Other Tefillos": "תפילות נוספות — Autres prières",
      "Maharal": "מהר״ל — Maharal",
      "Masechtos Ketanos": "מסכתות קטנות — Massekhtot Ketanot"
    }
  },
  "es": {
    "cat": {
      "Tefillah": "Tefilá (Oración)",
      "Tosefta": "Tosefta"
    },
    "coll": {
      "Siddurim": "סידורים — Sidurim",
      "Machzorim": "מחזורים — Majzorim",
      "Selichos": "סליחות — Selijot",
      "Haggados": "הגדות — Hagadot",
      "Piyutim": "פיוטים — Piyutim",
      "Chabad Tefillah": "תפילת חב״ד — Tefilá Jabad",
      "Other Tefillos": "תפילות נוספות — Otras tefilot",
      "Maharal": "מהר״ל — Maharal",
      "Masechtos Ketanos": "מסכתות קטנות — Masejtot Ketanot"
    }
  }
};
  for (const [l, labels] of Object.entries(expected)) {
    for (const [kind, pairs] of Object.entries(labels)) for (const [k,v] of Object.entries(pairs)) assert.equal(copy[l].Library[kind][k],v,l+" "+k);
  }
});

test("Kitzur Shulchan Aruch leads its collection on the Halacha page; other order is unchanged", () => {
  const cat = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
  const halacha = cat.works.filter((w) => w.category === "Halacha");
  const out = nav.leadFirst(halacha);
  assert.equal(out[0].id, "W0179");
  assert.deepEqual(out.slice(1).map((w) => w.id), halacha.filter((w) => w.id !== "W0179").sort((a, b) => a.order - b.order).map((w) => w.id));
  assert.equal(out.length, halacha.length);
});

test("Tefillah sits in the supplementary group, nothing is removed; the four-locale headings are the approved strings", () => {
  const view = loadLib("view");
  assert.deepEqual([...view.SUPPLEMENTARY_SUBJECTS], ["Tefillah"]);
  assert.ok(catalogue.works.some((w) => w.category === "Tefillah"));
  const draft = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
  const want = { en: ["Supplementary resources", "Start here"], he: ["משאבים נוספים", "התחילו כאן"], fr: ["Ressources complémentaires", "Commencez ici"], es: ["Recursos complementarios", "Empiece aquí"] };
  for (const [l, v] of Object.entries(want)) assert.deepEqual([draft[l].Library.supplementaryH, draft[l].Library.startHereH], v, l);
});
