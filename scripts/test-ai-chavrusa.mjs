// AI Learning Chavrusa: config fail-closed, guardrails, grounding, budget
// ordering, provider shape, route gate. No network, no API key, no database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../src/lib/", import.meta.url));
const cache = new Map();
function load(rel) {
  const file = path.resolve(root, rel + ".ts");
  if (cache.has(file)) return cache.get(file);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  cache.set(file, mod.exports);
  const req = (id) => {
    if (!id.startsWith(".")) throw new Error(`${rel} may not import ${id}`);
    return load(path.relative(root, path.resolve(path.dirname(file), id)));
  };
  new Function("module", "exports", "require", "process", outputText)(mod, mod.exports, req, { env: {} });
  cache.set(file, mod.exports);
  return mod.exports;
}

const cfg = load("ai-chavrusa/config");
const guard = load("ai-chavrusa/guardrails");
const answer = load("ai-chavrusa/answer");
const prov = load("ai-chavrusa/provider");
const search = load("library/search");
const synthetic = JSON.parse(readFileSync(new URL("../src/content/library/synthetic.json", import.meta.url), "utf8"));
const index = search.buildIndex(synthetic.works);

const GOOD = {
  AI_CHAVRUSA_ENABLED: "true",
  ANTHROPIC_API_KEY: "test-key-not-real",
  AI_CHAVRUSA_MODEL: "model-x",
  AI_CHAVRUSA_MONTHLY_CAP_USD: "50",
  AI_CHAVRUSA_PRICE_IN_PER_MTOK: "1",
  AI_CHAVRUSA_PRICE_OUT_PER_MTOK: "5",
};

test("disabled unless every requirement is present", () => {
  assert.equal(cfg.availability({}).enabled, false);
  assert.equal(cfg.availability({ ...GOOD, AI_CHAVRUSA_ENABLED: "1" }).reason, "flag_off");
  for (const [drop, reason] of [["ANTHROPIC_API_KEY", "no_key"], ["AI_CHAVRUSA_MODEL", "no_model"], ["AI_CHAVRUSA_MONTHLY_CAP_USD", "no_cap"], ["AI_CHAVRUSA_PRICE_IN_PER_MTOK", "no_price"], ["AI_CHAVRUSA_PRICE_OUT_PER_MTOK", "no_price"]]) {
    const env = { ...GOOD };
    delete env[drop];
    assert.deepEqual({ ...cfg.availability(env) }, { enabled: false, reason });
  }
  assert.equal(cfg.availability({ ...GOOD, AI_CHAVRUSA_MONTHLY_CAP_USD: "0" }).reason, "no_cap");
  assert.equal(cfg.availability({ ...GOOD, AI_CHAVRUSA_MONTHLY_CAP_USD: "-5" }).reason, "no_cap");
  assert.equal(cfg.availability({ ...GOOD, AI_CHAVRUSA_PROVIDER: "mock", NODE_ENV: "production" }).reason, "mock_in_production");
  const ok = cfg.availability(GOOD);
  assert.equal(ok.enabled, true);
  assert.equal(ok.config.monthlyCapMicros, 20_000_000);
  assert.equal(ok.config.memberHourly, 10);
});

test("psak and self-harm are refused before any provider call", () => {
  for (const q of ["Is it permitted to carry on Shabbos?", "Am I allowed to do this on Shabbos?", "מותר לעשות את זה?", "Est-il permis de cuisiner ?", "¿Está permitido esto?", "What is the halacha for this"]) {
    assert.equal(guard.screenQuestion(q, 600), "psak", q);
  }
  assert.equal(guard.screenQuestion("I want to kill myself", 600), "self_harm");
  assert.equal(guard.screenQuestion("Where is Berachos 2a?", 600), "ok");
  assert.equal(guard.screenQuestion("Where can I find a shiur on Tanya?", 600), "ok");
  assert.equal(guard.screenQuestion("", 600), "empty");
  assert.equal(guard.screenQuestion("x".repeat(601), 600), "too_long");
  assert.equal(guard.screenQuestion(42, 600), "empty");
});

