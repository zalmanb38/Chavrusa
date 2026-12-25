// Run with node --test scripts/test-learning-center.mjs.
//
// My Learning Center, milestone LC-1/LC-2: item keys, My Shelf rules, private
// settings, the Library-ID stability contract, four-locale copy, and static
// checks on migration 0064 and the API routes. The database behaviour itself
// (row-level security, the cap, the cascade) is exercised in
// scripts/test-learning-center-db.mjs.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { loadLearning } from "./learning-ts.mjs";

const key = loadLearning("item-key");
const shelf = loadLearning("shelf");
const settings = loadLearning("settings");
const matching = loadLearning("matching");
const flag = loadLearning("flag");

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const read = (p) => readFileSync(path.join(root, p), "utf8");
const catalogue = JSON.parse(read("src/content/library/catalogue.json"));
const plain = (x) => JSON.parse(JSON.stringify(x));

// ---------- the switch ----------

test("the Learning Center is off unless LEARNING_CENTER=1", () => {
  assert.equal(flag.learningCenterEnabled({}), false);
  assert.equal(flag.learningCenterEnabled({ LEARNING_CENTER: "0" }), false);
  assert.equal(flag.learningCenterEnabled({ LEARNING_CENTER: "true" }), false);
  assert.equal(flag.learningCenterEnabled({ LEARNING_CENTER: "1" }), true);
});

// ---------- item keys ----------

test("keys format and parse back", () => {
  assert.equal(key.workKey("W0001"), "work:W0001");
  assert.deepEqual(plain(key.parseKey("work:W0001")), { kind: "work", id: "W0001" });
  assert.deepEqual(plain(key.parseKey("resource:R0084")), { kind: "resource", id: "R0084" });
  assert.deepEqual(plain(key.parseKey("pathway:first-steps")), { kind: "pathway", id: "first-steps" });
  assert.deepEqual(plain(key.parseKey("ref:W0040@2a")), { kind: "ref", id: "W0040", scope: "2a" });
  assert.deepEqual(plain(key.parseKey(key.refKey("W0001", "3:2"))), { kind: "ref", id: "W0001", scope: "3:2" });
});

test("malformed keys are refused", () => {
  for (const bad of ["", "work:", "work:W1", "work:W123456789", "work:w0001", "resource:R12", "ref:W0001", "ref:W0001@", "ref:W0001@2a/../x", "ref:W0001@02a", "ref:W0001@2c", "ref:W0001@3::2", "pathway:", "pathway:a b", "pathway:" + "x".repeat(41), "other:W0001", "work:W0001\n", null, 7, {}]) {
    assert.equal(key.parseKey(bad), null, JSON.stringify(bad));
  }
});

