// Meforshim appear in the traditional, subject-specific order; nothing is lost; unnamed commentaries keep their relative order.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const j = (f) => JSON.parse(readFileSync(new URL(`../src/content/library/${f}`, import.meta.url), "utf8"));
const lib = loadLib("commentaryorder"), table = j("commentary-order.json"), cat = j("catalogue.json");
const titles = (id) => cat.resources.filter((r) => r.associations.some((a) => a.workId === id && (a.commentary || a.role === "commentary"))).map((r) => r.title);
const order = (id, category) => lib.orderCommentary(titles(id), (t) => t, category, table);

test("Chumash: Rashi, Ibn Ezra, Ramban lead; study aids last; same set", () => {
  const out = order("W0001", "Tanach");
  assert.deepEqual(out.slice(0, 3).map(lib.commentatorOf), ["Rashi", "Ibn Ezra", "Ramban"]);
  assert.deepEqual([...out].sort(), [...titles("W0001")].sort());
  assert.ok(out.indexOf("Torah Temimah on Torah") > out.indexOf("Malbim on Bereishis"), "supplementary after classical");
});
test("Gemara: Rashi then Tosafot first", () => {
  const w = cat.works.find((x) => x.category === "Gemara" && titles(x.id).some((t) => /^Rashi\b/.test(t)) && titles(x.id).some((t) => /^Tosafot\b/.test(t)));
  assert.ok(w);
  assert.deepEqual(order(w.id, "Gemara").slice(0, 2).map(lib.commentatorOf), ["Rashi", "Tosafot"]);
});
test("Mishnah: Bartenura then Rambam; Kehati after the classical", () => {
  const out = lib.orderCommentary(["Kehati on Mishnah X", "Yachin on Mishnah X", "Bartenura on Mishnah X", "Rambam on Mishnah X", "Tosafot Yom Tov on Mishnah X"], (t) => t, "Mishnah", table).map(lib.commentatorOf);
  assert.deepEqual(out, ["Bartenura", "Rambam", "Tosafot Yom Tov", "Yachin", "Kehati"].map((n) => n));
  assert.equal(out[out.length - 1], "Kehati");
});
test("unnamed commentaries keep their existing relative order; unknown subject changes nothing but supplementary", () => {
  const input = ["Zeta on X", "Alpha on X", "Mu on X"];
  assert.deepEqual(lib.orderCommentary(input, (t) => t, "Midrash", table), input);
  assert.deepEqual(lib.orderCommentary(["Steinsaltz on X", ...input], (t) => t, "Midrash", table), [...input, "Steinsaltz on X"]);
});
test("every name in the table is a string and no list repeats a name", () => {
  for (const [k, l] of Object.entries(table.tiers)) assert.equal(new Set(l.map((s) => s.toLowerCase())).size, l.length, k);
});