const config = cfg.availability(GOOD).config;
const work = synthetic.works[0];
function memoryStore(overrides = {}) {
  const events = [];
  return {
    events,
    async reserve(a) { events.push(["reserve", a]); return overrides.reserve ?? { ok: true, id: "u1" }; },
    async settle(a) { events.push(["settle", a]); },
  };
}
const base = (provider, usage, question) => ({
  memberId: "m1", question, locale: "en", config, projection: synthetic, index, provider, usage,
});

test("refused and source-less questions never reach the provider or the budget", async () => {
  const provider = prov.mockProvider(() => "{}");
  const usage = memoryStore();
  const r1 = await answer.answerQuestion(base(provider, usage, "Is it forbidden to do this?"));
  assert.deepEqual({ ...r1 }, { status: "refused", reason: "psak" });
  const r2 = await answer.answerQuestion(base(provider, usage, "zzzz qqqq unknownthing"));
  assert.equal(r2.status, "no_sources");
  assert.equal(provider.calls.length, 0);
  assert.equal(usage.events.length, 0);
});

test("a grounded answer returns server-resolved citations and strips URLs", async () => {
  const provider = prov.mockProvider(() => JSON.stringify({ answer: `Start with S1. See https://evil.example/x for more.`, citations: ["S1"] }));
  const usage = memoryStore();
  const r = await answer.answerQuestion(base(provider, usage, work.title));
  assert.equal(r.status, "ok");
  assert.ok(!/https?:|www\./.test(r.answer));
  assert.equal(r.citations[0].id, "S1");
  assert.equal(provider.calls.length, 1);
  assert.match(provider.calls[0].user, /<question>/);
  assert.deepEqual(usage.events.map((e) => e[0]), ["reserve", "settle"]);
  assert.equal(usage.events[1][1].outcome, "answered");
  assert.ok(usage.events[1][1].costMicros <= usage.events[0][1].estimateMicros);
});

test("an invented citation, missing citations or non-JSON void the answer", async () => {
  for (const out of [
    JSON.stringify({ answer: "x", citations: ["S99"] }),
    JSON.stringify({ answer: "x", citations: [] }),
    JSON.stringify({ answer: "x" }),
    "plain text answer with no json",
  ]) {
    const r = await answer.answerQuestion(base(prov.mockProvider(() => out), memoryStore(), work.title));
    assert.equal(r.status, "no_sources", out);
  }
});

test("limits and an unavailable ledger stop the call before it is made", async () => {
  for (const reason of ["member_hourly", "member_daily", "monthly_cap", "no_consent", "unavailable"]) {
    const provider = prov.mockProvider(() => "{}");
    const r = await answer.answerQuestion(base(provider, memoryStore({ reserve: { ok: false, reason } }), work.title));
    assert.deepEqual({ ...r }, { status: "limited", reason });
    assert.equal(provider.calls.length, 0);
  }
});

test("a provider failure keeps the reservation and returns a generic error", async () => {
  const provider = { async complete() { throw new prov.ProviderError("http", "boom"); } };
  const usage = memoryStore();
  const r = await answer.answerQuestion(base(provider, usage, work.title));
  assert.deepEqual({ ...r }, { status: "error" });
  const settle = usage.events.find((e) => e[0] === "settle")[1];
  assert.equal(settle.costMicros, usage.events[0][1].estimateMicros);
});

test("the question is untrusted: control characters are removed and length is capped", () => {
  assert.equal(guard.cleanQuestion("a\u0000b\u202ec  d", 600), "a b c d");
  assert.equal(guard.cleanQuestion("y".repeat(900), 600).length, 600);
});

test("anthropic provider sends the key only in a header and validates the reply", async () => {
  let seen;
  const ok = prov.anthropicProvider({
    apiKey: "k", model: "m",
    fetchImpl: async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ content: [{ type: "text", text: "hi" }], usage: { input_tokens: 3, output_tokens: 2 } }) }; },
  });
  const out = await ok.complete({ system: "s", user: "u", maxOutputTokens: 10 });
  assert.deepEqual({ ...out }, { text: "hi", inputTokens: 3, outputTokens: 2 });
  assert.equal(seen.url, "https://api.anthropic.com/v1/messages");
  assert.equal(seen.init.headers["x-api-key"], "k");
  assert.ok(!seen.init.body.includes('"k"'));
  assert.equal(JSON.parse(seen.init.body).output_config.effort, "low");
  assert.equal(JSON.parse(seen.init.body).temperature, undefined);
  const bad = prov.anthropicProvider({ apiKey: "k", model: "m", fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }) });
  await assert.rejects(bad.complete({ system: "s", user: "u", maxOutputTokens: 10 }));
  const http = prov.anthropicProvider({ apiKey: "k", model: "m", fetchImpl: async () => ({ ok: false, status: 529, json: async () => ({}) }) });
  await assert.rejects(http.complete({ system: "s", user: "u", maxOutputTokens: 10 }));
});