test("the key pattern is byte-for-byte the database check", () => {
  const sql = read("supabase/migrations/0064_learning_center_foundations.sql");
  const m = sql.match(/item_key ~ '([^']+)'/);
  assert.ok(m, "migration has the item_key check");
  assert.equal(m[1], key.KEY_PATTERN.source.replace(/\\\//g, "/").replace(/^\^\(\?:/, "^(").replace(/\)\$$/, ")$"));
});

test("a bookmark scope comes only from a reference the Library fully understood", () => {
  assert.equal(key.refScopeFor({ scheme: "bavli", workId: "W", daf: 2, amud: "a" }), "2a");
  assert.equal(key.refScopeFor({ scheme: "numeric", workId: "W", parts: [3] }), "3");
  assert.equal(key.refScopeFor({ scheme: "numeric", workId: "W", parts: [3, 2] }), "3:2");
  assert.equal(key.refScopeFor({ scheme: "numeric", workId: "W", parts: [3, 2, 1] }), "3:2:1");
  assert.equal(key.refScopeFor({ scheme: "numeric", workId: "W", parts: [3], section: "x" }), null);
  assert.equal(key.refScopeFor({ scheme: "numeric", workId: "W", parts: [3], portion: 2 }), null);
  assert.equal(key.refScopeFor({ scheme: "numeric", workId: "W", parts: [] }), null);
  assert.equal(key.refScopeFor(null), null);
});

const firstWork = (scheme) => catalogue.works.find((w) => w.scheme === scheme);

test("keys resolve against the committed catalogue", () => {
  const w = catalogue.works[0];
  const item = key.resolveKey(key.workKey(w.id), catalogue);
  assert.equal(item.kind, "work");
  assert.equal(item.title.latin, w.title);
  assert.match(item.href, /^\/library\/W/);
  assert.equal(item.external, false);

  const r = catalogue.resources[0];
  const res = key.resolveKey(key.resourceKey(r.id), catalogue);
  assert.equal(res.kind, "resource");
  assert.equal(res.href, r.url);
  assert.equal(res.external, true);
  assert.equal(res.provider, r.provider);

  const g = firstWork("bavli");
  const ref = key.resolveKey(key.refKey(g.id, "2a"), catalogue);
  assert.equal(ref.scope.scheme, "bavli");
  assert.match(ref.href, /\?ref=2a$/);
  assert.ok(ref.scopeLabel.latin);

  const n = firstWork("numeric");
  const nref = key.resolveKey(key.refKey(n.id, "3:2"), catalogue);
  assert.deepEqual(plain(nref.scope), { scheme: "numeric", parts: [3, 2] });
  assert.match(nref.href, /\?ref=3%3A2$/);
});

test("unknown, withdrawn or mismatched keys resolve to nothing", () => {
  assert.equal(key.resolveKey("work:W9999", catalogue), null);
  assert.equal(key.resolveKey("resource:R99999", catalogue), null);
  assert.equal(key.resolveKey("pathway:nope", catalogue), null);
  assert.equal(key.resolveKey("garbage", catalogue), null);
  const g = firstWork("bavli");
  const n = firstWork("numeric");
  assert.equal(key.resolveKey(key.refKey(g.id, "3:2"), catalogue), null, "numeric scope on a daf work");
  assert.equal(key.resolveKey(key.refKey(n.id, "2a"), catalogue), null, "daf scope on a numeric work");
  assert.equal(key.resolveKey(key.refKey(g.id, "1a"), catalogue), null, "daf 1 does not exist");
  assert.equal(key.resolveKey(key.refKey(n.id, "0"), catalogue), null);
  const withdrawn = { ...catalogue, works: catalogue.works.filter((w) => w.id !== g.id) };
  assert.equal(key.resolveKey(key.workKey(g.id), withdrawn), null);
});

// ---------- Library ID stability (the one hard dependency) ----------

test("permanent identity: a released Library ID keeps its meaning in every release, and withdrawn IDs are never reused", async () => {
  const { workFingerprint, resourceFingerprint } = await import("./library-identity.mjs");
  const ledger = JSON.parse(read("scripts/fixtures/library-id-baseline.json"));
  const amendments = JSON.parse(read("scripts/fixtures/library-id-amendments.json")).amendments;
  const withdrawn = new Set(JSON.parse(read("src/content/library/withdrawals.json")).withdrawn);
  const works = new Map(catalogue.works.map((w) => [w.id, w]));
  const resources = new Map(catalogue.resources.map((r) => [r.id, r]));
  // No fixed catalogue size: the ledger only grows (the original release held 208 works and 350 resources).
  assert.ok(Object.keys(ledger.works).length >= 208);
  assert.ok(Object.keys(ledger.resources).length >= 350);
  for (const id of withdrawn) {
    assert.ok(!works.has(id) && !resources.has(id), `withdrawn ID ${id} is back in the catalogue: withdrawn IDs are never reused`);
  }
  const same = (id, kind, was, now) =>
    was.fp === now || amendments.some((a) => a.id === id && a.from === was.fp && a.to === now);
  for (const [id, was] of Object.entries(ledger.works)) {
    const w = works.get(id);
    if (!w) { assert.ok(withdrawn.has(id), `work ${id} (${was.label}) vanished without a withdrawal record`); continue; }
    assert.ok(same(id, "work", was, workFingerprint(w)), `work ${id} (${was.label}) now names a different Sefer or bookmark scheme: ${w.title}`);
  }
  for (const [id, was] of Object.entries(ledger.resources)) {
    const r = resources.get(id);
    if (!r) { assert.ok(withdrawn.has(id), `resource ${id} (${was.label}) vanished without a withdrawal record`); continue; }
    assert.ok(same(id, "resource", was, resourceFingerprint(r)), `resource ${id} (${was.label}) now has a different provider, title, address or Sefer: ${r.provider}: ${r.title}`);
  }
  // Every ID in the catalogue is bookmarkable: it fits the key shape the database enforces.
  for (const id of works.keys()) assert.match(`work:${id}`, key.KEY_PATTERN, `work ${id} cannot be saved`);
  for (const id of resources.keys()) assert.match(`resource:${id}`, key.KEY_PATTERN, `resource ${id} cannot be saved`);
  assert.equal(new Set(works.keys()).size, catalogue.works.length, "work IDs are unique");
  assert.equal(new Set(resources.keys()).size, catalogue.resources.length, "resource IDs are unique");
  // Records published after the last ledger refresh are deliberately NOT required to be in it, so Library publication is
  // never blocked by this test; they are protected from the next refresh (scripts/refresh-library-id-ledger.mjs).
});

test("the identity fingerprint notices a changed address, provider, title, Sefer or scheme, and ignores harmless edits", async () => {
  const { workFingerprint, resourceFingerprint } = await import("./library-identity.mjs");
  const r = { id: "R9", provider: "P", title: "T", url: "https://a.example/x", associations: [{ workId: "W2" }, { workId: "W1" }], order: 1 };
  const base = resourceFingerprint(r);
  assert.equal(resourceFingerprint({ ...r, order: 99, language: "he", format: "audio" }), base, "ordering and descriptive fields do not matter");
  assert.equal(resourceFingerprint({ ...r, associations: [{ workId: "W1" }, { workId: "W2" }, { workId: "W1" }] }), base, "association order and duplicates do not matter");
  assert.notEqual(resourceFingerprint({ ...r, url: "https://b.example/x" }), base, "same provider, different address");
  assert.notEqual(resourceFingerprint({ ...r, associations: [{ workId: "W3" }] }), base, "moved to another Sefer");
  assert.notEqual(resourceFingerprint({ ...r, associations: [] }), base, "association removed");
  assert.notEqual(resourceFingerprint({ ...r, provider: "Q" }), base);
  assert.notEqual(resourceFingerprint({ ...r, title: "U" }), base);
  const w = { id: "W9", title: "Tanya", scheme: "numeric", category: "A" };
  assert.equal(workFingerprint({ ...w, category: "B", order: 5 }), workFingerprint(w), "reclassifying a Sefer is allowed");
  assert.notEqual(workFingerprint({ ...w, scheme: "bavli" }), workFingerprint(w), "a changed bookmark scheme changes what a saved place means");
  assert.notEqual(workFingerprint({ ...w, title: "Other" }), workFingerprint(w));
});

test("the ledger refresh is append-only, refuses a changed meaning and a revived withdrawn ID, and leaves new IDs alone otherwise", async () => {
  const { execFileSync } = await import("node:child_process");
  const out = execFileSync(process.execPath, ["scripts/refresh-library-id-ledger.mjs", "--check"], { cwd: root, encoding: "utf8" });
  assert.match(out, /would add \d+ new IDs/);
});

test("identity v5: the ledger is at the current fingerprint version and the release gate (strict) holds when asked for", async () => {
  const { FP_VERSION } = await import("./library-identity.mjs");
  const ledger = JSON.parse(read("scripts/fixtures/library-id-baseline.json"));
  assert.equal(ledger.version, FP_VERSION);
  if (process.env.LC_RELEASE_GATE === "1") {
    // Before the Learning Center is switched on, and in every release that carries Library records: every released ID is recorded.
    const { execFileSync } = await import("node:child_process");
    execFileSync(process.execPath, ["scripts/refresh-library-id-ledger.mjs", "--check", "--strict"], { cwd: root, encoding: "utf8" });
  }
});

test("identity v5 fingerprints: association scope, edition and commentary, and work bounds, sections, subunits and parent all matter", async () => {
  const { workFingerprint, resourceFingerprint } = await import("./library-identity.mjs");
  const mk = (a) => ({ id: "R9", provider: "P", title: "T", url: "https://a.example/x", associations: [{ workId: "W1", relationship: "commentary", ...a }] });
  const base = resourceFingerprint(mk({ scope: { scheme: "numeric", from: [1], to: [1] }, edition: "Vilna" }));
  // Same Sefer, different scope / edition / commentary: previously these kept the old fingerprint.
  assert.notEqual(resourceFingerprint(mk({ scope: { scheme: "numeric", from: [1], to: [2] }, edition: "Vilna" })), base, "scope end");
  assert.notEqual(resourceFingerprint(mk({ scope: { scheme: "numeric", from: [2], to: [1] }, edition: "Vilna" })), base, "scope start");
  assert.notEqual(resourceFingerprint(mk({ scope: { scheme: "numeric", from: [1], to: [1], section: "X" }, edition: "Vilna" })), base, "scope section");
  assert.notEqual(resourceFingerprint(mk({ scope: null, edition: "Vilna" })), base, "scope removed");
  assert.notEqual(resourceFingerprint(mk({ scope: { scheme: "numeric", from: [1], to: [1] }, edition: "Warsaw" })), base, "edition");
  assert.notEqual(resourceFingerprint(mk({ scope: { scheme: "numeric", from: [1], to: [1] }, edition: null })), base, "edition removed");
  assert.notEqual(resourceFingerprint(mk({ scope: { scheme: "numeric", from: [1], to: [1] }, edition: "Vilna", commentary: "Rashi" })), base, "commentary");
  // Harmless: key order inside a scope, the relationship name and the reference label.
  assert.equal(resourceFingerprint(mk({ scope: { to: [1], from: [1], scheme: "numeric" }, edition: "Vilna", relationship: "other", referenceLabel: "x" })), base);
  // Two associations to the same Sefer with different scopes are two facts, not one.
  const two = { ...mk({}), associations: [{ workId: "W1", scope: { from: [1] } }, { workId: "W1", scope: { from: [2] } }] };
  const one = { ...mk({}), associations: [{ workId: "W1", scope: { from: [1] } }] };
  assert.notEqual(resourceFingerprint(two), resourceFingerprint(one));
  assert.equal(resourceFingerprint({ ...two, associations: [...two.associations].reverse() }), resourceFingerprint(two), "order is irrelevant");

  const w = { id: "W9", title: "Tanya", scheme: "numeric", bounds: { lastDaf: 10 }, sections: [{ name: "A" }], subunits: [{ n: 1 }], parentWorkId: "W1", category: "C" };
  const wf = workFingerprint(w);
  assert.notEqual(workFingerprint({ ...w, bounds: { lastDaf: 11 } }), wf, "reference bounds");
  assert.notEqual(workFingerprint({ ...w, bounds: undefined }), wf, "bounds removed");
  assert.notEqual(workFingerprint({ ...w, sections: [{ name: "B" }] }), wf, "sections");
  assert.notEqual(workFingerprint({ ...w, sections: [{ name: "A" }, { name: "B" }] }), wf, "section added");
  assert.notEqual(workFingerprint({ ...w, subunits: [{ n: 2 }] }), wf, "subunits");
  assert.notEqual(workFingerprint({ ...w, parentWorkId: "W2" }), wf, "parent Sefer");
  assert.equal(workFingerprint({ ...w, category: "Z", order: 7, aliases: ["q"], hebrewTitle: "ט", collection: "K" }), wf, "descriptive fields stay free");
  assert.equal(workFingerprint({ ...w, bounds: { lastDaf: 10 }, sections: [{ name: "A" }] }), wf, "key order is irrelevant");
});

test("ledger tool on a temp tree: unrecorded IDs, changed scope/edition/bounds/sections, vanished IDs and revived withdrawals", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync: rf, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { FP_VERSION, workFingerprint, resourceFingerprint } = await import("./library-identity.mjs");
  const tool = join(root, "scripts/refresh-library-id-ledger.mjs");
  const work = { id: "W0001", title: "Tanya", scheme: "numeric", bounds: { parts: 5 }, sections: [{ n: "A" }] };
  const res = { id: "R0001", provider: "P", title: "T", url: "https://a.example/x", associations: [{ workId: "W0001", scope: { from: [1], to: [1] }, edition: "E1" }] };
  const build = ({ works = [work], resources = [res], withdrawn = [], ledger } = {}) => {
    const dir = mkdtempSync(join(tmpdir(), "lc-id-"));
    for (const d of ["src/content/library", "scripts/fixtures"]) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, "src/content/library/catalogue.json"), JSON.stringify({ works, resources }));
    writeFileSync(join(dir, "src/content/library/withdrawals.json"), JSON.stringify({ withdrawn }));
    writeFileSync(join(dir, "scripts/fixtures/library-id-amendments.json"), JSON.stringify({ amendments: [] }));
    writeFileSync(join(dir, "scripts/fixtures/library-id-baseline.json"), JSON.stringify(ledger ?? { version: FP_VERSION, works: {}, resources: {} }));
    return dir;
  };
  const run = (dir, ...a) => { try { return { code: 0, out: execFileSync(process.execPath, [tool, "--root", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }; } catch (e) { return { code: e.status, out: String(e.stderr) + String(e.stdout) }; } };
  const full = (works, resources) => ({
    version: FP_VERSION,
    works: Object.fromEntries(works.map((w) => [w.id, { fp: workFingerprint(w), label: w.title }])),
    resources: Object.fromEntries(resources.map((r) => [r.id, { fp: resourceFingerprint(r), label: `${r.provider}: ${r.title}` }])),
  });
  const dirs = [];
  const T = (o) => { const d = build(o); dirs.push(d); return d; };
  try {
    // 1. Newly released IDs: plain --check passes (publication is never blocked) but says so; --strict refuses; a refresh records them.
    const d1 = T({});
    assert.equal(run(d1, "--check").code, 0);
    assert.match(run(d1, "--check").out, /would add 2 new IDs/);
    const strict = run(d1, "--check", "--strict");
    assert.equal(strict.code, 1);
    assert.match(strict.out, /not recorded in the ledger/);
    assert.equal(run(d1).code, 0, "refresh records them");
    assert.equal(run(d1, "--check", "--strict").code, 0, "now strict passes");
    assert.ok(JSON.parse(rf(join(d1, "scripts/fixtures/library-id-baseline.json"), "utf8")).resources.R0001, "recorded");
    // 2. Each specific change that used to keep the old fingerprint is now refused.
    const ledger = full([work], [res]);
    const changes = {
      "association scope": { resources: [{ ...res, associations: [{ ...res.associations[0], scope: { from: [1], to: [2] } }] }] },
      "association edition": { resources: [{ ...res, associations: [{ ...res.associations[0], edition: "E2" }] }] },
      "association commentary": { resources: [{ ...res, associations: [{ ...res.associations[0], commentary: "Rashi" }] }] },
      "work bounds": { works: [{ ...work, bounds: { parts: 6 } }] },
      "work sections": { works: [{ ...work, sections: [{ n: "B" }] }] },
      "same-provider URL": { resources: [{ ...res, url: "https://a.example/y" }] },
    };
    for (const [name, change] of Object.entries(changes)) {
      const d = T({ ...change, ledger });
      const r = run(d, "--check");
      assert.equal(r.code, 1, `${name} must be refused`);
      assert.match(r.out, /now means something different/, name);
      assert.equal(run(d).code, 1, `${name}: refresh must refuse too and leave the ledger alone`);
      assert.deepEqual(JSON.parse(rf(join(d, "scripts/fixtures/library-id-baseline.json"), "utf8")), ledger, `${name}: ledger untouched`);
    }
    // 3. Unchanged catalogue growth is fine.
    const grown = T({ works: [work, { id: "W0002", title: "Other", scheme: "numeric" }], ledger });
    assert.equal(run(grown, "--check").code, 0);
    // 4. A ledgered ID may not just disappear; withdrawing it is the only way out, and it can never come back.
    const gone = T({ resources: [], ledger });
    assert.equal(run(gone, "--check").code, 1);
    assert.match(run(gone, "--check").out, /vanished without a withdrawal/);
    assert.equal(run(T({ resources: [], withdrawn: ["R0001"], ledger }), "--check").code, 0, "withdrawn: fine");
    const revived = run(T({ withdrawn: ["R0001"], ledger }), "--check");
    assert.equal(revived.code, 1);
    assert.match(revived.out, /withdrawn but is in the catalogue/);
    // 5. A ledger from another fingerprint version needs the deliberate rebaseline, and it first proves nothing changed.
    const v4 = { version: 4, works: { W0001: { fp: "", label: "Tanya" } }, resources: { R0001: { fp: "", label: "P: T" } } };
    const { legacy } = await import("./library-identity.mjs");
    v4.works.W0001.fp = legacy[4].work(work); v4.resources.R0001.fp = legacy[4].resource(res);
    const dv = T({ ledger: v4 });
    assert.equal(run(dv, "--check").code, 1, "refuses without --rebaseline");
    assert.match(run(dv, "--check").out, /--rebaseline/);
    assert.equal(run(dv, "--rebaseline").code, 0);
    assert.deepEqual(JSON.parse(rf(join(dv, "scripts/fixtures/library-id-baseline.json"), "utf8")), full([work], [res]));
    assert.equal(run(dv, "--rebaseline").code, 1, "cannot rebaseline twice");
    const moved = T({ resources: [{ ...res, url: "https://a.example/moved" }], ledger: v4 });
    const bad = run(moved, "--rebaseline");
    assert.equal(bad.code, 1, "a change under the old rules blocks the rebaseline");
    assert.match(bad.out, /changed meaning under the previous definition/);
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test("a withdrawn Sefer or resource shows as unavailable instead of vanishing or resolving", () => {
  const r = catalogue.resources[0];
  const without = { ...catalogue, resources: catalogue.resources.filter((x) => x.id !== r.id) };
  assert.equal(key.resolveKey(key.resourceKey(r.id), without), null);
  assert.ok(key.resolveKey(key.resourceKey(r.id), catalogue));
});

test("bookmarks: only canonical places inside a work's verified extent are accepted", () => {
  const rk = (id, s) => key.resolveKey(key.refKey(id, s), catalogue);
  const bavli = catalogue.works.filter((w) => w.scheme === "bavli");
  const g = bavli.find((w) => w.bounds?.lastDaf) ?? bavli[0];
  const last = g.bounds?.lastDaf;
  assert.ok(rk(g.id, "2a"), "first amud");
  if (last) {
    assert.ok(rk(g.id, last + "a"));
    assert.equal(rk(g.id, last + 1 + "a"), null, "past the last daf");
    assert.equal(rk(g.id, "999b"), null);
  }
  assert.equal(rk(g.id, "02a"), null, "leading zero is not canonical");
  assert.equal(rk(g.id, "2c"), null);
  assert.equal(rk(g.id, "0a"), null);
  const offset = bavli.find((w) => w.bounds?.firstDaf && w.bounds.firstDaf > 2);
  if (offset) assert.equal(rk(offset.id, "2a"), null, offset.title + " starts later than 2a");
  const n = catalogue.works.find((w) => w.scheme === "numeric" && !w.sections?.length && !w.subunits);
  assert.ok(n, "a plain numeric work exists");
  assert.ok(rk(n.id, "3:2"));
  assert.ok(rk(n.id, "150"));
  assert.equal(rk(n.id, "151"), null, "sanity ceiling on chapters");
  assert.equal(rk(n.id, "1:177"), null, "sanity ceiling on verses");
  assert.equal(rk(n.id, "03"), null, "leading zero");
  assert.equal(rk(n.id, "3::2"), null);
  assert.equal(rk(n.id, "1:2:3:4"), null);
  assert.equal(rk(n.id, "999"), null);
  const sectioned = catalogue.works.find((w) => w.sections?.length && w.scheme === "numeric");
  if (sectioned) assert.equal(rk(sectioned.id, "1"), null, "a number alone cannot name a place in a sectioned work");
  const portion = catalogue.works.find((w) => w.subunits);
  if (portion) assert.equal(rk(portion.id, "1:2"), null);
  assert.equal(key.resolveKey("ref:W0001@2a", { ...catalogue, works: [] }), null);
});

// ---------- My Shelf rules ----------

const row = (over) => ({ id: "i", item_key: "work:W0001", kind: "work", status: "saved", note: "", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", ...over });

test("statuses, kinds and notes are validated, never coerced", () => {
  assert.equal(shelf.parseStatus("learning"), "learning");
  assert.equal(shelf.parseStatus("LEARNING"), null);
  assert.equal(shelf.parseStatus(undefined), null);
  assert.equal(shelf.parseKindFilter("ref"), "ref");
  assert.equal(shelf.parseKindFilter("x"), null);
  assert.equal(shelf.cleanNote("  hello \r\n there "), "hello \n there");
  assert.equal(shelf.cleanNote("x".repeat(500)).length, 500);
  assert.equal(shelf.cleanNote("x".repeat(501)), null, "too long is refused, not cut");
  assert.equal(shelf.cleanNote(7), null);
  assert.equal(shelf.MAX_SHELF_ITEMS, 500);
});

test("the shelf and the database agree on the limits", () => {
  const sql = read("supabase/migrations/0064_learning_center_foundations.sql");
  assert.match(sql, /char_length\(note\) <= 500/);
  assert.match(sql, />= 500/);
  assert.match(sql, /status in \('saved', 'learning', 'done'\)/);
});

test("filtering, counting and continue-learning", () => {
  const rows = [
    row({ id: "a", status: "saved", updated_at: "2026-01-03T00:00:00Z" }),
    row({ id: "b", status: "learning", kind: "ref", updated_at: "2026-01-02T00:00:00Z" }),
    row({ id: "c", status: "learning", updated_at: "2026-01-04T00:00:00Z" }),
    row({ id: "d", status: "done", kind: "resource", updated_at: "2026-01-05T00:00:00Z" }),
  ];
  assert.deepEqual(shelf.filterShelf(rows, { status: "learning" }).map((r) => r.id), ["b", "c"]);
  assert.deepEqual(shelf.filterShelf(rows, { kind: "resource" }).map((r) => r.id), ["d"]);
  assert.equal(shelf.filterShelf(rows, {}).length, 4);
  assert.deepEqual(plain(shelf.shelfCounts(rows)), { all: 4, saved: 1, learning: 2, done: 1 });
  assert.deepEqual(shelf.continueLearning(rows).map((r) => r.id), ["c", "b"]);
  assert.deepEqual(shelf.recentFirst(rows).map((r) => r.id), ["d", "c", "a", "b"]);
  assert.equal(shelf.parsePage("3"), 3);
  assert.equal(shelf.parsePage("0"), 1);
  assert.equal(shelf.parsePage(["2"]), 2);
  assert.equal(shelf.parsePage("x"), 1);
});

// ---------- private settings ----------

test("settings are validated and time zones are real", () => {
  const ok = settings.validateSettings({ timezone: "Asia/Jerusalem", location: "israel", week_starts_on: "monday" });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.timezone, "Asia/Jerusalem");
  assert.equal(settings.validateSettings({ timezone: "Mars/Olympus", location: "israel", week_starts_on: "monday" }).error, "bad_timezone");
  assert.equal(settings.validateSettings({ timezone: "x".repeat(65), location: "israel", week_starts_on: "monday" }).error, "bad_timezone");
  assert.equal(settings.validateSettings({ timezone: "UTC", location: "mars", week_starts_on: "monday" }).error, "bad_location");
  assert.equal(settings.validateSettings({ timezone: "UTC", location: "israel", week_starts_on: "friday" }).error, "bad_week_start");
  assert.equal(settings.validateSettings(null).ok, false);
  assert.deepEqual(plain(settings.DEFAULT_SETTINGS), { timezone: "UTC", location: "diaspora", week_starts_on: "sunday" });
  const zones = settings.timeZoneChoices("Asia/Jerusalem");
  assert.ok(zones.includes("UTC") && zones.includes("Asia/Jerusalem"));
  assert.ok(settings.timeZoneChoices("Foo/Bar").includes("Foo/Bar"), "the member's saved zone is always offered");
});

// ---------- chavrusa matching ----------

test("a Sefer maps only to a real subject key, or to nothing", () => {
  const profile = read("src/lib/profile-options.ts");
  const topicKeys = [...profile.match(/TOPIC_KEYS = \[([\s\S]*?)\] as const/)[1].matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]);
  const seen = new Set();
  for (const w of catalogue.works) {
    const t = matching.topicForWork(w);
    if (t !== null) {
      assert.ok(topicKeys.includes(t), `${w.id} -> ${t} is a site subject`);
      seen.add(t);
    }
  }
  for (const expected of ["chumash", "gemara", "mishnah", "rambam", "tanya", "halacha"]) assert.ok(seen.has(expected), expected);
  assert.equal(matching.topicForWork({ id: "x", title: "Anything", category: "Unknown", collection: null }), null);
  assert.equal(matching.browseHrefForTopic("gemara"), "/browse?topic=gemara");
  assert.equal(matching.browseHrefForTopic(null), "/browse");
});

// ---------- four-locale copy ----------

test("every Learning string exists in all four languages, with matching placeholders", () => {
  const msgs = Object.fromEntries(["en", "he", "fr", "es"].map((l) => [l, JSON.parse(read(`messages/${l}.json`))]));
  const base = Object.keys(msgs.en.Learning).sort();
  assert.ok(base.length > 60);
  const holders = (s) => [...s.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]).sort().join(",");
  for (const l of ["he", "fr", "es"]) {
    assert.deepEqual(Object.keys(msgs[l].Learning).sort(), base, `${l} has the same keys`);
    for (const k of base) {
      assert.ok(msgs[l].Learning[k].trim().length > 0, `${l}.${k} is not empty`);
      assert.equal(holders(msgs[l].Learning[k]), holders(msgs.en.Learning[k]), `${l}.${k} placeholders`);
    }
    assert.ok(msgs[l].Nav.myLearning, `${l} nav label`);
  }
  assert.ok(msgs.en.Nav.myLearning);
});

test("every translation key the Learning pages use exists", () => {
  const en = JSON.parse(read("messages/en.json")).Learning;
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(path.join(root, d))) {
      const p = `${d}/${f}`;
      if (statSync(path.join(root, p)).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(f)) files.push(p);
    }
  };
  walk("src/app/[locale]/(member)/learning");
  walk("src/components/learning");
  files.push("src/lib/learning-center/display.ts");
  const used = new Set();
  for (const f of files) {
    if (read(f).includes('"Plans"') || /\/plans\//.test(f) || /Plan[A-Z]\w*\.tsx$/.test(f)) continue; // My Plans has its own namespace, checked in test-learning-plans.mjs
    for (const m of read(f).matchAll(/\bt\("([A-Za-z]+)"/g)) used.add(m[1]);
    for (const m of read(f).matchAll(/\blt\("([A-Za-z]+)"/g)) used.add(m[1]);
  }
  for (const f of ["src/app/[locale]/library/[work]/page.tsx", "src/app/[locale]/library/resources/page.tsx"]) {
    for (const m of read(f).matchAll(/\blt\("([A-Za-z]+)"/g)) used.add(m[1]);
  }
  const KIND = ["itemWork", "itemResource", "itemPathway", "itemRef"];
  for (const k of KIND) used.add(k);
  const missing = [...used].filter((k) => !(k in en));
  assert.deepEqual(missing, []);
});

// ---------- migration 0064, static checks ----------

test("migration 0064 keeps learning data owner-only", () => {
  const sql = read("supabase/migrations/0064_learning_center_foundations.sql");
  for (const table of ["learning_settings", "shelf_items"]) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
    assert.match(sql, new RegExp(`revoke all on public\\.${table} from anon, authenticated`));
    assert.doesNotMatch(sql, new RegExp(`grant[^;]*on public\\.${table} to anon`));
  }
  for (const m of sql.matchAll(/create policy[\s\S]*?;/g)) {
    assert.match(m[0], /to authenticated/, "every policy names its role");
    assert.match(m[0], /\(select auth\.uid\(\)\) = (id|user_id)/, "every policy is scoped to the owner");
  }
  assert.match(sql, /references public\.profiles\(id\) on delete cascade/g);
  assert.equal((sql.match(/references public\.profiles\(id\) on delete cascade/g) || []).length, 2, "both tables cascade on account deletion");
  // Members get read and delete only; every write goes through a validated function behind the database gate.
  assert.doesNotMatch(sql, /grant[^;]*\b(insert|update|truncate)\b[^;]*to authenticated/i, "no direct insert/update/truncate grant");
  assert.doesNotMatch(sql, /create policy[^;]*for (insert|update|all)/i, "no direct write policy");
  assert.match(sql, /learning_center_enabled\(\)/);
  assert.match(sql, /insert into private\.feature_flags[\s\S]*?false[\s\S]*?on conflict[\s\S]*?do nothing/i, "ships closed; a re-run never changes the gate");
  assert.doesNotMatch(sql.replace(/^\s*--.*$/gm, ""), /update private\.feature_flags/i, "the migration itself never opens the gate");
  assert.doesNotMatch(sql, /profiles\s+add column/i, "nothing private is added to profiles");
  assert.match(sql, /private\.may_interact\(\)/);
  // The key shape is the same rule in the database and the application (also asserted byte-for-byte above).
  assert.equal((sql.match(/security definer/gi) || []).length >= 4, true);
  assert.equal((sql.match(/set search_path\s*=\s*''/g) || []).length >= 6, true, "every function pins an empty search_path");
});

// ---------- API routes, static checks ----------

test("every Learning API route goes through the guard and never uses the service role", () => {
  const dir = "src/app/api/learning";
  const routes = [];
  const walk = (d) => {
    for (const f of readdirSync(path.join(root, d))) {
      const p = `${d}/${f}`;
      if (statSync(path.join(root, p)).isDirectory()) walk(p);
      else if (f === "route.ts") routes.push(p);
    }
  };
  walk(dir);
  assert.equal(routes.length, 7);
  for (const r of routes) {
    const src = read(r);
    assert.match(src, /learningApi\(request, (true|false)(, \{ ownerRights: true \})?\)/, r);
    assert.doesNotMatch(src, /console\.error\([^)]*\.message/, `${r} never logs database messages (they can echo a member's text)`);
    assert.doesNotMatch(src, /\.from\("(shelf_items|learning_settings|learning_programs)"\)\s*\.(insert|upsert|update)/, `${r} writes only through the database functions`);
    if (!r.endsWith("shelf/route.ts") && !r.endsWith("plans/search/route.ts")) assert.match(src, /\.rpc\("learning_/, `${r} uses a database function`);
    assert.doesNotMatch(src, /supabase\/admin|createAdminClient/, `${r} runs as the member`);
    for (const m of src.matchAll(/export async function (POST|PUT|PATCH|DELETE)[\s\S]*?learningApi\(request, (true|false)/g)) {
      assert.equal(m[2], "true", `${r} ${m[1]} must check the origin`);
    }
  }
  // Every answer from every route (errors included) is private and uncacheable.
  for (const r of [...routes, "src/lib/learning-center/server.ts"]) {
    for (const m of read(r).matchAll(/NextResponse\.json\([^;]*;/g)) assert.match(m[0], /noStore/, `${r}: ${m[0].slice(0, 80)} lacks Cache-Control: private, no-store`);
  }
  assert.match(read("src/app/api/learning/export/route.ts"), /\.\.\.noStore/);
  const server = read("src/lib/learning-center/server.ts").replace(/\r\n/g, "\n");
  assert.match(server, /learningCenterEnabled\(\)/);
  assert.doesNotMatch(server, /console\.error\([^)]*\.message/, "no private-content-bearing error logs");
  // Only the member's own download and delete-all stay reachable while the feature is off.
  const open = routes.filter((r) => read(r).includes("ownerRights: true")).sort();
  assert.deepEqual(open, ["src/app/api/learning/data/route.ts", "src/app/api/learning/export/route.ts"]);
  // A failed read is an error, never an empty shelf or an empty export.
  assert.match(server, /throw new LearningDataError/);
  assert.match(read("src/app/api/learning/export/route.ts"), /status: 500/);
});

test("a member's own data page works while the feature is off; Library saved-state failures are never shown as empty", () => {
  const page = read("src/app/[locale]/(member)/learning/your-data/page.tsx");
  assert.match(page, /requireOwner\(/);
  assert.doesNotMatch(page, /requireMember|learningCenterEnabled/);
  const pageLib = read("src/lib/learning-center/page.ts");
  assert.match(pageLib, /export async function requireOwner/);
  assert.match(pageLib, /requireMember[\s\S]*?learningCenterEnabled\(\)\) notFound\(\)/);
  const server = read("src/lib/learning-center/server.ts");
  const ctx = server.slice(server.indexOf("export async function learningLibraryContext"));
  assert.match(ctx, /if \(error\) \{[\s\S]*?return null;/, "a failed saved-state read hides Save controls instead of showing an empty shelf");
  assert.doesNotMatch(ctx, /catch \{\s*return \{ signedIn: false/, "a failure is not reported as signed-out");
  const controls = read("src/components/learning/DataControls.tsx");
  assert.match(controls, /<button[^>]*onClick=\{download\}/, "download is a button that reports failure");
  assert.doesNotMatch(controls, /<a href="\/api\/learning\/export"/, "no bare download link that would save an error response");
  assert.match(controls, /Escape/);
  assert.match(controls, /\.focus\(\)/);
});

const stagingMod = await import(new URL("./staging/learning-center-staging-check.mjs", import.meta.url));
const REF_OK = "abcdefghijklmnopqrst";
const stagingCfg = { allow: [REF_OK], productionRefs: ["pjlzngbaroswqgcvynro"], localStack: false };

test("the staging check is guarded: explicit confirmation, never production, never a service-role key, no schema changes", () => {
  const s = read("scripts/staging/learning-center-staging-check.mjs");
  const code = s.replace(/^\s*\/\/.*$/gm, "");
  assert.match(s, /LC_STAGING_I_CONFIRM_THIS_IS_NOT_PRODUCTION/);
  assert.match(s, /LC_STAGING_PROJECT_REF/, "the URL must match an explicitly named staging project");
  assert.match(s, /lc-staging-\$\{who\.toLowerCase\(\)\}-\$\{runId\}@example\.com/, "only one-shot synthetic accounts on a reserved domain");
  assert.match(s, /LC_STAGING_RUN_ID/, "a new run id for every run");
  assert.match(s, /freshAccount\(j\.user\?\.created_at\)/, "accounts must be freshly created");
  assert.match(s, /staging-projects\.json/, "project must be in the committed allowlist");
  assert.match(s, /redirect: "error"/, "no request may follow a redirect");
  assert.match(s, /must have distinct ids/, "distinct account ids");
  assert.match(s, /cleanup verified/, "a pass requires verified cleanup");
  // Cleanup and resets delete only the recorded keys and settings row, scoped to the account id: no check-then-delete race.
  assert.match(code, /async function deleteOwn/);
  assert.match(code, /shelf_items\?user_id=eq\.\$\{c\.uid\}&item_key=in\./);
  assert.match(code, /await deleteOwn\(c\);\s*const after = await rpc\(c, "learning_export"\)/, "the final cleanup is the targeted one");
  assert.equal((code.match(/await guardedDeleteAll\(/g) ?? []).length, 2, "account-wide delete-all runs only in the two tests whose subject is delete-all");
  assert.doesNotMatch(code, /service_role|SERVICE_ROLE|apply_migration|create table|alter table/i);
  assert.doesNotMatch(code, /await rpc\([a-z]+, "learning_delete_all"\); await rpc/, "no destructive pre-cleanup");
  // Every delete-all in the tests goes through the guard, except the one racing call whose rows are this run's own.
  assert.equal((code.match(/"learning_delete_all"/g) ?? []).length, 3, "raw delete-all calls: the guard itself, the racing test, and the helper list");
  assert.ok(!/test-.*\.mjs$/.test("learning-center-staging-check.mjs"), "named so `node --test scripts/test-*.mjs` never runs it");
});

test("staging allowlist: every approved ref is well-formed, unique and never a production project", () => {
  const cfg = JSON.parse(read("scripts/staging/staging-projects.json"));
  assert.ok(Array.isArray(cfg.refs) && Array.isArray(cfg.productionRefs) && cfg.productionRefs.length >= 1);
  assert.equal(new Set(cfg.refs).size, cfg.refs.length, "no duplicates");
  for (const ref of cfg.refs) {
    assert.match(ref, /^[a-z0-9]{20}$/, "ref format");
    assert.ok(!cfg.productionRefs.map((p) => p.toLowerCase()).includes(ref.toLowerCase()), `${ref} is a production project`);
  }
});

test("staging target validation: only the exact approved https origin passes", () => {
  const v = (url, ref = REF_OK, cfg = stagingCfg) => stagingMod.validateTarget(url, ref, cfg);
  assert.equal(v(`https://${REF_OK}.supabase.co`), `https://${REF_OK}.supabase.co`);
  assert.equal(v(`https://${REF_OK}.supabase.co/`), `https://${REF_OK}.supabase.co`);
  for (const bad of [
    `https://${REF_OK}.supabase.co/rest/v1`, `https://${REF_OK}.supabase.co/?a=1`, `https://${REF_OK}.supabase.co/#x`,
    `https://user:pw@${REF_OK}.supabase.co/`, `http://${REF_OK}.supabase.co/`, `https://${REF_OK}.supabase.co:8443/`,
    `https://${REF_OK}.supabase.co.evil.example/`, `https://evil.example/${REF_OK}`, "not a url",
    "https://pjlzngbaroswqgcvynro.supabase.co/", "https://chavrusalink.com/",
  ]) assert.throws(() => v(bad), /refusing/, bad);
  assert.throws(() => v("https://aaaaaaaaaaaaaaaaaaaa.supabase.co/", "aaaaaaaaaaaaaaaaaaaa"), /not in scripts\/staging/, "unlisted project");
  assert.throws(() => v(`https://${REF_OK}.supabase.co/`, "pjlzngbaroswqgcvynro"), /refusing/, "production ref even when typed as the ref");
  assert.throws(() => v(`https://${REF_OK}.supabase.co/`, REF_OK, { ...stagingCfg, allow: [] }), /not in scripts\/staging/, "empty allowlist approves nothing");
});

test("staging target validation: a local stack is only the exact CLI origin and needs explicit consent", () => {
  const local = { ...stagingCfg, allow: [], localStack: true };
  assert.equal(stagingMod.validateTarget("http://127.0.0.1:54321", "x", local), "http://127.0.0.1:54321");
  assert.equal(stagingMod.validateTarget("http://localhost:54321/", "x", local), "http://localhost:54321");
  assert.throws(() => stagingMod.validateTarget("http://127.0.0.1:54321", "x", { ...local, localStack: false }), /LC_STAGING_LOCAL_STACK/);
  for (const bad of ["http://127.0.0.1:9999", "http://localhost:54321/api", "http://127.0.0.1", "https://127.0.0.1:54321", "http://localhost.evil.example:54321", "http://127.0.0.1:54321/?x=1"])
    assert.throws(() => stagingMod.validateTarget(bad, "x", local), /refusing/, bad);
});

test("staging accounts are one-shot: the address carries the run id and the account is under 24 hours old", () => {
  assert.equal(stagingMod.oneShotEmail("A", "run12345abc"), "lc-staging-a-run12345abc@example.com");
  const now = Date.parse("2026-12-14T12:00:00Z");
  assert.equal(stagingMod.freshAccount("2026-12-14T09:00:00Z", now), true);
  assert.equal(stagingMod.freshAccount("2026-12-13T11:59:00Z", now), false, "older than 24 hours");
  assert.equal(stagingMod.freshAccount("2026-12-14T13:00:00Z", now), false, "created in the future");
  assert.equal(stagingMod.freshAccount(undefined, now), false);
  assert.equal(stagingMod.freshAccount("not a date", now), false);
});

test("staging empty-account proof is strict: HTTP 200, empty items and settings exactly null", () => {
  const ok = { status: 200, json: { items: [], settings: null } };
  assert.equal(stagingMod.emptyExport(ok), true);
  for (const bad of [
    { status: 500, json: { items: [], settings: null } }, { status: 404, json: null }, { status: 200, json: null },
    { status: 200, json: { items: [] } }, { status: 200, json: { items: [], settings: undefined } },
    { status: 200, json: { items: [{ item_key: "work:W0001" }], settings: null } },
    { status: 200, json: { items: [], settings: { timezone: "UTC" } } }, { status: 200, json: { items: "x", settings: null } },
  ]) assert.equal(stagingMod.emptyExport(bad), false, JSON.stringify(bad));
});

test("the Your Data link is independent of the feature flag, reuses existing text, and sits on My Profile, the privacy policy and the 18+ screen", () => {
  const link = read("src/components/learning/YourDataLink.tsx");
  const code = link.replace(/^\s*\/\/.*$/gm, "");
  assert.match(code, /learningStorageState/, "availability comes from the storage, not the flag");
  assert.match(code, /=== "absent"\) return null/, "hidden only when the tables do not exist");
  assert.doesNotMatch(code, /if \(!learningCenterEnabled\(\)\) return null/, "a disabled feature must not hide the member's data rights");
  assert.match(code, /t\("yourDataH"\)/);
  assert.match(code, /href="\/learning\/your-data"/);
  assert.doesNotMatch(code, /<[a-zA-Z][^>]*>\s*[A-Za-z][^<{]*</, "no hardcoded visible text");
  for (const p of ["src/app/[locale]/(member)/profile/page.tsx", "src/app/[locale]/privacy/page.tsx", "src/app/[locale]/(member)/confirm-age/page.tsx"]) assert.match(read(p), /<YourDataLink/, p);
  const server = read("src/lib/learning-center/server.ts");
  assert.match(server, /PGRST205/);
  assert.match(server, /isMissingStorage\(error\)\) return NextResponse\.json\(\{ error: "not_found" \}/, "functions missing before the migration answer 404, not 500");
  assert.match(read("src/app/[locale]/(member)/learning/your-data/page.tsx"), /learningStorageState\(\)\) === "absent"\) notFound\(\)/);
});

const guard = loadLearning("request-guard");
const mkReq = (h, body) => new Request("https://chavrusalink.com/api/learning/shelf", { method: "POST", headers: h, body });

test("the origin check refuses another site, another scheme and anything that does not say it is ours", () => {
  const mk = (h, url = "https://chavrusalink.com/api/learning/shelf") => ({ url, headers: new Headers(h) });
  const H = "chavrusalink.com";
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "https://chavrusalink.com" })), true);
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "https://CHAVRUSALINK.com" })), true, "host case is not significant");
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "http://chavrusalink.com" })), false, "same host on the other scheme");
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "https://chavrusalink.com:8443" })), false, "same host on another port");
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "https://user:pw@chavrusalink.com" })), false);
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "https://chavrusalink.com/path" })), false, "an Origin never has a path");
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "ftp://chavrusalink.com" })), false);
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "https://evil.example" })), false);
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "https://chavrusalink.com.evil.example" })), false);
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "null" })), false);
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "not a url" })), false);
  assert.equal(guard.sameOrigin(mk({ origin: "https://chavrusalink.com" })), false, "no Host header");
  // Behind a proxy the public scheme is the forwarded one; a local http server accepts only its own http origin.
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "https://chavrusalink.com", "x-forwarded-proto": "https" }, "http://chavrusalink.com/x")), true);
  assert.equal(guard.sameOrigin(mk({ host: H, origin: "http://chavrusalink.com", "x-forwarded-proto": "https" }, "http://chavrusalink.com/x")), false);
  assert.equal(guard.sameOrigin(mk({ host: "localhost:3131", origin: "http://localhost:3131" }, "http://localhost:3131/x")), true);
  assert.equal(guard.sameOrigin(mk({ host: "localhost:3131", origin: "https://localhost:3131" }, "http://localhost:3131/x")), false);
  assert.equal(guard.sameOrigin(mk({ host: H, "sec-fetch-site": "same-origin" })), true);
  assert.equal(guard.sameOrigin(mk({ host: H, "sec-fetch-site": "cross-site" })), false);
  assert.equal(guard.sameOrigin(mk({ host: H, "sec-fetch-site": "same-site" })), false);
  assert.equal(guard.sameOrigin(mk({ host: H, "sec-fetch-site": "none" })), false);
  assert.equal(guard.sameOrigin(mk({ host: H })), false, "no Origin and no Fetch Metadata");
});

