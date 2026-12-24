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

test("section names typed into the reference box choose the section; unit words are ignored", () => {
  const r = loadLib("reference");
  const S = ["Orach Chaim", "Yoreh Deah", "Choshen Mishpat"];
  assert.deepEqual(r.splitSectionInput("Yoreh Deah 1", S), { section: "Yoreh Deah", rest: "1" });
  assert.deepEqual(r.splitSectionInput("YD 12", S), { section: "Yoreh Deah", rest: "12" });
  assert.deepEqual(r.splitSectionInput("orach chayim siman 25", S), { section: "Orach Chaim", rest: "25" });
  assert.deepEqual(r.splitSectionInput("Yoreh Deah", S), { section: "Yoreh Deah", rest: "" });
  assert.equal(r.splitSectionInput("25", S), null);
  assert.deepEqual(r.splitSectionInput("Bereshit 1", ["Bereishis", "Shemos"]), { section: "Bereishis", rest: "1" });
  assert.equal(r.stripUnitWord("Siman 3"), "3");
});

test("Midrash Rabbah: Bereishis / Bereshit / Genesis, with or without Rabbah, choose Bereishit Rabbah", () => {
  const r = loadLib("reference");
  const S = ["Bereishit Rabbah", "Shemot Rabbah"];
  for (const t of ["Bereishis 1", "Bereshit 1", "Genesis 1", "Bereishit Rabbah 1", "bereishis rabba 1"]) {
    assert.deepEqual(r.splitSectionInput(t, S), { section: "Bereishit Rabbah", rest: "1" }, t);
  }
  assert.deepEqual(r.splitSectionInput("Exodus 3", S), { section: "Shemot Rabbah", rest: "3" });
});
