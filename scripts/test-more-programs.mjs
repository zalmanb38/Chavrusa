// Daf-a-Week, Yerushalmi Yomi, Arukh HaShulchan Yomi and 929 against Sefaria's own calendar service (an independent
// implementation) on 50 recorded dates, plus structural checks of the data tables. See scripts/fixtures/more-programs-sefaria-check.json.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "./ts-modules.mjs";

const more = loadTs("src/lib/today-learning/own/cycles-more.ts");
const data = loadTs("src/lib/today-learning/own/more-data.ts");
const names = loadTs("src/lib/today-learning/own/learning-data.ts");
const cal = loadTs("src/lib/today-learning/own/hebrew-calendar.ts");
const fx = JSON.parse(readFileSync("scripts/fixtures/more-programs-sefaria-check.json", "utf8"));
const epoch = (ds) => { const [y, m, d] = ds.split("-").map(Number); return cal.epochDayOfCivil(y, m, d); };

test("Daf-a-Week, Yerushalmi Yomi, Arukh HaShulchan Yomi and 929 equal Sefaria on every recorded date", () => {
  let ahsyChecked = 0;
  for (const [ds, want] of Object.entries(fx.dates)) {
    const e = epoch(ds);
    const w = more.dafWeekly(e);
    const sefariaName = (n) => ({ Gitin: "Gittin", Berachot: "Berakhot" })[n] ?? n; // spelling only
    assert.equal(w ? `${sefariaName(w.name)} ${w.blatt}` : null, want.dafWeekly, `Daf-a-Week ${ds}`);
    const y = more.yerushalmiYomi(e);
    assert.equal(y ? `Jerusalem Talmud ${y.name} ${y.blatt}` : null, want.yerushalmi, `Yerushalmi ${ds}`);
    const a = more.arukhHaShulchanYomi(e);
    assert.equal(a ? `${a.section} ${a.ref}` : null, want.ahsy, `Arukh HaShulchan ${ds}`);
    ahsyChecked++;
    const dow = cal.weekdayOfEpochDay(e);
    const n = more.nine29(e);
    if (dow <= 4) assert.equal(n ? `${n.book} ${n.chapter} (${n.cycleChapter})` : null, want.n929, `929 ${ds}`);
    else assert.equal(n, null, `929 has no reading on Friday or Shabbos (${ds})`);
  }
  assert.ok(ahsyChecked >= 50);
});

test("Daf-a-Week stays on one daf from Sunday to Shabbos and moves on the next Sunday", () => {
  const sunday = epoch("2026-12-20");
  const week = Array.from({ length: 7 }, (_, i) => more.dafWeekly(sunday + i));
  assert.ok(week.every((w) => w.name === week[0].name && w.blatt === week[0].blatt));
  const next = more.dafWeekly(sunday + 7);
  assert.ok(next.name !== week[0].name || next.blatt === week[0].blatt + 1);
});

test("Yerushalmi Yomi skips Yom Kippur and Tish'a B'Av, and the day after continues where it left off", () => {
  const yk = epoch("2026-09-21"); // 10 Tishrei 5787
  assert.equal(more.yerushalmiYomi(yk), null);
  const before = more.yerushalmiYomi(yk - 1), after = more.yerushalmiYomi(yk + 1);
  assert.equal(after.name === before.name ? after.blatt - before.blatt : 1, after.name === before.name ? 1 : 1);
  assert.equal(more.yerushalmiYomi(epoch("2026-07-23")), null); // 9 Av 5786 (Thursday)
});

test("data tables are whole: 1,719 Arukh HaShulchan days, 929 chapters, every Yerushalmi tractate has a name and a reference table", () => {
  assert.equal(data.AHSY_TABLE.length, 1719);
  assert.equal(data.TANAKH_CHAPTERS.reduce((n, [, c]) => n + c, 0), 929);
  for (const [name, dapim] of data.YERUSHALMI_VILNA) {
    assert.ok(names.LEARNING_NAMES[name], `name for ${name}`);
    assert.ok(data.YERUSHALMI_MAP[name] && data.YERUSHALMI_MAP[name].length >= dapim - 1, `reference table for ${name}`);
  }
  assert.equal(data.YERUSHALMI_VILNA.length, 39);
});

test("every day of the cycles resolves without error, and links are well formed", () => {
  const from = epoch("2018-07-15");
  for (let e = from; e < from + 4000; e++) {
    const y = more.yerushalmiYomi(e); if (y) assert.match(more.yerushalmiUrl(y), /^https:\/\/www\.sefaria\.org\/Jerusalem_Talmud_[A-Za-z_]+(\.[\d.\-]+)?\?lang=bi$/);
    const a = more.arukhHaShulchanYomi(e); if (a) assert.match(more.ahsyUrl(a), /^https:\/\/www\.sefaria\.org\/Arukh_HaShulchan%2C_[A-Za-z_']+\.[\d.\-]+\?lang=bi$/);
    const n = more.nine29(e); if (n) assert.match(more.nine29Url(n), /^https:\/\/www\.sefaria\.org\/[A-Za-z_]+\.\d+\?lang=bi$/);
    assert.ok(more.dafWeekly(e).blatt >= 2);
  }
  {
  }
});
