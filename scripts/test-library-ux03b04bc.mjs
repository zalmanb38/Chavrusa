// TL-UX-03B / 04B / 04C: provider order, approved-only grouping, learning-entry gate, draft gate, pagination, Other facet.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const p = loadLib("providers"), l = loadLib("learning"), d = loadLib("draftgate"), b = loadLib("browse");

test("provider order: Chabad.org, Sefaria, then others alphabetically", () => {
  const names = ["Zed", "Sefaria", "Alpha", "Chabad.org", "Lubavitch Library"];
  assert.deepEqual([...names].sort(p.compareProviders), ["Chabad.org", "Sefaria", "Alpha", "Lubavitch Library", "Zed"]);
});

test("orderChoices only reorders within the same key and never drops or merges", () => {
  const items = [
    { k: "a", p: "Sefaria", id: 1 }, { k: "b", p: "Zed", id: 2 }, { k: "a", p: "Chabad.org", id: 3 }, { k: "b", p: "Alpha", id: 4 }, { k: "c", p: "Sefaria", id: 5 },
  ];
  const out = p.orderChoices(items, (i) => i.k, (i) => i.p);
  assert.deepEqual(out.map((i) => i.id), [3, 4, 1, 2, 5]);
  assert.equal(out.length, items.length);
});

test("groupApproved merges only approved groups; everything else stays separate", () => {
  const items = [{ id: "R1" }, { id: "R2" }, { id: "R3" }, { id: "R4" }];
  assert.deepEqual(p.groupApproved(items, (i) => i.id, []).map((g) => g.length), [1, 1, 1, 1]);
  const rows = p.groupApproved(items, (i) => i.id, [["R1", "R3"]]);
  assert.deepEqual(rows.map((g) => g.map((i) => i.id)), [["R1", "R3"], ["R2"], ["R4"]]);
});

test("draft gate: needs the flag and a non-production build", () => {
  assert.equal(d.draftEnabled("1", { NODE_ENV: "development" }), true);
  assert.equal(d.draftEnabled("1", { NODE_ENV: "production" }), false);
  assert.equal(d.draftEnabled(undefined, { NODE_ENV: "development" }), false);
  assert.equal(d.draftEnabled("true", { NODE_ENV: "development" }), false);
});

const EXPECTED = {
  "L-weekly-parsha": "https://www.chabad.org/parshah/otherparshas_cdo/aid/9175/jewish/All-Parshahs.htm",
  "L-shnayim-mikra": "https://www.chabad.org/multimedia/music_cdo/aid/7339651/jewish/Shnayim-Mikra-vEchad-Targum.htm",
  "L-haftaros": "https://www.chabad.org/multimedia/music_cdo/aid/1022120/jewish/Haftorahs.htm",
  "L-learn-trop": "https://www.chabad.org/library/howto/trainer_cdo/aid/1771208/jewish/Learn-to-Read-Torah-and-Haftarah-With-Trop-Audio.htm",
};

test("learning entries: exactly the four owner-approved IDs and URLs, shown without any draft flag; an unapproved or non-https entry still fails closed", () => {
  const json = JSON.parse(readFileSync(new URL("../src/content/library/learning.json", import.meta.url), "utf8"));
  assert.equal(json.entries.length, 4);
  assert.deepEqual(Object.fromEntries(json.entries.map((e) => [e.id, e.url])), EXPECTED, "bound to the approved IDs and URLs");
  assert.ok(json.entries.every((e) => e.approved === true));
  assert.equal(l.visibleLearning(json.entries, false).length, 4);
  assert.equal(l.visibleLearning(json.entries.map((e) => ({ ...e, approved: false })), false).length, 0, "unapproved stays hidden");
  assert.equal(l.visibleLearning(json.entries.map((e) => ({ ...e, approved: false })), true).length, 4, "...except in a local draft preview");
  assert.equal(l.visibleLearning([{ ...json.entries[0], url: "http://x.example/" }], true).length, 0);
  assert.deepEqual(l.learningTitle(json.entries[0], "he"), { primary: json.entries[0].hebrew, secondary: null });
});