test("JSON media type: exactly application/json, optionally with a UTF-8 charset", () => {
  for (const ok of ["application/json", "Application/JSON", "application/json; charset=utf-8", "application/json;charset=UTF-8", 'application/json; charset="utf-8"']) assert.equal(guard.isJsonContentType(ok), true, ok);
  for (const bad of [null, "", "application/jsonp", "application/json-patch+json", "application/vnd.api+json", "application/jsonx", "text/json", "application/json; charset=latin1", "application/json; boundary=x", "application/json,text/plain", "xapplication/json"]) assert.equal(guard.isJsonContentType(bad), false, String(bad));
});

test("write bodies must be small JSON objects, measured in real UTF-8 bytes", async () => {
  const j = { "content-type": "application/json" };
  assert.deepEqual(plain(await guard.readJson(mkReq(j, '{"a":1}'))), { a: 1 });
  assert.equal(await guard.readJson(mkReq({ "content-type": "text/plain" }, '{"a":1}')), null, "form/plain posts are refused");
  assert.equal(await guard.readJson(mkReq({ "content-type": "application/jsonp" }, '{"a":1}')), null, "not a prefix match");
  assert.equal(await guard.readJson(mkReq({ "content-type": "application/x-www-form-urlencoded" }, "a=1")), null);
  assert.equal(await guard.readJson(mkReq(j, "[1]")), null);
  assert.equal(await guard.readJson(mkReq(j, "null")), null);
  assert.equal(await guard.readJson(mkReq(j, "{bad")), null);
  assert.equal(await guard.readJson(mkReq(j, JSON.stringify({ n: "x".repeat(guard.MAX_BODY_BYTES) }))), null);
  // Characters are not bytes: 3,000 Hebrew letters are 6,000 bytes (inside the limit), 5,000 are 10,000 bytes (outside it),
  // although 5,000 characters is under 8,192.
  assert.ok(await guard.readJson(mkReq(j, JSON.stringify({ n: "א".repeat(3000) }))));
  assert.equal(await guard.readJson(mkReq(j, JSON.stringify({ n: "א".repeat(5000) }))), null, "5,000 two-byte characters = 10,000 bytes");
  assert.equal(await guard.readJson(mkReq(j, JSON.stringify({ n: "😀".repeat(2500) }))), null, "four-byte characters");
  // A body with no declared length is still capped while it is read, and a false length does not help.
  const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"n":"' + "x".repeat(guard.MAX_BODY_BYTES))); c.enqueue(new TextEncoder().encode('"}')); c.close(); } });
  assert.equal(await guard.readJson(new Request("https://chavrusalink.com/x", { method: "POST", headers: j, body: stream, duplex: "half" })), null);
  assert.equal(await guard.readJson(mkReq({ ...j, "content-length": "5" }, JSON.stringify({ n: "x".repeat(guard.MAX_BODY_BYTES) }))), null);
  assert.equal(await guard.readJson(mkReq({ ...j, "content-length": "abc" }, '{"a":1}')), null, "a malformed length is refused");
  // Invalid UTF-8 is refused instead of being silently repaired.
  const bad = new Request("https://chavrusalink.com/x", { method: "POST", headers: j, body: new Uint8Array([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]) });
  assert.equal(await guard.readJson(bad), null);
});