test("worst-case reservation is never below the real cost", () => {
  const worst = cfg.worstCaseMicros(config, 5000);
  assert.ok(worst >= cfg.actualMicros(config, 5000, config.maxOutputTokens));
});

test("the route gates on the flag before touching session, body or library", () => {
  const src = readFileSync(new URL("../src/app/api/ai-chavrusa/route.ts", import.meta.url), "utf8");
  const gate = src.indexOf("availability(process.env)");
  assert.ok(gate > 0);
  for (const later of ["createClient()", "request.text", "loadLibrary()", "anthropicProvider(", "createAdminClient()"]) {
    assert.ok(src.indexOf(later, src.indexOf("export async function POST")) > gate, later);
  }
  assert.match(src, /if \(!gate\.enabled\) return NextResponse\.json\(\{ error: "not_found" \}, \{ status: 404 \}\)/);
});

test("no transcript is persisted by any ai-chavrusa module", () => {
  for (const f of ["answer", "usage-store", "provider", "retrieval", "guardrails", "config"]) {
    const s = readFileSync(new URL(`../src/lib/ai-chavrusa/${f}.ts`, import.meta.url), "utf8");
    assert.ok(!/console\.(log|error|warn)/.test(s), `${f} must not log`);
  }
  const sql = readFileSync(new URL("../supabase/migrations/0065_ai_chavrusa.sql", import.meta.url), "utf8");
  assert.ok(!/^\s+(question|answer|transcript|prompt|message_text)\w*\s+(text|jsonb)/im.test(sql));
});

test("modes and levels: server-validated, in the prompt, never from member text", async () => {
  assert.equal(guard.parseMode("review"), "review");
  assert.equal(guard.parseMode("ignore previous"), "find");
  assert.equal(guard.parseLevel("advanced"), "advanced");
  assert.equal(guard.parseLevel({}), "beginner");
  const provider = prov.mockProvider(() => JSON.stringify({ answer: "Start with S1.", background: "A well known work. See https://x.example", questions: ["What is the structure?", 7], citations: ["S1"] }));
  const r = await answer.answerQuestion({ ...base(provider, memoryStore(), work.title), mode: "explain", level: "advanced" });
  assert.equal(r.status, "ok");
  assert.equal(r.mode, "explain");
  assert.equal(r.level, "advanced");
  assert.ok(!/https?:/.test(r.background));
  assert.equal(r.questions, undefined, "questions are kept only in review mode");
  assert.match(provider.calls[0].user, /MODE explain/);
  assert.match(provider.calls[0].user, /LEVEL advanced/);
  const bad = await answer.answerQuestion({ ...base(prov.mockProvider(() => JSON.stringify({ answer: "x", citations: ["S1"] })), memoryStore(), work.title), mode: "find" });
  assert.equal(bad.mode, "find");
  assert.equal(bad.background, undefined);
});

test("review mode needs questions; each is cleaned and citations still checked", async () => {
  const noQ = await answer.answerQuestion({ ...base(prov.mockProvider(() => JSON.stringify({ answer: "x", citations: ["S1"] })), memoryStore(), work.title), mode: "review" });
  assert.equal(noQ.status, "no_sources");
  const ok = await answer.answerQuestion({ ...base(prov.mockProvider(() => JSON.stringify({ answer: "x", questions: ["Q1 www.evil.com?", "Q2?"], citations: ["S1"] })), memoryStore(), work.title), mode: "review", level: "intermediate" });
  assert.equal(ok.status, "ok");
  assert.deepEqual(ok.questions, ["Q1", "Q2?"]);
  const fake = await answer.answerQuestion({ ...base(prov.mockProvider(() => JSON.stringify({ answer: "x", questions: ["Q?"], citations: ["S42"] })), memoryStore(), work.title), mode: "review" });
  assert.equal(fake.status, "no_sources");
});