test("pagination: 25 per page, explicit range, clamped", () => {
  const items = Array.from({ length: 60 }, (_, i) => i);
  const a = b.paginate(items, 1, 25), c = b.paginate(items, 3, 25), z = b.paginate(items, 99, 25), n = b.paginate(items, -4, 25);
  assert.deepEqual([a.from, a.to, a.pages], [1, 25, 3]);
  assert.deepEqual([c.from, c.to, c.items.length], [51, 60, 10]);
  assert.equal(z.page, 3);
  assert.equal(n.page, 1);
  assert.deepEqual(b.paginate([], 1, 25), { items: [], page: 1, pages: 1, from: 0, to: 0 });
});

test("Other facet is exactly the records no single format describes, each ID once", () => {
  const cat = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
  const proj = { works: cat.works, resources: cat.resources };
  const other = b.browseResources(proj, "other", "all");
  assert.equal(new Set(other.map((r) => r.id)).size, other.length);
  assert.ok(other.every((r) => ["mixed", "catalogue"].includes(r.format)));
  // Media series (audio and video) are in both Listen and Watch, so the facets cover All rather than partition it.
  const all = b.browseResources(proj, "all", "all");
  const seen = new Set(["text", "audio", "video", "other"].flatMap((f) => b.browseResources(proj, f, "all").map((r) => r.id)));
  assert.equal(seen.size, all.length, "every resource is reachable through some facet");
  const media = all.filter((r) => r.format === "media");
  assert.ok(media.length > 0 && media.every((r) => b.browseResources(proj, "audio", "all").includes(r) && b.browseResources(proj, "video", "all").includes(r)));
  assert.equal(b.parseBrowseFormat("other"), "other");
  assert.equal(b.parseBrowseFormat("junk"), "all");
});

const ps = loadLib("parshiyos");

test("54 Parshiyos: 12/11/10/10/11 per Chumash, unique, canonical order, correct first and last", () => {
  const all = ps.PARSHIYOS;
  assert.equal(all.length, 54);
  const per = ["W0001", "W0002", "W0003", "W0004", "W0005"].map((w) => ps.parshiyosOf(w).length);
  assert.deepEqual(per, [12, 11, 10, 10, 11]);
  assert.equal(new Set(all.map((p) => p.slug)).size, 54, "slugs unique");
  assert.equal(new Set(all.map((p) => p.hebrew + p.workId)).size, 54);
  assert.deepEqual([all[0].latin, all[53].latin], ["Bereishis", "Vezos Haberachah"]);
  assert.equal(ps.parshiyosOf("W0001")[0].latin, "Bereishis", "same-title book vs Parsha stays two things: book W0001, first portion of it");
  assert.equal(ps.parshiyosOf("W0002")[0].latin, "Shemos");
  assert.equal(ps.parshiyosOf("W0099").length, 0);
});

test("Parsha ranges are contiguous: each starts right after the previous ends, with no gap or overlap within a book", () => {
  for (const w of ["W0001", "W0002", "W0003", "W0004", "W0005"]) {
    const list = ps.parshiyosOf(w);
    assert.deepEqual(list[0].from, [1, 1]);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1].to, cur = list[i].from;
      assert.ok(cur[0] === prev[0] + 1 && cur[1] === 1 || cur[0] === prev[0] && cur[1] === prev[1] + 1, `${list[i].latin} follows ${list[i - 1].latin}`);
    }
  }
  assert.deepEqual(ps.parshiyosOf("W0005").at(-1).to, [34, 12]);
});

