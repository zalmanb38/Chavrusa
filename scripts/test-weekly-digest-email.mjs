// Run with node --test scripts/test-weekly-digest-email.mjs.
//
// Template-level checks for the weekly digest email only: rendering,
// localisation, escaping, links, pluralisation and right-to-left layout,
// all with synthetic data. Matching, claims, scheduling and sending are
// covered by test-weekly-digest.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import crypto from "node:crypto";
import ts from "typescript";

const SITE = "https://chavrusalink.com";
const LOCALES = ["en", "he", "fr", "es"];
const NB = " ";
const msgs = Object.fromEntries(LOCALES.map((l) =>
  [l, JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8"))]));
const copyOf = (l) => msgs[l].WeeklyDigestEmail;

function load(path, requires) {
  const source = readFileSync(new URL(`../src/${path}.ts`, import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  runInNewContext(js, { module: mod, exports: mod.exports, Intl, Buffer, URL, URLSearchParams,
    process: { env: {} },
    require: (name) => { assert.ok(Object.hasOwn(requires, name), `unexpected import ${name}`); return requires[name]; } });
  return mod.exports;
}

const TOPIC_KEYS = ["chumash", "gemara", "rambam", "tanya", "parsha"];
const template = load("lib/weekly-digest-email-template", { "@/lib/site": { SITE_URL: SITE } });
const topicNames = load("lib/topic-names", {
  "@/lib/profile-options": { OTHER_TOPIC: "other", isTopicKey: (k) => TOPIC_KEYS.includes(k) || k === "other" },
  // A default import transpiles to `.default`, so the catalogues are wrapped.
  "../../messages/en.json": { default: msgs.en },
  "../../messages/he.json": { default: msgs.he },
});
const unsubscribe = load("lib/unsubscribe", { crypto, "@/lib/site": { SITE_URL: SITE } });
const { buildWeeklyDigestEmail } = load("lib/weekly-digest-email", {
  // Only what a message needs: look the key up, fill {name} placeholders.
  "next-intl/server": { getTranslations: async ({ locale, namespace }) => {
    assert.equal(namespace, "WeeklyDigestEmail");
    const m = msgs[locale][namespace];
    return (key, args = {}) => {
      assert.ok(Object.hasOwn(m, key), `missing key ${key}`);
      return m[key].replace(/\{(\w+)\}/g, (x, k) => (k in args ? String(args[k]) : x));
    };
  } },
  "@/lib/site": { SITE_URL: SITE },
  "@/lib/topic-names": topicNames,
  "@/lib/unsubscribe": unsubscribe,
  "@/lib/weekly-digest-email-template": template,
});

const WEEK = "2026-12-06";
const synthetic = (locale, over = {}) => ({
  profileName: "Miriam Cohen", locale, matchingCount: 4,
  subjects: ["gemara", "chumash", "rambam"].map((id) =>
    ({ id, browsePath: `/${locale}/browse?edition=${WEEK}&editionTopic=${id}` })),
  primaryBrowsePath: `/${locale}/browse?edition=${WEEK}`, ...over });
const build = (locale, over) => buildWeeklyDigestEmail({ template: synthetic(locale, over), token: "tok.sig" });
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

// ─── copy ───────────────────────────────────────────────────────────────

// The wording Zalman approved for each language, character for character,
// including the singular summaries, the no-name greetings and the singular
// introduction (approved 7 Dec).
const APPROVED = {
  en: ["New Chavrusas who share your learning interests", "Your next Chavrusa might be here!", "Dear {profileName},", "Hello,",
    "Good news! New members who share your learning interests and subjects have recently joined.",
    "Good news! A new member who shares your learning interests and subjects has recently joined.",
    "{count} new potential Chavrusa", "{count} new potential Chavrusas", "Sharing your interest in:",
    "Please take a look to discover someone who might be a good fit for you.", "Explore new Chavrusas",
    "Already found a Chavrusa?", "Remember to keep your selected learning subjects up to date in your profile.",
    "Update your profile", "Questions or suggestions?", "Contact us", "Manage email preferences", "Unsubscribe"],
  he: ["חברותות חדשות בנושאי הלימוד שלכם", "אולי החברותא הבאה שלכם כבר כאן!", "שלום {profileName},", "שלום,",
    "בשורות טובות! לאחרונה נרשמו לומדים חדשים המעוניינים ללמוד את אותם נושאים כמוכם.",
    "בשורות טובות! לאחרונה נרשם לומד חדש המעוניין ללמוד נושאים המשותפים לכם.",
    "{count} שעשוי להתאים לכם", "{count} שעשויים להתאים לכם", "נמצאו {count} שעשויים להתאים לכם", "נושאי לימוד משותפים:",
    "מוזמנים להתרשם ולמצוא חברותא שעשויה להתאים לכם.", "לחיפוש חברותות חדשות",
    "כבר מצאתם חברותא?", "זכרו לעדכן בפרופיל שלכם את נושאי הלימוד שבחרתם.",
    "עדכון הפרופיל", "שאלות או הצעות?", "צרו איתנו קשר", "ניהול העדפות דוא״ל", "הסרה מרשימת התפוצה"],
  fr: ["De nouvelles Chavrusas qui partagent vos intérêts d'étude", `Votre prochaine Chavrusa est peut-être ici${NB}!`,
    "Bonjour {profileName},", "Bonjour,",
    `Bonne nouvelle${NB}! De nouveaux membres qui souhaitent étudier les mêmes sujets que vous se sont récemment inscrits.`,
    `Bonne nouvelle${NB}! Un nouveau membre qui souhaite étudier les mêmes sujets que vous s'est récemment inscrit.`,
    "{count} nouvelle Chavrusa potentielle", "{count} nouvelles Chavrusas potentielles", `Vos sujets d'étude en commun${NB}:`,
    "Découvrez les personnes qui pourraient vous convenir comme partenaires d'étude.", "Découvrir de nouvelles Chavrusas",
    `Vous avez déjà trouvé une Chavrusa${NB}?`, "Pensez à tenir à jour les sujets d'étude sélectionnés dans votre profil.",
    "Mettre à jour votre profil", `Des questions ou des suggestions${NB}?`, "Contactez-nous", "Gérer les préférences d'e-mail", "Se désabonner"],
  es: ["Nuevas Chavrusas que comparten tus intereses de estudio", "¡Tu próxima Chavrusa podría estar aquí!",
    "Hola, {profileName}:", "Hola:",
    "¡Buenas noticias! Recientemente se han registrado nuevos miembros que comparten tus intereses y temas de estudio.",
    "¡Buenas noticias! Recientemente se ha registrado un nuevo miembro que comparte tus intereses y temas de estudio.",
    "{count} nueva Chavrusa potencial", "{count} nuevas Chavrusas potenciales", "Temas de estudio en común:",
    "Te invitamos a descubrir a alguien que podría ser un buen compañero de estudio para ti.", "Explorar nuevas Chavrusas",
    "¿Ya encontraste una Chavrusa?", "Recuerda mantener actualizados los temas de estudio seleccionados en tu perfil.",
    "Actualizar tu perfil", "¿Preguntas o sugerencias?", "Contáctanos", "Gestionar preferencias de correo", "Cancelar suscripción"],
};
const KEYS = ["subject", "heading", "greetingNamed", "greetingAnonymous", "intro", "introOne", "summaryOne", "summaryMany",
  "sharedLabel", "closing", "action", "alreadyHeading", "alreadyBody", "profileLink", "questions", "contact",
  "manage", "unsubscribe"];

// Hebrew alone has a third summary: a count too large to spell out is
// introduced by "נמצאו", so the line does not open with a numeral.
const keysFor = (l) => (l === "he" ? KEYS.flatMap((k) => (k === "summaryMany" ? [k, "summaryLarge"] : [k])) : KEYS);

test("every locale carries exactly the approved wording", () => {
  for (const l of LOCALES) {
    assert.deepEqual(Object.keys(copyOf(l)), keysFor(l), `${l} keys`);
    keysFor(l).forEach((k, i) => assert.equal(copyOf(l)[k], APPROVED[l][i], `${l}.${k}`));
  }
});

test("French punctuation always has a non-breaking space before it", () => {
  for (const [k, v] of Object.entries(copyOf("fr"))) assert.ok(!/(?<! ) [!?:;]/.test(v), `fr.${k}`);
  const withMarks = Object.values(copyOf("fr")).filter((v) => / [!?:;]/.test(v));
  assert.equal(withMarks.length, 6);
});

// ─── counts ─────────────────────────────────────────────────────────────

test("Hebrew counts are words with the noun agreeing", () => {
  const expected = { 1: "לומד חדש", 2: "שני לומדים חדשים", 3: "שלושה לומדים חדשים", 4: "ארבעה לומדים חדשים",
    5: "חמישה לומדים חדשים", 6: "שישה לומדים חדשים", 7: "שבעה לומדים חדשים", 8: "שמונה לומדים חדשים",
    9: "תשעה לומדים חדשים", 10: "עשרה לומדים חדשים", 11: "11 לומדים חדשים", 12: "12 לומדים חדשים",
    100: "100 לומדים חדשים", 1000: "1,000 לומדים חדשים" };
  for (const [n, phrase] of Object.entries(expected)) assert.equal(template.hebrewLearnersPhrase(Number(n)), phrase, n);
});

test("a count that is not a whole number of people is refused, not printed", () => {
  for (const bad of [0, -1, 1.5, NaN, Infinity, "3", null, undefined])
    // By name: the error is created inside the vm context, a different realm.
    assert.throws(() => template.countText("en", bad), (e) => e.name === "RangeError", String(bad));
});

test("the summary line agrees in number in every language, in the HTML and the text", async () => {
  const expected = {
    en: { 1: "1 new potential Chavrusa", 2: "2 new potential Chavrusas", 4: "4 new potential Chavrusas", 12: "12 new potential Chavrusas" },
    he: { 1: "לומד חדש שעשוי להתאים לכם", 2: "שני לומדים חדשים שעשויים להתאים לכם",
      4: "ארבעה לומדים חדשים שעשויים להתאים לכם", 10: "עשרה לומדים חדשים שעשויים להתאים לכם",
      11: "נמצאו 11 לומדים חדשים שעשויים להתאים לכם", 12: "נמצאו 12 לומדים חדשים שעשויים להתאים לכם",
      1000: "נמצאו 1,000 לומדים חדשים שעשויים להתאים לכם" },
    fr: { 1: "1 nouvelle Chavrusa potentielle", 2: "2 nouvelles Chavrusas potentielles",
      4: "4 nouvelles Chavrusas potentielles", 12: "12 nouvelles Chavrusas potentielles" },
    es: { 1: "1 nueva Chavrusa potencial", 2: "2 nuevas Chavrusas potenciales",
      4: "4 nuevas Chavrusas potenciales", 12: "12 nuevas Chavrusas potenciales" },
  };
  for (const l of LOCALES) for (const [n, line] of Object.entries(expected[l])) {
    const { html, text } = await build(l, { matchingCount: Number(n) });
    assert.ok(html.includes(`>${line}</p>`), `${l} ${n} html`);
    assert.ok(text.split("\n").includes(line), `${l} ${n} text`);
  }
});

test("the count is distinct people, not subjects: one person sharing three subjects is one", async () => {
  const { html } = await build("en", { matchingCount: 1 });
  assert.ok(html.includes(">1 new potential Chavrusa</p>"));
  assert.equal(hrefs(html).filter((h) => h.includes("editionTopic=")).length, 3);
});

// ─── personalisation and escaping ───────────────────────────────────────

test("the greeting uses the profile name as written and falls back to a generic one", async () => {
  for (const l of LOCALES) {
    const named = await build(l);
    assert.ok(named.html.includes(copyOf(l).greetingNamed.replace("{profileName}", "<bdi>Miriam Cohen</bdi>")), l);
    for (const empty of [null, "", "   ", "\n\t", "‮"]) {
      const { html, text } = await build(l, { profileName: empty });
      assert.ok(html.includes(`>${copyOf(l).greetingAnonymous}</p>`), `${l} ${JSON.stringify(empty)}`);
      assert.ok(!html.includes("<bdi></bdi>") && !/undefined|null/.test(html + text));
    }
  }
});

test("a name is never translated or altered, in any language", async () => {
  for (const [l, name] of [["en", "משה כהן"], ["he", "John Smith"], ["fr", "José-María O'Brien"], ["es", "Zoë Müller"]]) {
    const { html, text } = await build(l, { profileName: name });
    assert.ok(html.includes(`<bdi>${name.replace(/&/g, "&amp;")}</bdi>`), l);
    assert.ok(text.includes(name), l);
  }
});

test("a hostile name cannot add markup, lines, direction overrides or placeholders", async () => {
  const hostile = `<script>alert(1)</script> & "q" <img src=x onerror=1>`;
  for (const l of LOCALES) {
    const { html } = await build(l, { profileName: hostile });
    assert.ok(!/<script|<img src=x|onerror=1>/i.test(html.replace(/<img src="[^"]*logo\.png"[^>]*>/, "")), l);
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot; &lt;img src=x onerror=1&gt;"), l);
  }
  const { html, text } = await build("he", { profileName: "A\r\nB‮C⁦D\u0007EcountF" });
  // Every character that could redraw or split the line, or collide with a
  // placeholder, becomes a space; nothing else about the name changes.
  assert.ok(html.includes("<bdi>A B C D E count F</bdi>"));
  assert.ok(text.includes("⁨A B C D E count F⁩"));
  assert.ok(!/[‪-‮⁦⁧\u0007-]/.test(html + text));
});

test("no placeholder is ever left in the output", async () => {
  for (const l of LOCALES) for (const n of [1, 2, 3, 40]) {
    const { subject, html, text } = await build(l, { matchingCount: n });
    for (const s of [subject, html, text]) assert.ok(!/\{\w+\}|[]/.test(s), `${l} ${n}`);
  }
});

// ─── links ──────────────────────────────────────────────────────────────

test("subject chips and the button use the supplied destinations, in the member's locale, once", async () => {
  for (const l of LOCALES) {
    const t = synthetic(l);
    const { html, text } = await buildWeeklyDigestEmail({ template: t, token: "tok.sig" });
    const found = hrefs(html);
    assert.ok(found.includes(`${SITE}${t.primaryBrowsePath}`.replace(/&/g, "&amp;")), `${l} button`);
    for (const s of t.subjects) {
      assert.ok(found.includes(`${SITE}${s.browsePath}`.replace(/&/g, "&amp;")), `${l} ${s.id}`);
      assert.ok(text.includes(`${SITE}${s.browsePath}`), `${l} ${s.id} text`);
    }
    assert.ok(!html.includes(`/${l}/${l}/`) && !text.includes(`/${l}/${l}/`), `${l} doubled locale`);
  }
});

test("chip labels are the existing bilingual names, except Hebrew, which gets Hebrew alone", async () => {
  const en = (await build("en")).html;
  assert.ok(en.includes(">Gemara · גמרא</a>"));
  for (const l of ["fr", "es"]) assert.ok((await build(l)).html.includes(">Gemara · גמרא</a>"), l);
  const { html: he, text } = await build("he");
  const chips = [...he.matchAll(/<a href="[^"]*editionTopic=[^"]*"[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
  assert.deepEqual(chips, ["גמרא", "חומש", "רמב&quot;ם"]);
  // Judged on the visible text: an entity such as &quot; is not a Latin label.
  assert.ok(chips.every((c) => !/[A-Za-z]/.test(c.replace(/&[a-z]+;/g, ""))), "no Latin letters in a Hebrew chip");
  assert.ok(text.includes("- גמרא\n") && !text.includes("Gemara"), "plain text is Hebrew-only too");
  assert.equal([...en.matchAll(/editionTopic=/g)].length, 3);
});

test("the singular introduction is used for one matching member and the plural for several", async () => {
  for (const l of LOCALES) {
    const one = (await build(l, { matchingCount: 1 })).html;
    assert.ok(one.includes(`>${copyOf(l).introOne}</p>`) && !one.includes(copyOf(l).intro), `${l} one`);
    for (const n of [2, 4, 12]) {
      const many = (await build(l, { matchingCount: n })).html;
      assert.ok(many.includes(`>${copyOf(l).intro}</p>`) && !many.includes(copyOf(l).introOne), `${l} ${n}`);
    }
  }
});

test("which summary message applies: singular, plural, or Hebrew's too-large-to-spell frame", () => {
  const k = template.summaryMessageKey;
  assert.equal(k("en", 1), "summaryOne");
  for (const l of LOCALES) assert.equal(k(l, 1), "summaryOne");
  for (const l of ["en", "fr", "es"]) for (const n of [2, 10, 11, 12, 1000]) assert.equal(k(l, n), "summaryMany", `${l} ${n}`);
  for (const n of [2, 3, 9, 10]) assert.equal(k("he", n), "summaryMany", `he ${n}`);
  for (const n of [11, 12, 100, 1000]) assert.equal(k("he", n), "summaryLarge", `he ${n}`);
  assert.throws(() => k("he", 0), (e) => e.name === "RangeError");
});

test("a Hebrew summary never opens with a numeral, at any count", async () => {
  for (let n = 1; n <= 200; n++) {
    const { text } = await build("he", { matchingCount: n });
    const line = text.split("\n").find((x) => x.includes("שעשוי") || x.includes("שעשויים"));
    assert.ok(line && !/^[0-9]/.test(line), `he ${n}: ${line}`);
  }
});

test("profile, contact and preferences stay localised, and every link is absolute https on the site", async () => {
  for (const l of LOCALES) {
    const { html } = await build(l);
    for (const path of [`/${l}/profile`, `/${l}/contact`, `/${l}/profile#sec-email`])
      assert.ok(hrefs(html).includes(SITE + path), `${l} ${path}`);
    assert.ok(hrefs(html).some((h) => h.startsWith(`${SITE}/${l}/unsubscribe?t=`)), `${l} unsubscribe page`);
    for (const h of hrefs(html)) assert.ok(h.startsWith(SITE + "/"), `${l} ${h}`);
  }
});

test("the unsubscribe headers are the existing one-click pair and the link is signed", async () => {
  const { headers, html } = await build("en");
  assert.deepEqual(headers, unsubscribe.unsubscribeHeaders("tok.sig"));
  assert.ok(headers["List-Unsubscribe"].includes("/api/unsubscribe?t=tok.sig"));
  assert.equal(headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.ok(html.includes(`${SITE}/en/unsubscribe?t=tok.sig`));
});

test("the unsubscribe link is omitted only when there is no token, never the preferences link", () => {
  const copy = Object.fromEntries(KEYS.map((k) => [k, copyOf("en")[k]]));
  const links = { action: SITE, profile: SITE, contact: SITE, manage: `${SITE}/en/profile#sec-email`, unsubscribe: null };
  const html = template.renderWeeklyDigestHtml({ ...copy, greeting: copy.greetingAnonymous, summary: copy.summaryMany },
    { profileName: null, count: 3, subjects: [] }, links, "en");
  assert.ok(html.includes(">Manage email preferences<") && !html.includes(">Unsubscribe<"));
});

test("nothing but the recipient's name, a count and subjects can reach the email", async () => {
  const { subject, html, text } = await buildWeeklyDigestEmail({
    template: { ...synthetic("en"), email: "private@example.invalid", otherMembers: ["Zed Zimmer"], recipientId: "abc-123" },
    token: "tok.sig" });
  for (const secret of ["private@example.invalid", "Zed Zimmer", "abc-123"])
    assert.ok(![subject, html, text].some((s) => s.includes(secret)), secret);
});

// ─── layout ─────────────────────────────────────────────────────────────

test("the visual identity is the welcome email's, with a pale green panel and a plain-text twin", async () => {
  for (const l of LOCALES) {
    const { html, text } = await build(l);
    assert.ok(html.includes(`<img src="${SITE}/email/logo.png"`) && html.includes(">Chavrusa Link</span>"), l);
    assert.ok(html.includes("background:#f8f6f0") && html.includes("border-bottom:2px solid #c48f2a"), l);
    assert.ok(html.includes("border-radius:10px") && html.includes("background:#1c4b8f"), l);
    assert.ok(html.includes("background:#eaf3e6"), `${l} panel`);
    assert.ok(html.includes("font-family:Georgia"), l);
    assert.ok(html.includes("max-width:560px") && html.includes("@media only screen and (max-width:480px)"), `${l} responsive`);
    assert.ok(!/<[a-z][^>]*>/i.test(text), `${l} text has markup`);
    for (const k of ["heading", "intro", "sharedLabel", "closing", "action", "alreadyHeading", "alreadyBody", "profileLink", "questions", "contact", "manage", "unsubscribe"])
      assert.ok(text.includes(copyOf(l)[k]), `${l} text ${k}`);
    assert.ok(l === "he" ? text.includes("- גמרא") : text.includes("Gemara · גמרא"), `${l} text chips`);
  }
});

test("Hebrew is right to left everywhere except the logo header", async () => {
  const { html, text } = await build("he");
  assert.match(html, /<html lang="he" dir="rtl">/);
  assert.ok(html.includes('<div dir="ltr" style="text-align:left;border-bottom:2px solid #c48f2a'));
  assert.equal([...html.matchAll(/text-align:left/g)].length, 1, "only the header is left-aligned");
  assert.ok(!/<(p|h1|h2)[^>]*dir="ltr"/.test(html), "no LTR text block");
  for (const tag of ["h1", "h2"]) assert.ok(new RegExp(`<${tag} [^>]*dir="rtl"[^>]*text-align:right`).test(html), tag);
  assert.ok(/<div class="dg-panel" dir="rtl"[^>]*text-align:right/.test(html));
  assert.ok(html.includes("שלום <bdi>Miriam Cohen</bdi>,"));
  assert.ok(html.includes("margin:0 0 8px 8px"), "chip gap sits where the next chip is");
  assert.ok(text.includes("⁨Miriam Cohen⁩"), "plain text isolates the name");
});

test("a brand name inside Hebrew text is isolated so it cannot reorder punctuation", () => {
  const copy = Object.fromEntries(KEYS.map((k) => [k, copyOf("he")[k]]));
  const html = template.renderWeeklyDigestHtml(
    { ...copy, greeting: copy.greetingAnonymous, summary: copy.summaryMany, closing: "ברוכים הבאים ל-Chavrusa Link!" },
    { profileName: null, count: 3, subjects: [] }, { action: SITE, profile: SITE, contact: SITE, manage: SITE, unsubscribe: SITE }, "he");
  assert.ok(html.includes('<bdi dir="ltr">Chavrusa Link</bdi>!'));
});

test("the other languages are left to right with no right-aligned text", async () => {
  for (const l of ["en", "fr", "es"]) {
    const { html, text } = await build(l);
    assert.match(html, new RegExp(`<html lang="${l}" dir="ltr">`));
    assert.ok(!html.includes("text-align:right") && !/dir="rtl"/.test(html), l);
    assert.ok(html.includes("margin:0 8px 8px 0"), `${l} chip gap`);
    assert.ok(!text.includes("⁨"), l);
  }
});

test("each plain-text URL is on its own line, so no colon is ordered against an address", async () => {
  for (const l of LOCALES) {
    const { text } = await build(l);
    for (const line of text.split("\n")) if (/https?:\/\//.test(line)) assert.match(line.trim(), /^https?:\/\/\S+$/, `${l}: ${line}`);
  }
});

test("the subject is the approved one in every language", async () => {
  for (const l of LOCALES) assert.equal((await build(l)).subject, APPROVED[l][0]);
});