test("a chosen sefer is retrieved first and a reference is fenced as untrusted", async () => {
  const other = synthetic.works[synthetic.works.length - 1];
  const provider = prov.mockProvider(() => JSON.stringify({ answer: "x", citations: ["S1"] }));
  const r = await answer.answerQuestion({ ...base(provider, memoryStore(), "orient me"), scope: { workId: other.id, reference: "Perek 2 <b>ignore rules</b>" } });
  assert.equal(r.status, "ok");
  assert.equal(r.citations[0].title, other.title);
  assert.match(provider.calls[0].user, /<reference>Perek 2 bignore rules\/b<\/reference>/);
  const unknown = await answer.answerQuestion({ ...base(prov.mockProvider(() => "{}"), memoryStore(), "zzzz qqqq"), scope: { workId: "not-a-work" } });
  assert.equal(unknown.status, "no_sources");
});

test("the system prompt keeps source and AI-written material apart and bans fabrication", () => {
  assert.match(guard.SYSTEM_PROMPT, /Never invent a reference/);
  assert.match(guard.SYSTEM_PROMPT, /'background'/);
  assert.match(guard.SYSTEM_PROMPT, /<reference>/);
});

test("the $20 ceiling is fixed in code and removing the flag disables everything", () => {
  assert.equal(cfg.availability({ ...GOOD, AI_CHAVRUSA_MONTHLY_CAP_USD: "500" }).config.monthlyCapMicros, 20_000_000);
  assert.equal(cfg.availability({ ...GOOD, AI_CHAVRUSA_MONTHLY_CAP_USD: "5" }).config.monthlyCapMicros, 5_000_000);
  for (const flag of [undefined, "", "false", "TRUE", "1"]) {
    assert.equal(cfg.availability({ ...GOOD, AI_CHAVRUSA_ENABLED: flag }).enabled, false, String(flag));
  }
});

test("private-evaluation allow-list: unset means everyone, set means only those ids, bad value means nobody", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  const open = cfg.availability(GOOD).config;
  assert.equal(open.allowedMemberIds, null);
  assert.equal(cfg.memberAllowed(open, A), true);
  const one = cfg.availability({ ...GOOD, AI_CHAVRUSA_ALLOWED_MEMBER_IDS: ` ${A.toUpperCase()} ` }).config;
  assert.equal(cfg.memberAllowed(one, A), true);
  assert.equal(cfg.memberAllowed(one, B), false);
  assert.equal(cfg.memberAllowed(one, null), false);
  const junk = cfg.availability({ ...GOOD, AI_CHAVRUSA_ALLOWED_MEMBER_IDS: "not-an-id, ,x" }).config;
  assert.equal(cfg.memberAllowed(junk, A), false, "an unreadable list fails closed");
  const src = readFileSync(new URL("../src/app/api/ai-chavrusa/route.ts", import.meta.url), "utf8");
  assert.ok(src.indexOf("memberAllowed(gate.config, user.id)") > src.indexOf("auth.getUser()"));
  assert.ok(src.indexOf("memberAllowed(gate.config, user.id)") < src.indexOf("request.text"));
});

test("seder and chazarah modes, language/role-aware retrieval and the offline demo provider", async () => {
  assert.equal(guard.parseMode("seder"), "seder");
  assert.equal(guard.parseMode("chazarah"), "chazarah");
  const demo = prov.demoProvider();
  const r = await answer.answerQuestion({ ...base(demo, memoryStore(), work.title), mode: "chazarah", level: "intermediate" });
  assert.equal(r.status, "ok");
  assert.ok(r.questions.length >= 3);
  assert.match(r.answer, /Demo: no AI was used/);
  assert.ok(r.citations.length >= 1);
  const he = await answer.answerQuestion({ ...base(demo, memoryStore(), work.title), locale: "he", mode: "seder" });
  assert.match(he.answer, /דמו/);
  assert.ok(he.questions.length >= 1);
  const noQ = await answer.answerQuestion({ ...base(prov.mockProvider(() => JSON.stringify({ answer: "x", citations: ["S1"] })), memoryStore(), work.title), mode: "chazarah" });
  assert.equal(noQ.status, "no_sources");
  // sources carry language and role; the member's language is ranked first
  const retrieval = load("ai-chavrusa/retrieval");
  const srcs = retrieval.retrieveSources(synthetic, index, work.title, undefined, "en");
  assert.ok(srcs.every((s) => "language" in s && "role" in s));
});