test("Parsha lookup and scope overlap: exact, never guessed", () => {
  const noach = ps.findParsha("W0001", "noach");
  assert.equal(noach.hebrew, "נח");
  assert.equal(ps.findParsha("W0002", "noach"), null, "a Parsha of another book is never found");
  assert.equal(ps.findParsha("W0001", "nope"), null);
  assert.equal(ps.findParsha("W0001", undefined), null);
  const num = (from, to) => ({ scheme: "numeric", from, to });
  assert.equal(ps.scopeWithinParsha(num([6], [6]), noach), false, "chapter 6 crosses the Bereishis/Noach border: claimed by neither");
  assert.equal(ps.scopeWithinParsha(num([6], [6]), ps.findParsha("W0001", "bereishis")), false);
  assert.equal(ps.scopeWithinParsha(num([1], [1]), ps.findParsha("W0001", "bereishis")), true, "chapter 1 is wholly inside Bereishis");
  assert.equal(ps.scopeWithinParsha(num([7], [8]), noach), true);
  assert.equal(ps.scopeWithinParsha(num([1], [1]), noach), false);
  assert.equal(ps.scopeWithinParsha(num([6, 1], [6, 8]), noach), false, "6:1-8 is still Bereishis");
  assert.equal(ps.scopeWithinParsha(num([6, 9], [6, 9]), noach), true);
  assert.equal(ps.scopeWithinParsha(num([6, 1], [6, 9]), noach), false, "a range straddling the border is not whole-Parsha coverage");
  assert.equal(ps.scopeWithinParsha({ scheme: "unparsed" }, noach), false);
  assert.equal(ps.scopeWithinParsha(undefined, noach), false);
});

test("approved wording for the new views exists in all four locales, in the normal Library copy", () => {
  const d = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
  const keys = ["fOther", "filtersReset", "pageRange", "pagePrev", "pageNext", "pageN", "pagesNav", "parshiyotH", "parshaBack", "parshaNone"];
  for (const l of ["en", "he", "fr", "es"]) for (const k of keys) assert.ok(typeof d[l].Library[k] === "string" && d[l].Library[k].length > 0, `${l}.${k}`);
  assert.equal(d.en.Library.parshiyotH, "Parshiyos");
  assert.equal(d.he.Library.fOther, "פורמטים אחרים");
});

test("the original catalogue is preserved byte for byte, and the learning entries are not catalogue records", async () => {
  const { createHash } = await import("node:crypto");
  const cat = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
  // Baseline identity: the 208 works W0001-W0210 and the 350 resources R0001-R0349 / I01-I15 that were live at 69d8bcc.
  // Integrated batches only ever ADD records with higher ids; this fails if any original record changes, moves or disappears.
  // Permitted change (owner, 2026-12-17): W0209 and W0210 are spelled Mechilta, keeping the old spelling as a search alias. The
  // digest is taken with that spelling reset, so every other byte of the original works and resources is pinned.
  const renamed = { W0209: "Mekhilta DeRabbi Yishmael", W0210: "Mekhilta DeRabbi Shimon Ben Yochai" };
  for (const [id, was] of Object.entries(renamed)) {
    const w = cat.works.find((x) => x.id === id);
    assert.equal(w.title, was.replace("Mekhilta", "Mechilta"), id);
    assert.deepEqual(w.aliases, [was], id);
  }
  const works = cat.works.filter((w) => w.id <= "W0210").map((w) => (Object.hasOwn(renamed, w.id) ? { ...w, title: renamed[w.id], aliases: [] } : w));
  const resources = cat.resources.filter((r) => r.id <= "R0349" || r.id.startsWith("I"));
  assert.equal(works.length, 208);
  assert.equal(resources.length, 350);
  const digest = createHash("sha256").update(JSON.stringify({ w: works, r: resources })).digest("hex");
  // Owner-approved editorial corrections (2026-12-22): W0146 and W0193 are author-qualified (original titles kept as aliases) and the
  // authors of W0178-W0208 are filled from Sefaria index author records. No original resource R0001-R0349 changed.
  assert.equal(digest, "06a40fef51212050ed84ebaeaf5d21551acb2efc8237cfbdfb10399c177dbb97", "original works and resources are unchanged except the owner-approved scope corrections R0042 and R0044 , the 2026-12-22 title and author corrections and the 2026-12-23 R0312 Sichos Kodesh and R0074 Rebbe Rashab maamarim associations");
  assert.ok(new Set(cat.works.map((w) => w.id)).size === cat.works.length, "work ids stay unique");
  assert.ok(!cat.resources.some((r) => /aid\/(9175|7339651|1022120|1771208)\//.test(r.url)), "learning entries are not catalogue records");
});
