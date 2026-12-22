// Torah Learning Websites & Apps directory: link-only, no partner labels without written confirmation, no duplicates. Offline.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const d = loadLib("directory");
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const dir = read("../src/content/library/directory.json");
const cat = read("../src/content/library/catalogue.json");
const draft = read("../src/content/library/draft-copy.json");

test("every entry is https, uniquely identified and not duplicated within its kind", () => {
  const ids = new Set();
  const keys = new Set();
  for (const e of dir.entries) {
    assert.match(e.url, /^https:\/\//);
    assert.ok(d.DIRECTORY_KINDS.includes(e.kind), e.id);
    assert.ok(!ids.has(e.id), e.id);
    ids.add(e.id);
    const k = `${e.kind}|${e.url}|${e.name}`;
    assert.ok(!keys.has(k), k);
    keys.add(k);
  }
});

test("no entry is a partner without a recorded written confirmation", () => {
  for (const e of dir.entries) {
    if (e.relationship === "partner") assert.ok(e.confirmedBy, e.id);
  }
  assert.equal(d.visibleDirectory([{ id: "x", kind: "website", name: "X", url: "https://x.example", subjects: [], relationship: "partner", approved: true }]).length, 0);
  assert.equal(dir.entries.filter((e) => e.relationship !== "external").length, 0);
});

test("subject placements name real catalogue categories", () => {
  const cats = new Set(cat.works.map((w) => w.category));
  for (const e of dir.entries) for (const s of e.subjects) assert.ok(cats.has(s), `${e.id}: ${s}`);
});

test("directory copy exists in all four locales", () => {
  for (const l of ["en", "he", "fr", "es"]) {
    for (const k of ["dirH", "dirKwebsite", "dirKapp", "dirKteacher", "dirKprogram", "dirKorganization", "dirPartner"]) assert.ok(draft[l].Library[k], `${l}.${k}`);
    assert.ok(draft[l].Meta.directoryTitle && draft[l].Meta.directoryDescription, l);
  }
});

test("grouping keeps the fixed kind order and drops empty kinds", () => {
  const g = d.groupByKind(dir.entries);
  assert.deepEqual(g.map((x) => x.kind), ["website", "app", "teacher", "program", "organization"]);
});

test("grouping by subject: one entry per subject placement, subject-less entries last", () => {
  const g = d.groupBySubject(dir.entries);
  assert.equal(g.at(-1).subject, null);
  assert.ok(g.slice(0, -1).every((x) => x.subject && x.entries.every((e) => e.subjects.includes(x.subject))));
});

test("every entry has a short description in all four locales", () => {
  for (const e of dir.entries) for (const l of ["en", "he", "fr", "es"]) assert.ok(e.desc?.[l] && e.desc[l].length <= 80, `${e.id}.${l}`);
});