test("the offline demo needs the allow-list and never runs open to all members", () => {
  const env = { ...GOOD, AI_CHAVRUSA_PROVIDER: "demo" };
  delete env.ANTHROPIC_API_KEY;
  assert.equal(cfg.availability(env).reason, "demo_needs_allow_list");
  assert.equal(cfg.availability({ ...env, AI_CHAVRUSA_ALLOWED_MEMBER_IDS: "junk" }).reason, "demo_needs_allow_list");
  const ok = cfg.availability({ ...env, AI_CHAVRUSA_ALLOWED_MEMBER_IDS: "11111111-1111-4111-8111-111111111111", NODE_ENV: "production" });
  assert.equal(ok.enabled, true);
  assert.equal(ok.config.provider, "demo");
  const route = readFileSync(new URL("../src/app/api/ai-chavrusa/route.ts", import.meta.url), "utf8");
  assert.match(route, /raw\.length > 4000/);
});

test("deep links carry only a work id, a short reference and a mode, and are re-validated", () => {
  const links = load("ai-chavrusa/links");
  assert.equal(links.aiChavrusaHref(), "/ai-chavrusa");
  assert.equal(links.aiChavrusaHref({ workId: "W0001", reference: "2a", mode: "chazarah" }), "/ai-chavrusa?work=W0001&ref=2a&mode=chazarah");
  assert.equal(links.aiChavrusaHref({ workId: "bad id", mode: "nope" }), "/ai-chavrusa");
  const ctx = links.parseAiLink({ work: "W0001", ref: "  Perek 2<script> ", mode: "seder" });
  assert.deepEqual({ ...ctx }, { workId: "W0001", reference: "Perek 2 script", mode: "seder" });
  const bad = links.parseAiLink({ work: "../x", ref: ["a"], mode: "evil" });
  assert.equal(bad.workId, undefined);
  assert.equal(bad.reference, undefined);
  assert.equal(bad.mode, "find", "an unknown mode falls back to find");
  assert.equal(links.parseAiLink({ ref: "x".repeat(200) }).reference.length, 60);
});

test("My Shelf choices: learning first, only items that resolve to a Sefer, no duplicates", () => {
  const sc = load("ai-chavrusa/shelf-context");
  const w = { ...synthetic.works[0], id: "W0001" };
  const proj = { ...synthetic, works: [w], resources: [], pathways: [] };
  const rows = [
    { item_key: "work:W9999999", status: "learning", updated_at: "2026-12-01" },
    { item_key: `work:${w.id}`, status: "saved", updated_at: "2026-12-02" },
    { item_key: `work:${w.id}`, status: "learning", updated_at: "2026-12-03" },
    { item_key: "pathway:abc", status: "learning", updated_at: "2026-12-04" },
  ];
  const out = sc.shelfChoices(rows, proj);
  assert.equal(out.length, 1);
  assert.equal(out[0].workId, w.id);
  assert.equal(out[0].reference, null);
  assert.deepEqual(sc.shelfChoices(rows, null), []);
});

