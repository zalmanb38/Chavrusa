// Bavli Perek → Daf table: every mapped tractate agrees with the verified structure and is contiguous.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const read = (p) => JSON.parse(readFileSync(new URL("../src/content/library/" + p, import.meta.url), "utf8"));
const P = read("bavli-perakim.json");
const S = read("structures.json").works;
const amudWorks = Object.entries(S).filter(([, v]) => v.kind === "amud");
const pos = ([d, a]) => d * 2 + (a === "b" ? 1 : 0);

test("every Bavli tractate in the structure table has Perakim", () => {
  assert.equal(Object.keys(P).length, amudWorks.length);
  for (const [id] of amudWorks) assert.ok(P[id]?.chapters.length > 0, id);
});
test("Perakim start at the first amud, end at the last, and are contiguous and numbered 1..n", () => {
  for (const [id, v] of amudWorks) {
    const c = P[id].chapters;
    assert.deepEqual(c[0].from, v.first, id);
    assert.deepEqual(c.at(-1).to, v.last, id);
    c.forEach((p, i) => {
      assert.equal(p.n, i + 1);
      assert.ok(p.he && p.en);
      assert.ok(pos(p.to) >= pos(p.from));
      if (i) assert.ok([0, 1].includes(pos(p.from) - pos(c[i - 1].to)), `${id} ${p.n}`);
    });
  }
});
test("perekAt finds the Perek that starts at a shared amud", async () => {
  const m0 = loadLib("perakim"); const m = { perekAt: (...a) => m0.perekAt(P, ...a), perekByNumber: (...a) => m0.perekByNumber(P, ...a) };
  assert.equal(m.perekAt("W0041", 2, "a").n, 1);
  assert.equal(m.perekAt("W0041", 12, "b").n, 1);
  assert.equal(m.perekAt("W0041", 13, "a").n, 2);
  assert.equal(m.perekAt("W0041", 99, "a"), null);
  assert.equal(m.perekByNumber("W0041", 10), null);
  assert.equal(m.perekByNumber("W0041", 9).n, 9);
});
