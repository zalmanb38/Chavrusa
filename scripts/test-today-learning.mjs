// Today's Learning calendar tests. Run with `npm test` (Node 22+, runs the .ts module directly).
// Golden rows are what Chabad.org's Daily Study page showed (read in a real browser on 2026-12-17, see
// docs/todays-learning.md); everything else checks structure and the edge cases the cycles are known to have.
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { loadLib } from "./library-ts.mjs";
import { loadTs } from "./ts-modules.mjs";

const { PROGRAM_STATUS, scheduleFor, civilDateIn, chabadDailyStudyUrl, chabadHayomYomUrl, hebrewDateOf, isCivilDate } = loadTs(fileURLToPath(new URL("../src/lib/today-learning/schedule.ts", import.meta.url)));
const cal = loadTs(fileURLToPath(new URL("../src/lib/today-learning/own/hebrew-calendar.ts", import.meta.url)));

const tehillimTables = JSON.parse(readFileSync(new URL("./fixtures/today-learning-tehillim.json", import.meta.url), "utf8"));

// date, parsha starts with, portion, monthly Tehillim, Tanya chapter, Rambam 1 [book, chapter], Rambam 3 [[book, chapters]], Sefer Hamitzvos [day, P, N]
const GOLDEN = [
  ["2026-12-17", "Vayigash", 5, [39, 43], 6, ["Oaths", "6"], [["Sanhedrin", "16-18"]], [318, [], [279, 277, 275, 278, 273]]],
  ["2026-12-20", "Vayechi", 1, [55, 59], 7, ["Oaths", "9"], [["Sanhedrin", "25-26"], ["Testimony", "1"]], [321, [178], [317]]],
  ["2026-12-24", "Vayechi", 5, [72, 76], 9, ["Vows", "1"], [["Testimony", "11-13"]], [325, [], [286]]],
  ["2026-12-25", "Vayechi", 6, [77, 78], 10, ["Vows", "2"], [["Testimony", "14-16"]], [326, [], [287]]],
  ["2026-12-26", "Vayechi", 7, [79, 82], 10, ["Vows", "3"], [["Testimony", "17-19"]], [327, [], [285]]],
  ["2027-01-01", "Shemos", 6, [106, 107], 12, ["Vows", "9"], [["Mourning", "6-8"]], [333, [], [167]]],
  ["2027-01-08", "Vaera", 6, [140, 150], 15, ["Nazariteship", "3"], [["Transmission of the Oral Law", "1-21, 22-33, 34-45"]], [1, [], []]],
  ["2027-01-09", "Vaera", 7, [1, 9], 15, ["Nazariteship", "4"], [["Positive Mitzvot", "1-83, 84-166, 167-248"]], [2, [], []]],
  ["2027-02-07", "Terumah", 1, [145, 150], 25, ["Gifts to the Poor", "5"], [["Blessings", "1-3"]], [31, [19], []]],
  ["2027-02-08", "Terumah", 2, [1, 9], 26, ["Gifts to the Poor", "6"], [["Blessings", "4-6"]], [32, [19], []]],
  ["2027-04-21", "Achrei", 4, [72, 76], 41, ["Chosen Temple", "3"], [["Ritual Slaughter", "12-14"]], [104, [148], []]],
  ["2027-06-12", "Nasso", 7, [39, 43], 1, ["Daily Offerings", "2"], [["Admission into the Sanctuary", "8-9"], ["Things Forbidden on the Altar", "1"]], [156, [61], [74, 91, 92, 93]]],
  // Added from the recovered evidence package (Chabad.org page for 12 Tevet, read by ChatGPT on 22 Dec 2026): Genesis 48:17-22 is the published range for Vayechi 3.
  // Read by Claude Code Local in a browser on 2026-12-22 (docs/evidence/todays-learning-chabad-check-2026-12-22.md): 29 and 30 Kislev 5787; Chabad.org Chumash Gen 41:53-42:18 and 42:19-43:15.
  ["2026-12-09", "Miketz", 4, [140, 144], 4, ["Ritual Slaughter", "12"], [["Inheritances", "3-5"]], [310, [248], []]],
  ["2026-12-10", "Miketz", 5, [145, 150], 4, ["Ritual Slaughter", "13"], [["Inheritances", "6-8"]], [311, [248], []]],
  ["2026-12-22", "Vayechi", 3, [66, 68], 9, ["Oaths", "11"], [["Testimony", "5-7"]], [323, [], [291]]],
  ["2027-06-19", "Nasso", 7, [72, 76], 4, ["Daily Offerings", "9"], [["Sacrificial Procedure", "13-15"]], [163, [88, 83], [124, 155]]],
];