test("ids from the browser must be UUIDs", () => {
  assert.equal(guard.isUuid("0b9e4f0e-83a6-4c1f-9a43-2f4d4f2b6a10"), true);
  for (const bad of ["s1", "", "1 or 1=1", "0b9e4f0e83a64c1f9a432f4d4f2b6a10", null, 5]) assert.equal(guard.isUuid(bad), false);
});

test("notes are plain text: control characters are refused, line breaks kept", () => {
  assert.equal(shelf.cleanNote("a\u0000b"), null);
  assert.equal(shelf.cleanNote("a\u001bb"), null);
  assert.equal(shelf.cleanNote("line one\nline two"), "line one\nline two");
});

test("Library pages stay public: saved state is a request-time prop, and the feature is behind the switch", () => {
  const work = read("src/app/[locale]/library/[work]/page.tsx");
  assert.match(work, /learningLibraryContext\(\)/);
  assert.match(work, /lc && saveLabels/);
  assert.match(read("src/components/NavBar.tsx"), /learningCenterEnabled\(\)/);
  for (const p of ["page.tsx", "shelf/page.tsx", "settings/page.tsx"]) {
    assert.match(read(`src/app/[locale]/(member)/learning/${p}`), /requireMember\(/, p);
    assert.match(read(`src/app/[locale]/(member)/learning/${p}`), /noindex: true/, p);
  }
  assert.match(read("src/lib/learning-center/page.ts"), /notFound\(\)/);
  assert.equal(existsSync(path.join(root, "src/app/[locale]/(member)/learning/layout.tsx")), true);
});
