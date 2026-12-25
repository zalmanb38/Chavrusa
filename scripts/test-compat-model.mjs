// Test matrix for the proposed private compatibility scorer (src/lib/compat/model.ts). Runs with plain node (type stripping).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tierFor, BONUS, VISIBLE_TIERS } from "../src/lib/compat/model.ts";

const ans = (general = {}, subjects = {}, extra = {}) => ({ v: 1, general, subjects, ...extra });
const side = (answers, level = "intermediate") => ({ answers, level });
const G = "gemara";
const T = (a, b, s = G) => [tierFor(a, b, s), tierFor(b, a, s)];

const reader = ans({ role: { own: ["read_aloud"], want: "complement", important: true }, pace: { own: ["slow"], want: "same" }, depth: { own: ["pshat"], want: "same" } });
const listener = ans({ role: { own: ["listen"], want: "complement", important: true }, pace: { own: ["slow"], want: "same" }, depth: { own: ["pshat"], want: "same" } });

test("complementary reading and listening is a strong fit in both directions", () => {
  assert.deepEqual(T(side(reader), side(listener)), ["strong", "strong"]);
});
test("identical preferences are not automatically rewarded beyond a satisfied ask", () => {
  const same = ans({ role: { own: ["read_aloud"], want: "complement" }, pace: { own: ["slow"], want: "same" } });
  // two readers who each asked for a listener: the ask is NOT met, so identical answers are not strong
  assert.notEqual(tierFor(side(same), side(same), G), "strong");
  const alt = ans({ role: { own: ["read_aloud", "explain"], want: "same" }, pace: { own: ["slow"], want: "same" }, depth: { own: ["iyun"], want: "same" } });
  assert.equal(tierFor(side(alt), side(alt), G), "strong"); // alternating partners who asked for "similar"
});
test("girsa learner who wants iyun pairs well with an iyun learner who offers help", () => {
  const a = ans({ depth: { own: ["girsa"], want: "deeper" }, pace: { own: ["moderate"], want: "same" } }, {}, { improve: ["iyun"] });
  const b = ans({ depth: { own: ["iyun"] }, pace: { own: ["moderate"], want: "same" } }, {}, { offer: ["iyun"] });
  assert.equal(tierFor(side(a), side(b), G), "strong");
});
test("different experience levels can satisfy both goals", () => {
  const learner = ans({ experience: { own: [], want: "more" }, pace: { own: ["slow"], want: "same" } });
  const helper = ans({ experience: { own: [], want: "less" }, pace: { own: ["slow"], want: "same" } });
  assert.deepEqual(T(side(learner, "beginner"), side(helper, "advanced")), ["strong", "strong"]);
});
test("conflicting pace that matters a lot is tension, never an exclusion", () => {
  const slow = ans({ pace: { own: ["slow"], want: "same", important: true }, role: { own: ["listen"], want: "same" } });
  const fast = ans({ pace: { own: ["fast"], want: "same", important: true }, role: { own: ["listen"], want: "same" } });
  assert.deepEqual(T(side(slow), side(fast)), ["tension", "tension"]);
  assert.ok(BONUS.tension > -0.1);
});
test("one-direction incompatibility is tension once there is enough evidence, even if the other side is happy", () => {
  const picky = ans({ pace: { own: ["fast"], want: "same", important: true }, depth: { own: ["iyun"], want: "same" }, role: { own: ["explain"], want: "complement" } });
  const easy = ans({ pace: { own: ["slow"], want: "same" }, depth: { own: ["iyun"], want: "same" }, role: { own: ["ask"], want: "any" } });
  assert.equal(tierFor(side(picky), side(easy), G), "tension");
  assert.equal(tierFor(side(easy), side(picky), G), "tension");
});
test("anti-inference floor: a single answered question never produces a tier", () => {
  const one = ans({ pace: { own: ["slow"], want: "same", important: true } });
  assert.equal(tierFor(side(one), side(ans({ pace: { own: ["slow"] } })), G), "neutral");
  assert.equal(tierFor(side(one), side(ans({ pace: { own: ["fast"] } })), G), "neutral");
  const rashi = ans({}, { gemara: { sources: ["rashi"] } });
  assert.equal(tierFor(side(rashi), side(ans({}, { gemara: { sources: ["rashi"] } })), G), "neutral");
});
test("subject overrides apply only to their subject", () => {
  const a = ans({ depth: { own: ["girsa"], want: "same" }, pace: { own: ["moderate"], want: "same" } }, { chassidus: { overrides: { depth: { own: ["iyun"], want: "same" } } } });
  const b = ans({ depth: { own: ["iyun"], want: "same" }, pace: { own: ["moderate"], want: "same" } });
  assert.notEqual(tierFor(side(a), side(b), "gemara"), "strong"); // girsa vs iyun in Gemara
  assert.equal(tierFor(side(a), side(b), "chassidus"), "strong"); // iyun vs iyun in Chassidus
});
test("flexible answers stay neutral", () => {
  const flex = ans({ pace: { own: ["flexible"], want: "any" }, depth: { own: ["flexible"], want: "any" } });
  assert.equal(tierFor(side(flex), side(reader), G), "neutral");
  const fussy = ans({ pace: { own: ["slow"], want: "same", important: true } });
  assert.equal(tierFor(side(fussy), side(ans({ pace: { own: ["flexible"] } })), G), "neutral");
});
test("skipping the questionnaire changes nothing", () => {
  assert.deepEqual(T(side(null), side(reader)), ["neutral", "neutral"]);
  assert.deepEqual(T(side(null), side(null)), ["neutral", "neutral"]);
  assert.equal(BONUS.neutral, 0);
});
test("partially completed answers count only what is answered", () => {
  const partial = ans({ pace: { own: ["slow"], want: "same" } });
  assert.equal(tierFor(side(partial), side(partial), G), "neutral"); // two items in all: too little evidence to say anything about the other member
  const two = ans({ pace: { own: ["slow"], want: "same" }, depth: { own: ["pshat"], want: "same" } });
  assert.equal(tierFor(side(two), side(two), G), "strong"); // four satisfied asks across both sides
});
test("different Meforshim never create tension, only lift", () => {
  const base = { pace: { own: ["slow"], want: "same" } };
  const a = ans(base, { gemara: { sources: ["rashi", "tosfos"] } });
  const b = ans(base, { gemara: { sources: ["maharsha"] } });
  assert.notEqual(tierFor(side(a), side(b), G), "tension");
  const c = ans(base, { gemara: { sources: ["rashi", "maharsha"] } });
  assert.equal(tierFor(side(a), side(c), G), "strong");
});
test("main-text-only vs Rashi and Tosfos is a mild mismatch, not tension", () => {
  const a = ans({}, { gemara: { sources: ["main_only"] } });
  const b = ans({}, { gemara: { sources: ["rashi", "tosfos"] } });
  assert.equal(tierFor(side(a), side(b), G), "neutral");
});
test("improve/offer ability pairing is directional", () => {
  const a = ans({}, {}, { improve: ["language"], offer: ["iyun"] });
  const b = ans({}, {}, { improve: ["iyun"], offer: ["language"] });
  const items = tierFor(side(a), side(b), G);
  assert.equal(items, "neutral"); // two items in all: below the evidence floor
  const c = ans({ pace: { own: ["slow"], want: "same" }, depth: { own: ["pshat"], want: "same" } }, {}, { improve: ["language"], offer: ["iyun"] });
  const d = ans({ pace: { own: ["slow"], want: "same" }, depth: { own: ["pshat"], want: "same" } }, {}, { improve: ["iyun"], offer: ["language"] });
  assert.equal(tierFor(side(c), side(d), G), "strong");
});
test("only positive tiers are ever visible", () => {
  assert.deepEqual([...VISIBLE_TIERS], ["strong", "good"]);
});
test("output is only a tier string: no answer text can leak through the scorer", () => {
  const out = tierFor(side(reader), side(listener), G);
  assert.match(out, /^(strong|good|neutral|tension)$/);
});