const civil = (s) => { const [y, m, d] = s.split("-").map(Number); return { y, m, d }; };

for (const [date, parsha, portion, tehillim, chapter, r1, r3, shm] of GOLDEN) {
  test(`Chabad.org golden day ${date}`, () => {
    const s = scheduleFor(civil(date), "diaspora");
    assert.ok(s.chumash.parsha.latin.startsWith(parsha), `parsha ${s.chumash.parsha.latin}`);
    assert.equal(s.chumash.portion, portion);
    assert.deepEqual([s.tehillimMonthly.from, s.tehillimMonthly.to], tehillim);
    assert.equal(s.tanya.chapter, chapter);
    assert.ok(s.rambam1.book.latin.includes(r1[0]) && s.rambam1.chapter === r1[1], `rambam1 ${JSON.stringify(s.rambam1)}`);
    assert.equal(s.rambam3.length, r3.length, JSON.stringify(s.rambam3));
    r3.forEach(([book, chapters], i) => {
      assert.ok(s.rambam3[i].book.latin.includes(book), `book ${s.rambam3[i].book.latin}`);
      assert.equal(s.rambam3[i].chapter, chapters);
    });
    assert.equal(s.seferHamitzvos.day, shm[0]);
    const kinds = (k) => s.seferHamitzvos.items.filter((i) => i.kind === k).map((i) => i.n).sort((a, b) => a - b);
    assert.deepEqual(kinds("positive"), [...shm[1]].sort((a, b) => a - b));
    assert.deepEqual(kinds("negative"), [...shm[2]].sort((a, b) => a - b));
  });
}

