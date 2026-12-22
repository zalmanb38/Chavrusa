// Proves that Chavrusa's own calendar provider (src/lib/today-learning/own/) still gives, on every day from 29 April
// 1984 to 31 December 2200 in Israel and the diaspora, exactly the answers that Hebcal gave when it was the engine
// (frozen as SHA-256 hashes in scripts/fixtures/own-provider-frozen-from-hebcal.json: no Hebcal code or data is
// needed or stored), and that the Hebrew calendar and the weekly Torah reading obey rules that do not depend on Hebcal.
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { loadTs } from "./ts-modules.mjs";

const dir = fileURLToPath(new URL("../src/lib/today-learning/", import.meta.url));
const own = loadTs(`${dir}schedule.ts`);
const cal = loadTs(`${dir}own/hebrew-calendar.ts`);
const nums = loadTs(`${dir}own/numerals.ts`);
const torah = loadTs(`${dir}own/torah-reading.ts`);
const frozen = JSON.parse(readFileSync(new URL("./fixtures/own-provider-frozen-from-hebcal.json", import.meta.url), "utf8"));
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v);

const FIRST = Date.UTC(1984, 3, 29);
const LAST = Date.UTC(2200, 11, 31);
const civilOf = (t) => { const d = new Date(t); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };

test("every day from 1984 to 2200, Israel and diaspora: every field of the schedule equals what Hebcal gave (frozen hashes per year)", () => {
  const bad = [];
  for (let y = 1984; y <= 2200; y++) {
    const from = Date.UTC(y, y === 1984 ? 3 : 0, y === 1984 ? 29 : 1);
    const to = Date.UTC(y, 11, 31);
    for (const loc of ["diaspora", "israel"]) {
      const h = createHash("sha256");
      for (let t = from; t <= to; t += 86400000) {
        const d = new Date(t);
        // The programs added later (scripts/test-more-programs.mjs checks them against Sefaria) were not in the frozen results.
        const { dafWeekly, yerushalmiYomi, arukhHaShulchanYomi, nine29, ...frozenFields } = own.scheduleFor({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }, loc);
        h.update(canon(frozenFields) + "\n");
      }
      if (h.digest("hex") !== frozen.years[y][loc]) bad.push(`${y} ${loc}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("Hebrew calendar: date, year, weekday and month lengths agree with Intl for every day (and round-trip)", () => {
  const intl = new Intl.DateTimeFormat("en-u-ca-hebrew", { timeZone: "UTC", day: "numeric", year: "numeric" });
  for (let e = cal.epochDayOfCivil(1984, 4, 29); e <= cal.epochDayOfCivil(2200, 12, 31); e++) {
    const h = cal.hebrewDateOfEpochDay(e);
    const parts = intl.formatToParts(new Date(e * 86400000));
    assert.equal(Number(parts.find((p) => p.type === "day").value), h.day, `Intl day ${e}`);
    assert.equal(Number((parts.find((p) => p.type === "relatedYear") ?? parts.find((p) => p.type === "year")).value), h.year, `Intl year ${e}`);
    assert.equal(cal.epochDayOfHebrew(h.year, h.month, h.day), e);
  }
  for (let y = 5744; y <= 5961; y++) assert.equal(cal.monthsOfYear(y).length, cal.isLeapYear(y) ? 13 : 12);
});

test("Hebrew numerals 1 to 999 equal Hebcal's gematriya (frozen), with and without geresh and gershayim", () => {
  for (let n = 1; n <= 999; n++) {
    assert.equal(nums.hebrewNumeral(n), frozen.numerals[n - 1], String(n));
    assert.equal(own.hebrewNumerals(n), frozen.numerals[n - 1].replace(/[׳״]/g, ""), String(n));
  }
});

test("weekly Torah reading, independent rules: every cycle reads Bereshis to Ha'azinu in order, once", () => {
  for (const il of [false, true]) {
    for (let y = 5744; y <= 5960; y++) {
      const seq = [];
      let s = cal.epochDayOfHebrew(y, cal.TISHREI, il ? 22 : 23) + 1;
      while (cal.weekdayOfEpochDay(s) !== 6) s++;
      for (; s < cal.epochDayOfHebrew(y + 1, cal.TISHREI, 15); s += 7) {
        const r = torah.shabbosReading(s, il);
        if (r.festival === null) seq.push(...r.parshiyot);
      }
      assert.deepEqual(seq, Array.from({ length: 53 }, (_, i) => i), `${y} ${il}`);
    }
  }
});

test("weekly Torah reading, independent rules: Bamidbar before Shavuos, Devarim on Shabbos Chazon, Nitzavim before Rosh Hashana", () => {
  for (const il of [false, true]) {
    for (let y = 5744; y <= 5960; y++) {
          // Bamidbar is always read before Shavuos: on the Shabbos just before it, or two weeks before in a leap year
      // (when Nasso takes the last Shabbos before the festival, as in 2024).
      const shavuos = cal.epochDayOfHebrew(y, cal.SIVAN, 6);
      const justBefore = shavuos - ((cal.weekdayOfEpochDay(shavuos) + 1) % 7 || 7);
      const reads = (day) => torah.shabbosReading(day, il).parshiyot;
      if (!cal.isLeapYear(y)) assert.deepEqual(reads(justBefore), [33], `Bamidbar ${y} ${il}`);
      else assert.ok(reads(justBefore)[0] === 33 || (reads(justBefore)[0] === 34 && reads(justBefore - 7)[0] === 33), `Bamidbar ${y} ${il}`);
      const tishaBav = cal.epochDayOfHebrew(y, cal.AV, 9);
      const chazon = tishaBav - ((cal.weekdayOfEpochDay(tishaBav) + 1) % 7); // the Shabbos on or before 9 Av
      assert.deepEqual(torah.shabbosReading(chazon, il).parshiyot, [43], `Devarim ${y} ${il}`);
      const rh = cal.roshHashanaEpochDay(y + 1);
      const beforeRh = rh - ((cal.weekdayOfEpochDay(rh) + 1) % 7 || 7);
      assert.ok(torah.shabbosReading(beforeRh, il).parshiyot.includes(50), `Nitzavim ${y} ${il}`);
    }
  }
});

test("Yom Tov days: Rosh Hashana, Yom Kippur, Sukkos, Pesach, Shavuos, differing between Israel and the diaspora", () => {
  const d = (y, m, dd) => cal.epochDayOfHebrew(y, m, dd);
  assert.equal(torah.isYomTov(d(5787, cal.NISAN, 22), true), false);
  assert.equal(torah.isYomTov(d(5787, cal.NISAN, 22), false), true);
  assert.equal(torah.isYomTov(d(5787, cal.SIVAN, 7), true), false);
  assert.equal(torah.isYomTov(d(5787, cal.SIVAN, 7), false), true);
  assert.equal(torah.isYomTov(d(5787, cal.TISHREI, 2), true), true); // Rosh Hashana is two days everywhere
  assert.equal(torah.isYomTov(d(5787, cal.TISHREI, 17), false), false); // Chol Hamoed
  assert.equal(torah.isYomTov(d(5787, cal.TISHREI, 23), true), false);
  assert.equal(torah.isYomTov(d(5787, cal.TISHREI, 23), false), true);
});
