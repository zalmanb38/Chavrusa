// Derived reference links: acceptance checks A2-A5 (offline, against the verified structure table). Run: node --test scripts/test-library-reference-links.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const rl = loadLib("referencelinks");
const wv = loadLib("workview");
const S = JSON.parse(readFileSync(new URL("../src/content/library/structures.json", import.meta.url), "utf8"));
const cat = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
const work = (id) => ({ id });
const num = (workId, ...parts) => ({ scheme: "numeric", workId, parts });
const bav = (workId, daf, amud) => ({ scheme: "bavli", workId, daf, amud });
const byCat = (c, pred = () => true) => cat.works.filter((w) => w.category === c && pred(w));

test("every structure belongs to a catalogue work and its slug equals that work's Sefaria landing", () => {
  const land = new Map();
  for (const r of cat.resources) for (const a of r.associations) if (a.relationship === "work_landing" && r.provider === "Sefaria") land.set(a.workId, decodeURIComponent(r.url.replace("https://www.sefaria.org/", "")));
  for (const [id, e] of Object.entries(S.works)) {
    assert.ok(cat.works.some((w) => w.id === id), id);
    assert.match(e.slug, /^[A-Za-z0-9_,'()\-]{1,80}$/, id);
    if (land.has(id)) assert.equal(e.slug, land.get(id), `${id}: slug must equal the catalogue landing`);
  }
});

test("A2: Tanach, every book, every chapter and every verse is addressable; one past each bound is refused", () => {
  const books = byCat("Tanach");
  assert.equal(books.length, 39);
  let chapters = 0, verses = 0;
  for (const w of books) {
    const e = S.works[w.id];
    assert.equal(e.kind, "chapter-verse", w.title);
    e.chapters.forEach((n, i) => {
      const c = i + 1; chapters++;
      const l = rl.deriveReferenceLink(work(w.id), num(w.id, c), S);
      assert.equal(l.url, `https://www.sefaria.org/${e.slug}.${c}`);
      for (let v = 1; v <= n; v++) { verses++; assert.ok(rl.deriveReferenceLink(work(w.id), num(w.id, c, v), S), `${w.title} ${c}:${v}`); }
      assert.equal(rl.deriveReferenceLink(work(w.id), num(w.id, c, n + 1), S), null, `${w.title} ${c}:${n + 1}`);
    });
    assert.equal(rl.deriveReferenceLink(work(w.id), num(w.id, e.chapters.length + 1), S), null);
  }
  assert.equal(chapters, 929);
  assert.equal(verses, 23206);
});

test("A3: Mishnah, every tractate, chapter and mishnah", () => {
  let chapters = 0, mishnayos = 0;
  for (const w of byCat("Mishnah", (x) => S.works[x.id])) {
    const e = S.works[w.id];
    e.chapters.forEach((n, i) => { chapters++; for (let m = 1; m <= n; m++) { mishnayos++; assert.ok(rl.deriveReferenceLink(work(w.id), num(w.id, i + 1, m), S)); } assert.equal(rl.deriveReferenceLink(work(w.id), num(w.id, i + 1, n + 1), S), null); });
  }
  assert.equal(byCat("Mishnah", (x) => S.works[x.id]).length, 63);
  assert.equal(chapters, 525);
  assert.equal(mishnayos, 4192);
});

test("A4: Bavli every amud inside the verified extent links; outside it does not. Yerushalmi chapter and halacha.", () => {
  let amudim = 0;
  const bavli = cat.works.filter((w) => w.scheme === "bavli");
  assert.equal(bavli.length, 37);
  for (const w of bavli) {
    const e = S.works[w.id]; assert.equal(e.kind, "amud");
    const lo = e.first[0] * 2 + (e.first[1] === "b" ? 1 : 0), hi = e.last[0] * 2 + (e.last[1] === "b" ? 1 : 0);
    for (let i = lo; i <= hi; i++) { amudim++; assert.ok(rl.deriveReferenceLink(work(w.id), bav(w.id, Math.floor(i / 2), i % 2 ? "b" : "a"), S)); }
    for (const i of [lo - 1, hi + 1]) assert.equal(rl.deriveReferenceLink(work(w.id), bav(w.id, Math.floor(i / 2), i % 2 ? "b" : "a"), S), null);
    if (w.bounds) assert.deepEqual([w.bounds.lastDaf, w.bounds.lastAmud], e.last, `${w.id}: catalogue bounds agree with the structure`);
  }
  assert.equal(amudim, 5350);
  let ch = 0, hal = 0;
  for (const w of cat.works.filter((x) => S.works[x.id]?.kind === "chapter-halacha")) {
    S.works[w.id].chapters.forEach((n, i) => { ch++; for (let h = 1; h <= n; h++) { hal++; assert.ok(rl.deriveReferenceLink(work(w.id), num(w.id, i + 1, h), S)); } assert.equal(rl.deriveReferenceLink(work(w.id), num(w.id, i + 1, n + 1), S), null); });
  }
  assert.equal(ch, 297);
  assert.equal(hal, 2211);
});

test("A5: exact scope only, unsupported shapes and unknown works yield nothing, never a whole-Sefer fallback", () => {
  const g = "W0001";
  const l = rl.deriveReferenceLink(work(g), num(g, 50, 26), S);
  assert.deepEqual(JSON.parse(JSON.stringify(l.scope)), { scheme: "numeric", from: [50, 26], to: [50, 26] });
  assert.equal(l.url, "https://www.sefaria.org/Genesis.50.26");
  assert.equal(rl.deriveReferenceLink(work(g), num(g, 1, 1, 1), S), null, "three-part place");
  assert.equal(rl.deriveReferenceLink(work(g), { ...num(g, 1), section: "x" }, S), null, "section request");
  assert.equal(rl.deriveReferenceLink(work(g), { ...num(g, 1), portion: 2 }, S), null, "portion request");
  assert.equal(rl.deriveReferenceLink(work(g), bav(g, 2, "a"), S), null, "wrong scheme for the work");
  assert.equal(rl.deriveReferenceLink(work("W0178"), num("W0178", 1, 1), S), null, "Shulchan Aruch has no verified structure yet: nothing claimed");
  assert.equal(rl.deriveReferenceLink(work(g), num(g, 0), S), null);
  assert.equal(rl.deriveReferenceLink(work(g), num(g, 1.5, 1), S), null);
  // injected slug is refused
  const evil = { ...S, works: { X: { slug: "Genesis/../../evil", kind: "chapter-verse", chapters: [5] } } };
  assert.equal(rl.deriveReferenceLink(work("X"), num("X", 1), evil), null);
});

test("a derived link is never a catalogue resource and never changes the page's resource counts", () => {
  const w = cat.works.find((x) => x.id === "W0001");
  const without = wv.buildWorkView(cat, w, { ref: "1:1" });
  const withLink = wv.buildWorkView(cat, w, { ref: "1:1" }, S);
  assert.equal(withLink.ranked.length, without.ranked.length);
  assert.deepEqual(withLink.formatCounts, without.formatCounts);
  assert.ok(withLink.derived && withLink.derived.url === "https://www.sefaria.org/Genesis.1.1");
  assert.equal(cat.resources.some((r) => r.id.startsWith("derived:")), false);
  assert.equal(wv.buildWorkView(cat, w, { ref: "50:27" }, S).refStatus, "out-of-range");
  assert.equal(wv.buildWorkView(cat, w, { ref: "50:27" }, S).derived, null);
});