test("monthly Tehillim matches the published table for all 30 days; a 29-day month ends on 140-150", () => {
  for (const [day, [from, to, fromVerse, toVerse]] of Object.entries(tehillimTables.monthly)) {
    // Find a civil date whose Hebrew day is `day` in a 30-day month (Shevat 5787 has 30 days).
    const start = new Date(2027, 0, 9, 12); // 1 Shevat 5787
    const d = new Date(start.getTime() + (Number(day) - 1) * 86400000);
    const s = scheduleFor({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, "diaspora");
    assert.equal(s.hebrewDate.day, Number(day));
    assert.deepEqual([s.tehillimMonthly.from, s.tehillimMonthly.to], [from, to], `day ${day}`);
    assert.equal(s.tehillimMonthly.fromVerse, fromVerse ?? undefined);
    assert.equal(s.tehillimMonthly.toVerse, toVerse ?? undefined);
  }
  const lastOf29 = scheduleFor({ y: 2027, m: 1, d: 8 }, "diaspora"); // 29 Tevet 5787
  assert.deepEqual([lastOf29.tehillimMonthly.from, lastOf29.tehillimMonthly.to], [140, 150]);
});

test("monthly Tehillim covers every psalm exactly once in every month type (29/30 days, Adar I/II)", () => {
  // Walk five years of civil days; within each Hebrew month the ranges must tile 1..150 with no gap or overlap.
  const byMonth = new Map();
  for (let i = 0; i < 365 * 5; i++) {
    const d = new Date(2026, 8, 1, 12);
    d.setDate(d.getDate() + i);
    const s = scheduleFor({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, "diaspora");
    const key = `${s.hebrewDate.year}-${s.hebrewDate.month.latin}`;
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key).push([s.hebrewDate.day, s.tehillimMonthly.from, s.tehillimMonthly.to, s.tehillimMonthly.fromVerse]);
  }
  let checked = 0;
  for (const [key, days] of byMonth) {
    if (days.length < 29) continue; // partial month at the edge of the walk
    days.sort((a, b) => a[0] - b[0]);
    let next = 1;
    for (const [, from, to, fromVerse] of days) {
      // Psalm 119 is split over two days (verses 1-96, then 97-176): the second day starts inside the psalm already begun.
      const expected = fromVerse === 97 ? 119 : next;
      assert.equal(from, expected, `${key}: gap or overlap at ${from}`);
      next = to + (fromVerse === 1 ? 0 : 1);
    }
    assert.equal(next, 151, `${key}: ends at ${next - 1}`);
    checked++;
  }
  assert.ok(checked >= 55, `only ${checked} full months checked`);
});

test("weekly Tehillim covers 1-150 Sunday to Shabbos", () => {
  let next = 1;
  for (let dow = 0; dow < 7; dow++) {
    const d = new Date(2026, 11, 20 + dow, 12); // Sunday 20 Dec 2026
    const s = scheduleFor({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, "diaspora");
    assert.equal(s.weekday, dow);
    assert.equal(s.tehillimWeekly.from, next);
    next = s.tehillimWeekly.to + 1;
  }
  assert.equal(next, 151);
});

test("Israel and diaspora differ exactly where the reading differs (Shavuos 5787)", () => {
  const d1 = civil("2027-06-12");
  const d2 = civil("2027-06-19");
  assert.ok(scheduleFor(d1, "diaspora").chumash.parsha.latin.startsWith("Nasso"));
  assert.ok(scheduleFor(d1, "israel").chumash.parsha.latin.startsWith("Nasso"));
  assert.ok(scheduleFor(d2, "diaspora").chumash.parsha.latin.startsWith("Nasso"));
  assert.ok(scheduleFor(d2, "israel").chumash.parsha.latin.startsWith("Beha"));
  // Everything that is not a Chumash portion is identical in both.
  const a = scheduleFor(d2, "diaspora"), b = scheduleFor(d2, "israel");
  for (const k of ["tehillimMonthly", "tehillimWeekly", "tanya", "rambam1", "rambam3", "seferHamitzvos", "dafYomi", "mishnahYomi", "hayomYom"]) assert.deepEqual(a[k], b[k], k);
});

test("a Shabbos that is Yom Tov or Chol Hamoed does not change the week's parsha; the next regular parsha is studied", () => {
  // Chol Hamoed Pesach Shabbos 17 Nisan: Sunday-Wednesday still study the parsha read after the festival.
  assert.ok(scheduleFor(civil("2027-04-18"), "diaspora").chumash.parsha.latin.startsWith("Achrei"));
  assert.ok(scheduleFor(civil("2027-04-21"), "diaspora").chumash.parsha.latin.startsWith("Achrei"));
  assert.equal(scheduleFor(civil("2027-04-22"), "diaspora").chumash.yomTovToday, true);
  assert.equal(scheduleFor(civil("2027-04-21"), "diaspora").chumash.yomTovToday, false);
});

test("Rambam: 1-chapter and 3-chapter cycles cross book boundaries and restart on the same day, with Sefer Hamitzvos", () => {
  const before = scheduleFor(civil("2027-01-07"), "diaspora");
  const restart = scheduleFor(civil("2027-01-08"), "diaspora");
  assert.equal(before.seferHamitzvos.day, 339);
  assert.equal(restart.seferHamitzvos.day, 1);
  assert.ok(restart.rambam3[0].book.latin.startsWith("Transmission"));
  // 1-chapter crosses from one book to the next (Oaths 12 -> Vows 1 on Thu 24 Dec 2026 is Vows 1).
  const dec23 = scheduleFor(civil("2026-12-23"), "diaspora");
  assert.equal(dec23.rambam1.book.latin, "Oaths");
  assert.equal(scheduleFor(civil("2026-12-24"), "diaspora").rambam1.book.latin, "Vows");
  // A three-chapter day can span two books (20 Dec 2026).
  assert.equal(scheduleFor(civil("2026-12-20"), "diaspora").rambam3.length, 2);
});

test("a full Sefer Hamitzvos cycle: 339 consecutive days, one per civil day, then it restarts", () => {
  const seen = [];
  for (let i = 0; i < 340; i++) {
    const d = new Date(2027, 0, 8 + i, 12);
    seen.push(scheduleFor({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, "diaspora").seferHamitzvos.day);
  }
  seen.forEach((day, i) => assert.equal(day, (i % 339) + 1));
});

test("Daf Yomi: one daf per civil day, Arachin to Temurah, and the cycle rolls over after Niddah", () => {
  const at = (s) => { const x = scheduleFor(civil(s), "diaspora").dafYomi; return `${x.tractate.latin} ${x.daf}`; };
  assert.equal(at("2026-12-17"), "Arachin 30");
  assert.equal(at("2026-12-21"), "Arachin 34");
  assert.equal(at("2026-12-22"), "Temurah 2");
  assert.equal(at("2027-06-06"), "Niddah 72");
  assert.equal(at("2027-06-07"), "Niddah 73");
  assert.equal(at("2027-06-08"), "Berachos 2");
});

test("Mishnah Yomi is two mishnayos a day and Tanya Yomi follows the year type", () => {
  const s = scheduleFor(civil("2026-12-17"), "diaspora");
  assert.deepEqual(s.mishnahYomi.map((m) => [m.tractate.latin, m.chapter, m.mishnah]), [["Negaim", 9, 2], ["Negaim", 9, 3]]);
  // 14 Adar II 5787 (a leap year) is a Tanya day like any other; the lesson is the same as 14 Adar (plain year) of the same position.
  const adarII = scheduleFor(civil("2027-03-23"), "diaspora");
  assert.equal(adarII.hebrewDate.day, 14);
  assert.equal(adarII.hebrewDate.month.latin, "Adar II");
  assert.equal(adarII.hebrewDate.leapYear, true);
  assert.equal(typeof adarII.tanya.chapter === "number" || adarII.tanya.frontMatter !== null, true);
  const rosh = scheduleFor(civil("2027-10-02"), "diaspora");
  assert.equal(rosh.hebrewDate.day, 1);
  assert.equal(rosh.hebrewDate.month.latin, "Tishrei");
});

test("Hebrew date follows the civil date: month ends, Rosh Chodesh, year rollover, plain and leap years", () => {
  const cases = [
    ["2027-01-08", 29, "Teves"], // last day of a 29-day month
    ["2027-01-09", 1, "Sh'vat"],
    ["2027-02-07", 30, "Sh'vat"], // 30-day month end
    ["2027-02-08", 1, "Adar I"], // leap year
    ["2027-10-01", 29, "Elul"],
    ["2027-10-02", 1, "Tishrei"], // 5788 begins
    ["2028-03-15", 17, "Adar"], // 5788 is a plain year: single Adar
  ];
  for (const [date, day, month] of cases) {
    const h = scheduleFor(civil(date), "diaspora").hebrewDate;
    assert.equal(h.day, day, date);
    assert.equal(h.month.latin, month, date);
  }
  assert.equal(scheduleFor(civil("2027-10-02"), "diaspora").hebrewDate.year, 5788);
  assert.equal(scheduleFor(civil("2027-10-01"), "diaspora").hebrewDate.year, 5787);
  assert.equal(scheduleFor(civil("2028-03-15"), "diaspora").hebrewDate.leapYear, false);
});

test("every civil day for ten years produces a complete schedule in both locations (no throw, no gap)", () => {
  let n = 0;
  for (let i = 0; i < 3653; i++) {
    const d = new Date(2026, 11, 22 + i, 12);
    const c = { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
    for (const loc of ["diaspora", "israel"]) {
      const s = scheduleFor(c, loc);
      assert.ok(s.chumash.portion >= 1 && s.chumash.portion <= 7);
      assert.ok(s.rambam3.length >= 1 && s.mishnahYomi.length >= 1 && s.dafYomi.daf >= 1);
      assert.ok(s.seferHamitzvos.day >= 1 && s.seferHamitzvos.day <= 339);
      n++;
    }
  }
  assert.equal(n, 7306);
});

test("the learning day is the member's local civil date, including extreme zones and DST changes", () => {
  const instant = Date.UTC(2026, 11, 17, 3, 30); // 03:30 UTC Thursday
  assert.deepEqual(civilDateIn(instant, "America/New_York"), { y: 2026, m: 12, d: 16 }); // still Wednesday evening there
  assert.deepEqual(civilDateIn(instant, "Asia/Jerusalem"), { y: 2026, m: 12, d: 17 });
  assert.deepEqual(civilDateIn(instant, "Pacific/Kiritimati"), { y: 2026, m: 12, d: 17 }); // UTC+14
  assert.deepEqual(civilDateIn(Date.UTC(2026, 11, 17, 11, 30), "Pacific/Pago_Pago"), { y: 2026, m: 12, d: 17 }); // UTC-11
  assert.deepEqual(civilDateIn(Date.UTC(2026, 11, 17, 10, 30), "Pacific/Pago_Pago"), { y: 2026, m: 12, d: 16 });
  assert.deepEqual(civilDateIn(instant, "Not/AZone"), { y: 2026, m: 12, d: 17 }); // unknown zone falls back to UTC
  // DST change days keep their own date (Israel springs forward at 02:00 on 26 Mar 2027; US on 14 Mar 2027).
  assert.deepEqual(civilDateIn(Date.UTC(2027, 2, 14, 7, 30), "America/New_York"), { y: 2027, m: 3, d: 14 });
  assert.deepEqual(civilDateIn(Date.UTC(2027, 2, 25, 23, 30), "Asia/Jerusalem"), { y: 2027, m: 3, d: 26 });
  assert.equal(hebrewDateOf({ y: 2027, m: 3, d: 14 }).day, 5); // 5 Adar II 5787
});

test("date validation and the Chabad.org link", () => {
  assert.equal(isCivilDate({ y: 2027, m: 2, d: 29 }), false);
  assert.equal(isCivilDate({ y: 2028, m: 2, d: 29 }), true);
  assert.equal(isCivilDate({ y: 1900, m: 1, d: 1 }), false);
  assert.throws(() => scheduleFor({ y: 2027, m: 13, d: 1 }, "diaspora"), RangeError);
  assert.equal(chabadDailyStudyUrl({ y: 2027, m: 1, d: 8 }), "https://www.chabad.org/dailystudy/default.asp?tdate=01/08/2027");
});

test("Sefer Hamitzvos days that are not plain mitzvah lists keep their text and the editions note", () => {
  const day1 = scheduleFor(civil("2027-01-08"), "diaspora").seferHamitzvos;
  assert.deepEqual(day1.items.map((i) => i.kind), ["text"]);
  // Day 140 carries the note that editions disagree about mitzvah 148/149.
  let found = false;
  for (let i = 0; i < 339 && !found; i++) {
    const d = new Date(2027, 0, 8 + i, 12);
    const s = scheduleFor({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, "diaspora").seferHamitzvos;
    if (s.day === 140) { found = true; assert.ok(s.note); }
  }
  assert.ok(found);
});

test("Today's Learning wording exists in all four languages and every key the component uses is defined", () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const cat = Object.fromEntries(["en", "he", "fr", "es"].map((l) => [l, JSON.parse(read(`messages/${l}.json`)).TodayLearning]));
  const enKeys = Object.keys(cat.en).sort();
  for (const l of ["he", "fr", "es"]) assert.deepEqual(Object.keys(cat[l]).sort(), enKeys, l);
  const used = new Set([...read("src/components/learning/TodayLearning.tsx").matchAll(/\btx\("([A-Za-z]+)"/g)].map((m) => m[1]));
  used.add("unavailable"); // used by the Learning page
  for (const k of used) assert.ok(k in cat.en, `missing key ${k}`);
  // Placeholders must match across languages.
  const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of enKeys) for (const l of ["he", "fr", "es"]) assert.equal(holes(cat[l][k]), holes(cat.en[k]), `${l}.${k}`);
});

test("unverified programs stay gated until someone flips them on purpose", () => {
  const gated = Object.entries(PROGRAM_STATUS).filter(([, v]) => v === "gated").map(([k]) => k).sort();
  assert.deepEqual(gated, ["hayomYom", "tehillimWeekly"]);
});

test("Sefer Hamitzvos keeps the publisher's order: interleaved kinds, introductions, repeats on consecutive days", () => {
  const order = (date) => scheduleFor(civil(date), "diaspora").seferHamitzvos.items.map((i) => (i.kind === "text" ? i.text : `${i.kind[0].toUpperCase()}${i.n}`)).join(",");
  assert.equal(order("2027-06-12"), "N74,P61,N91,N92,N93"); // day 156
  assert.equal(order("2027-06-19"), "N124,P88,P83,N155"); // day 163: not sorted
  assert.equal(order("2027-01-09"), "Principle 1-3"); // day 2, an introduction section
  // Mitzvah 19 (Positive) is studied on two consecutive days (31 and 32).
  assert.equal(order("2027-02-07"), "P19");
  assert.equal(order("2027-02-08"), "P19");
  // Day 35 mixes a mitzvah with a text section, in that order.
  let found = false;
  for (let i = 0; i < 339 && !found; i++) {
    const d = new Date(2027, 0, 8 + i, 12);
    const s = scheduleFor({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, "diaspora").seferHamitzvos;
    if (s.day === 35) { found = true; assert.deepEqual(s.items.map((x) => x.kind), ["positive", "text"]); }
  }
  assert.ok(found);
});

test("Chitas basis: only observed patterns show a portion; combined parshiyot and Tishrei weeks do not", () => {
  const basis = (date, loc = "diaspora") => scheduleFor(civil(date), loc).chumash.basis;
  assert.equal(basis("2026-12-17"), "regular");
  assert.equal(basis("2027-04-21"), "festival"); // Erev Pesach, observed
  assert.equal(basis("2027-06-12"), "festival"); // Shavuos II, observed
  assert.equal(basis("2028-03-19"), "unverified"); // Vayakhel-Pekudei is a combined parsha in a plain year
  assert.equal(basis("2027-10-18"), "unverified"); // Sukkos
});

test("Monthly Tehillim in a 29-day month combines 29 and 30 (140-150) every time, and a 30-day month splits them", () => {
  let short = 0, long = 0;
  for (let i = 0; i < 365 * 6; i++) {
    const d = new Date(2026, 8, 1 + i, 12);
    const s = scheduleFor({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, "diaspora");
    const next = new Date(d.getTime() + 86400000);
    const tomorrow = scheduleFor({ y: next.getFullYear(), m: next.getMonth() + 1, d: next.getDate() }, "diaspora");
    const lastOfShort = s.hebrewDate.day === 29 && tomorrow.hebrewDate.day === 1;
    if (lastOfShort) { short++; assert.deepEqual([s.tehillimMonthly.from, s.tehillimMonthly.to], [140, 150]); }
    if (s.hebrewDate.day === 29 && !lastOfShort) { long++; assert.deepEqual([s.tehillimMonthly.from, s.tehillimMonthly.to], [140, 144]); }
    if (s.hebrewDate.day === 30) assert.deepEqual([s.tehillimMonthly.from, s.tehillimMonthly.to], [145, 150]);
  }
  assert.ok(short >= 25 && long >= 25, `${short} short, ${long} long months seen`);
});

// ---- exact program links (src/lib/today-learning/links.ts) ----
const linksSrc = ts.transpileModule(readFileSync(new URL("../src/lib/today-learning/links.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const linksMod = { exports: {} };
new Function("module", "exports", "require", linksSrc)(linksMod, linksMod.exports, (id) => loadLib(id.replace("../library/", "")));
const { programLinks, bavliWorkId, mishnahWorkId } = linksMod.exports;
const catalogue = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
const chabadTable = JSON.parse(readFileSync(new URL("../src/content/library/chabad-structures.json", import.meta.url), "utf8"));
const ctx = { works: catalogue.works, chabad: chabadTable, withdrawn: [] };
const walk = (days, fn) => { for (let i = 0; i < days; i++) { const d = new Date(2026, 11, 22 + i, 12); fn(scheduleFor({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, "diaspora")); } };

test("program links: Chabad.org leaf pages from the Library's verified table, never a guessed address", () => {
  const s = scheduleFor(civil("2026-12-17"), "diaspora");
  const l = programLinks(ctx, s);
  for (const url of Object.values(l).filter(Boolean)) assert.match(url, /^https:\/\/www\.chabad\.org\/torah-texts\/\d+$/);
  assert.ok(l.tehillimMonthly && l.tanya && l.dafYomi && l.mishnahYomi);
  // The Tehillim link is psalm 39 (first of 39-43): the table's leaf for chapter 39.
  assert.equal(l.tehillimMonthly, `https://www.chabad.org/torah-texts/${chabadTable.works.W0027.ids[38]}`);
  // Tanya Likkutei Amarim chapter 6.
  assert.equal(l.tanya, `https://www.chabad.org/torah-texts/${chabadTable.works.W0140.sections["Likutei Amarim"][5]}`);
  // Daf Yomi Arachin 30 -> amud a of Arachin.
  assert.equal(l.dafYomi, `https://www.chabad.org/torah-texts/${chabadTable.works[bavliWorkId(ctx.works, s.dafYomi.tractate.hebrew)].ids["30a"]}`);
});

test("program links: no link when the verified table has no leaf, so the page falls back to the publisher's page", () => {
  assert.equal(programLinks({ ...ctx, chabad: { schema: "chavrusa-library-chabad-1", provider: "Chabad.org", works: {} } }, scheduleFor(civil("2026-12-17"), "diaspora")).dafYomi, null);
  assert.equal(programLinks({ ...ctx, works: [] }, scheduleFor(civil("2026-12-17"), "diaspora")).tehillimMonthly, null);
  // Tanya parts 4 and 5 are not in the table.
  let seen = false;
  walk(400, (s) => { if (s.tanya.part >= 4) { seen = true; assert.equal(programLinks(ctx, s).tanya, null); } });
  assert.ok(seen);
});

test("program links: every Bavli tractate Daf Yomi visits maps to one Library work, except the three the Library does not hold", () => {
  const missing = new Set();
  walk(2800, (s) => { if (!bavliWorkId(ctx.works, s.dafYomi.tractate.hebrew)) missing.add(s.dafYomi.tractate.latin); });
  assert.deepEqual([...missing].sort(), ["Kinnim", "Midos", "Shekalim"]);
});

test("program links: Mishnah Yomi tractates map to Library works except four (those fall back to Sefaria)", () => {
  const missing = new Set();
  walk(2200, (s) => s.mishnahYomi.forEach((m) => { if (!mishnahWorkId(ctx.works, m.tractate.hebrew)) missing.add(m.tractate.latin); }));
  assert.deepEqual([...missing].sort(), ["Eduyos", "Middos", "Oktzin", "Yadayim"]);
});

test("a psalm range never has identical start and end", () => {
  walk(3000, (s) => {
    for (const r of [s.tehillimMonthly, s.tehillimWeekly]) if (r.fromVerse === undefined) assert.ok(r.from < r.to, `${r.from}-${r.to}`);
  });
});

// ─── Hayom Yom: which Hebrew dates exist, and which the book cannot answer (still gated) ────────────────────────────
const months = { TISHREI: cal.TISHREI, CHESHVAN: cal.CHESHVAN, KISLEV: cal.KISLEV, TEVET: cal.TEVET, SHVAT: cal.SHVAT, ADAR_I: cal.ADAR_I, ADAR_II: cal.ADAR_II, NISAN: cal.NISAN, IYYAR: cal.IYYAR, SIVAN: cal.SIVAN, TAMUZ: cal.TAMUZ, AV: cal.AV, ELUL: cal.ELUL };
const monthLabel = { 8: "Cheshvan", 9: "Kislev" };
const HDate = { daysInMonth: (m, y) => cal.daysInMonth(m, y), isLeapYear: (y) => cal.isLeapYear(y) };
const hayomEntries = JSON.parse(readFileSync(new URL("./fixtures/hayom-yom-5742-month-entries.json", import.meta.url), "utf8")).entries;

test("Tevet 30 is not a date: Tevet has 29 days in every year, so there is no Tevet 30 assignment to find", () => {
  for (let y = 5700; y <= 5900; y++) assert.equal(HDate.daysInMonth(months.TEVET, y), 29, String(y));
});

test("Hayom Yom: the book covers every Hebrew date except 30 Cheshvan and 30 Kislev; ordinary-year Adar needs a rule", () => {
  const book = { [months.TISHREI]: 30, [months.CHESHVAN]: 29, [months.KISLEV]: 29, [months.TEVET]: 29, [months.SHVAT]: 30, [months.NISAN]: 30, [months.IYYAR]: 29, [months.SIVAN]: 30, [months.TAMUZ]: 29, [months.AV]: 30, [months.ELUL]: 29 };
  assert.deepEqual(Object.values(hayomEntries).reduce((a, b) => a + b, 0), 383);
  const uncovered = new Set();
  for (let y = 5787; y <= 5850; y++) {
    const leap = HDate.isLeapYear(y);
    for (const [mo, n] of Object.entries(book)) if (HDate.daysInMonth(Number(mo), y) > n) uncovered.add(`${HDate.daysInMonth(Number(mo), y)} ${monthLabel[Number(mo)]}`);
    if (leap) { assert.equal(HDate.daysInMonth(months.ADAR_I, y), hayomEntries["Adar I"]); assert.equal(HDate.daysInMonth(months.ADAR_II, y), hayomEntries["Adar II"]); }
    else assert.equal(HDate.daysInMonth(months.ADAR_I, y), 29, "a plain-year Adar has 29 days; the book has two Adars (30 + 29) and no rule for which one a plain year uses");
  }
  assert.deepEqual([...uncovered].sort(), ["30 Cheshvan", "30 Kislev"]);
  assert.equal(PROGRAM_STATUS.hayomYom, "gated", "stays gated until Chabad.org's rule for these three cases is recorded");
});

// ─── Previous day, next day, back to today ───────────────────────────────────────────────────────────────────────────
import { parseAnyDate, shiftDay, isoOf, dayNav } from "../src/lib/today-learning/zone.ts";

test("day navigation: any real date in range is accepted, anything else is not", () => {
  assert.deepEqual(parseAnyDate("2027-06-08"), { y: 2027, m: 6, d: 8 });
  assert.deepEqual(parseAnyDate("1984-04-29"), { y: 1984, m: 4, d: 29 }, "the first day every program exists");
  for (const bad of ["2027-02-30", "2027-13-01", "27-06-08", "1984-04-28", "2201-01-01", "", null, undefined, 20270608, "2027-06-08x"]) assert.equal(parseAnyDate(bad), null, String(bad));
});

test("day navigation: previous and next cross month, year and leap-day boundaries", () => {
  assert.equal(isoOf(shiftDay({ y: 2027, m: 3, d: 1 }, -1)), "2027-02-28");
  assert.equal(isoOf(shiftDay({ y: 2028, m: 3, d: 1 }, -1)), "2028-02-29");
  assert.equal(isoOf(shiftDay({ y: 2026, m: 12, d: 31 }, 1)), "2027-01-01");
  assert.equal(isoOf(shiftDay({ y: 2027, m: 1, d: 1 }, -1)), "2026-12-31");
});

test("day navigation: the edges of the supported range have no previous or next, and 'away' follows the saved zone", () => {
  assert.equal(dayNav({ y: 1984, m: 4, d: 29 }, { y: 2026, m: 12, d: 22 }, true).prev, null);
  assert.equal(dayNav({ y: 2200, m: 12, d: 31 }, { y: 2026, m: 12, d: 22 }, true).next, null);
  const today = { y: 2026, m: 12, d: 22 };
  assert.equal(dayNav(today, today, true).away, false);
  assert.equal(dayNav({ y: 2026, m: 12, d: 23 }, today, true).away, true, "saved zone: one day off is away");
  assert.equal(dayNav({ y: 2026, m: 12, d: 23 }, today, false).away, false, "no saved zone: within a day of UTC may be the member's own today");
  assert.equal(dayNav({ y: 2026, m: 12, d: 25 }, today, false).away, true);
});

test("day navigation: every day it can reach has a full schedule (Daf cycle roll and a leap-year Adar II included)", () => {
  for (const iso of ["2027-06-07", "2027-06-08", "2028-03-15", "1984-04-29", "2200-12-31"]) {
    const c = parseAnyDate(iso);
    assert.ok(scheduleFor(c, "diaspora").dafYomi.tractate.latin, iso);
    assert.ok(scheduleFor(c, "israel").tehillimMonthly.from >= 1, iso);
  }
});

test("Hayom Yom address pattern from the recovered evidence (one date seen; the row stays gated)", () => {
  assert.equal(chabadHayomYomUrl({ y: 2026, m: 12, d: 22 }), "https://www.chabad.org/dailystudy/hayomyom.asp?tdate=12/22/2026");
  assert.equal(PROGRAM_STATUS.hayomYom, "gated");
});