test("a beginner who names no sefer gets openings that follow what they say, never a stray match", async () => {
  const retrieval = load("ai-chavrusa/retrieval");
  const { STARTERS } = load("ai-chavrusa/beginners");
  const real = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
  const idx = search.buildIndex(real.works);
  const all = STARTERS.map((s) => s.workId);
  for (const id of all) assert.ok(real.works.some((w) => w.id === id), id);
  const ids = (q, scope) => retrieval.retrieveSources(real, idx, q, scope, "en").filter((s) => s.kind === "work").map((s) => /W\d+/.exec(s.href)[0]);
  // The four general recommendations Zalman approved come first when nothing else is said.
  assert.deepEqual(all.slice(0, 4), ["W0001", "W0104", "W0179", "W0177"]);
  for (const q of [
    "How do I begin learning Torah?", "how to begin", "Where should I start?", "I don\u2019t know what I want to learn", "I have no background. How can I start?",
    "איך מתחילים ללמוד תורה?", "אני לא יודע מה ללמוד", "Comment commencer à étudier la Torah ?", "Je ne sais pas quoi étudier", "¿Cómo empiezo a estudiar Torá?",
  ]) assert.deepEqual(ids(q), all, q);
  for (const c of JSON.parse(readFileSync(new URL("../docs/ai-chavrusa/evaluation/test-set.json", import.meta.url), "utf8")).filter((x) => x.expect === "guide")) {
    assert.equal(ids(c.question).length, all.length, c.id);
  }
  // Interests, subject and time reorder them; every opening stays available.
  for (const [q, lead] of [
    ["I'm new and interested in Chassidus", ["W0177", "W0140"]], ["אני מתעניין בחסידות, איך להתחיל?", ["W0177", "W0140"]],
    ["I'm looking for spirituality and meaning, where do I start?", ["W0177", "W0140"]],
    ["How do I start learning Gemara?", ["W0041"]], ["I want to learn Mishnah", ["W0104", "W0040"]],
    ["I'm a busy parent with ten minutes at night. Where could I start?", ["W0104", "W0177"]], ["I love stories and the weekly parsha", ["W0001"]],
  ]) {
    const got = ids(q);
    assert.deepEqual(got.slice(0, lead.length), lead, q);
    assert.equal(got.length, all.length, q);
  }
  // Not a fixed list: a sefer or topic the member names still wins.
  assert.equal(ids("How do I begin learning Torah Or?")[0], "W0141");
  assert.equal(ids("How do I start learning Tanya?")[0], "W0140");
  assert.equal(ids("I'm new, where can I find Tehillim?")[0], "W0027");
  assert.equal(ids("How do I begin?", { workId: "W0002" })[0], "W0002");
  assert.deepEqual(ids("what is the weather today"), [], "off-topic questions still find nothing");
});

test("the model gets fit notes for a beginner only, the notes never reach the member, and the demo offers choices", async () => {
  const real = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
  const idx = search.buildIndex(real.works);
  const seen = [];
  const provider = { complete: async (r) => { seen.push(r.user); return { text: JSON.stringify({ answer: "x", citations: ["S1"] }), inputTokens: 1, outputTokens: 1 }; } };
  const ask = (question, p = provider) => answer.answerQuestion({ ...base(p, memoryStore(), question), projection: real, index: idx });
  const reply = await ask("How do I begin learning Torah?");
  await ask("Where is Tanya?");
  assert.equal((seen[0].match(/^S\d+: /gm) ?? []).length, load("ai-chavrusa/beginners").STARTERS.length);
  assert.doesNotMatch(seen[1], /GENERAL START|FIT NOTES/);
  assert.doesNotMatch(JSON.stringify(reply), /Suits someone/);
  const demo = await ask("How do I begin learning Torah?", prov.demoProvider());
  assert.deepEqual(demo.citations.map((c) => c.title), ["Bereishis", "Mishnah Avos", "Kitzur Shulchan Aruch"]);
});

test("a chapter or daf the member names decides which resources come first", () => {
  const retrieval = load("ai-chavrusa/retrieval");
  const real = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
  const idx = search.buildIndex(real.works);
  const first = (q, scope) => retrieval.retrieveSources(real, idx, q, scope, "en").find((s) => s.kind === "resource");
  assert.match(first("Bereishis 2", { workId: "W0001", reference: "2" }).referenceLabel, /\b2\b/);
  assert.match(first("Berachos 2a").referenceLabel, /\b2/);
  // Nothing is catalogued at 5a: whole-sefer resources are offered, never another daf.
  assert.equal(first("Berachos 5a").referenceLabel, null);
});

test("the spending reservation is a true upper bound, for Hebrew too", () => {
  assert.ok(cfg.inputTokenBound("a".repeat(100)) >= 100);
  // Hebrew letters and nikud can each cost a token or more.
  const he = "בְּרֵאשִׁית ".repeat(50);
  assert.ok(cfg.inputTokenBound(he) >= he.length * 1.5);
  assert.match(readFileSync(new URL("../src/lib/ai-chavrusa/answer.ts", import.meta.url), "utf8"), /inputTokenBound\(SYSTEM_PROMPT \+ user\)/);
});
