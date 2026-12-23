// Balanced, centred card rows (TL-UX-03A): row counts and the classes that carry them.
import test from "node:test";
import assert from "node:assert/strict";
import { loadLib } from "./library-ts.mjs";

const g = loadLib("grid");
const rowsFor = (n, cols) => (n === 0 ? [] : Array.from({ length: Math.ceil(n / cols) }, (_, i) => Math.min(cols, n - i * cols)));

test("rowCols: a list that fits one row keeps the full column count; a longer one is balanced", () => {
  for (const max of [2, 3, 4]) {
    for (let n = 1; n <= max; n++) assert.equal(g.rowCols(n, max), max, `${n} of max ${max}`);
  }
  assert.equal(g.rowCols(5, 3), 3);
  assert.equal(g.rowCols(4, 3), 2);
  assert.equal(g.rowCols(6, 4), 3);
  assert.equal(g.rowCols(7, 4), 4);
  assert.equal(g.rowCols(11, 4), 4);
});

test("row counts: never more rows than the widest layout needs, and no row is wider than the breakpoint allows", () => {
  for (const max of [2, 3, 4]) {
    for (let n = 1; n <= 40; n++) {
      const c = g.rowCols(n, max), rows = rowsFor(n, c);
      assert.ok(c <= max);
      assert.equal(rows.length, Math.ceil(n / max), `${n} in ${max}: ${rows}`);
      if (n > max) assert.ok(rows.at(-1) >= 1 && rows[0] === c);
    }
  }
  // 7 cards at three columns is the one shape that must leave a lone last card; it is centred, never stretched.
  assert.deepEqual(rowsFor(7, g.rowCols(7, 3)), [3, 3, 1]);
});

test("known layouts: five Chumash 3+2, six 3+3, four 2+2, eleven tractates 4+4+3, one Sefer is a single narrow card", () => {
  assert.deepEqual(rowsFor(5, g.rowCols(5, 3)), [3, 2]);
  assert.deepEqual(rowsFor(6, g.rowCols(6, 4)), [3, 3]);
  assert.deepEqual(rowsFor(4, g.rowCols(4, 3)), [2, 2]);
  assert.deepEqual(rowsFor(11, g.rowCols(11, 4)), [4, 4, 3]);
  assert.equal(g.rowCols(1, 4), 4);
});

test("classes: rows wrap and centre; card width follows the column count at each breakpoint; one card is never full width on wide screens", () => {
  const one = g.seferRowClass(1);
  assert.ok(one.includes("justify-center") && one.includes("flex-wrap"));
  assert.ok(one.includes("[&>li]:lg:w-[calc((100%-2rem)/3)]") && one.includes("[&>li]:xl:w-[calc((100%-3rem)/4)]"));
  assert.ok(!one.includes("lg:w-full") && !one.includes("xl:w-full"));
  assert.ok(g.seferRowClass(5).includes("[&>li]:lg:w-[calc((100%-2rem)/3)]"));
  assert.ok(g.seferRowClass(4).includes("[&>li]:lg:w-[calc((100%-1rem)/2)]"));
  assert.ok(g.resourceRowClass(2).includes("[&>li]:sm:w-[calc((100%-1rem)/2)]") && g.resourceRowClass(2).includes("[&>li]:lg:w-[calc((100%-2rem)/3)]"));
  assert.ok(g.resourceRowClass(4).includes("[&>li]:lg:w-[calc((100%-1rem)/2)]"), "four resources read 2 x 2");
  for (let n = 1; n <= 40; n++) for (const cls of [g.seferRowClass(n), g.resourceRowClass(n)]) assert.ok(/\[&>li\]:w-full/.test(cls), "single column on phones");
});

test("fiveUpRowClass: balances per n so a remainder never leaves a near-empty trailing row (TL-UX, 23 Dec audit)", () => {
  // Eleven tractates used to render 5+5+1 at the lg breakpoint (a lone card, four empty slots); now balanced to 4+4+3.
  assert.ok(g.fiveUpRowClass(11).includes("[&>li]:lg:w-[calc((100%-3rem)/4)]"));
  assert.ok(!g.fiveUpRowClass(11).includes("[&>li]:lg:w-[calc((100%-4rem)/5)]"));
  // A list that fits in one row at every breakpoint keeps the full per-breakpoint column width (unbalanced).
  assert.ok(g.fiveUpRowClass(5).includes("[&>li]:lg:w-[calc((100%-4rem)/5)]"));
  for (let n = 1; n <= 60; n++) {
    const cls = g.fiveUpRowClass(n);
    assert.ok(cls.includes("justify-start"), "fiveUp rows start on the reading side, not centred");
    assert.ok(/\[&>li\]:w-(full|\[calc)/.test(cls));
  }
  assert.ok(g.fiveUpRowClass(0).length > 0, "an empty group never throws");
});
