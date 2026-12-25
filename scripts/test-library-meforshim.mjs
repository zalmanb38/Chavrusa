// Meforshim by Mefaresh: every commentary entry stays, each Mefaresh is in exactly one category, primary lists lead, shared ids are stable.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const j = (f) => JSON.parse(readFileSync(new URL(`../src/content/library/${f}`, import.meta.url), "utf8"));
const lib = loadLib("meforshim"), reg = j("meforshim.json"), table = j("commentary-order.json"), cat = j("catalogue.json"), roles = j("roles.json").roles;
const work = (id) => cat.works.find((w) => w.id === id);
const titles = (id) => cat.resources.filter((r) => r.associations.some((a) => a.workId === id && roles[`${r.id}|${id}`] === "commentary")).map((r) => r.title);
const group = (id) => lib.groupMeforshim(titles(id), (t) => t, work(id), reg, table);
const flat = (s) => s.flatMap((x) => x.groups.flatMap((g) => g.entries));

test("no entry is lost or duplicated, for every work", () => {
  for (const w of cat.works) {
    const t = titles(w.id);
    if (!t.length) continue;
    assert.deepEqual([...flat(group(w.id))].sort(), [...t].sort(), w.title);
  }
});
test("a Mefaresh is in exactly one category per Sefer", () => {
  for (const w of cat.works) {
    const ids = group(w.id).flatMap((s) => s.groups.map((g) => g.id));
    assert.equal(new Set(ids).size, ids.length, w.title);
  }
});
test("Gemara: Rashi, Tosfos first; Chumash primary in the approved order; Mishnah Bartenura first", () => {
  assert.deepEqual(group("W0041")[0].groups.map((g) => g.id), ["rashi", "tosfos"]);
  assert.equal(group("W0041")[0].key, "primary");
  const want = reg.primary.collections.Chumash, have = new Set(group("W0001").flatMap((s) => s.groups.map((g) => g.id)));
  assert.deepEqual(group("W0001")[0].groups.map((g) => g.id), want.filter((id) => have.has(id)));
  assert.equal(group("W0040")[0].groups[0].id, "bartenura");
});
test("code works use Nosei Keilim, others Acharonim; study aids last and separate", () => {
  assert.ok(group("W0187").some((s) => s.key === "noseiKeilim") && !group("W0187").some((s) => s.key === "acharonim"));
  assert.ok(group("W0178").some((s) => s.key === "noseiKeilim"));
  assert.ok(group("W0041").some((s) => s.key === "acharonim") && !group("W0041").some((s) => s.key === "noseiKeilim"));
  const s = group("W0041"); assert.equal(s[s.length - 1].key, "studyAid");
  assert.deepEqual(s[s.length - 1].groups.map((g) => g.en), ["Steinsaltz"]);
});
test("Mishneh Torah collapses to one group per Mefaresh; several links stay in the group", () => {
  const s = group("W0187"), n = s.flatMap((x) => x.groups);
  assert.ok(n.length < 60 && n.find((g) => g.id === "kesef_mishneh").entries.length > 50);
});
test("separate works by one author stay distinct and share a person id", () => {
  const h = reg.meforshim.chidushei_halachot, a = reg.meforshim.chidushei_agadot;
  assert.ok(h && a && h.person === "maharsha" && a.person === "maharsha");
});
test("registry: ids are slugs, Hebrew is clean (no provider names), every catalogue commentator is covered", () => {
  for (const [id, r] of Object.entries(reg.meforshim)) {
    assert.match(id, /^[a-z0-9_]+$/);
    assert.ok(r.en && !/\((Sefaria|Chabad)/.test(r.en + r.he), id);
  }
  const idx = lib.buildNameIndex(reg);
  const miss = new Set();
  for (const w of cat.works) for (const t of titles(w.id)) if (!idx.has(lib.__nameKey?.(t) ?? t.split(/ on | al | to /)[0].toLowerCase().replace(/[’'`]/g, "").replace(/\s+/g, " ").trim())) miss.add(t);
  assert.equal(miss.size, 0, [...miss].slice(0, 5).join("; "));
});
test("sections: Chassidus with one commentary has one section and no empty categories", () => {
  const s = group("W0140"); assert.equal(s.length, 1);
  for (const w of cat.works) for (const x of group(w.id)) assert.ok(x.groups.length > 0);
});
