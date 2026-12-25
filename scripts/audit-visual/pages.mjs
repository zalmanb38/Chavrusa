// What the visual audit captures. Stable IDs: <PAGE>.<locale>.<theme>.<viewport>, e.g. BRW-LIST.he.dark.mobile.
// "key" pages get the wide matrix (all locales, dark mode, tablet, landscape). Others get the baseline (en, light, desktop + mobile).
export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 820, height: 1180 },
  "tablet-landscape": { width: 1180, height: 820 },
  mobile: { width: 390, height: 844, mobile: true },
  "mobile-landscape": { width: 844, height: 390, mobile: true },
};
export const LOCALES = ["en", "he", "fr", "es"];
// user states: anon, member (populated), newbie (incomplete profile, empty lists), suspended, admin
export const PAGES = [
  { id: "PUB-HOME", path: "/", user: "anon", key: true },
  { id: "PUB-ABOUT", path: "/about", user: "anon" },
  { id: "PUB-CONTACT", path: "/contact", user: "anon" },
  { id: "PUB-SAFETY", path: "/safety", user: "anon" },
  { id: "PUB-PRIVACY", path: "/privacy", user: "anon" },
  { id: "PUB-TERMS", path: "/terms", user: "anon" },
  { id: "PUB-LOGIN", path: "/login", user: "anon" },
  { id: "PUB-SIGNUP", path: "/signup", user: "anon", key: true },
  { id: "PUB-FORGOT", path: "/forgot-password", user: "anon" },
  { id: "PUB-RESET", path: "/reset-password", user: "anon" },
  { id: "PUB-UNSUBSCRIBE", path: "/unsubscribe", user: "anon" },
  { id: "PUB-404", path: "/no-such-page", user: "anon" },
  { id: "BRW-ANON", path: "/browse", user: "anon", key: true },
  { id: "ONB-PROFILE-NEW", path: "/profile", user: "newbie", key: true },
  { id: "ONB-CONFIRM-AGE", path: "/confirm-age", user: "newbie" },
  { id: "ONB-BROWSE-EMPTY", path: "/browse", user: "newbie" },
  { id: "ONB-REQUESTS-EMPTY", path: "/requests", user: "newbie" },
  { id: "ONB-LEARNING-EMPTY", path: "/learning", user: "newbie" },
  { id: "BRW-LIST", path: "/browse", user: "member", key: true },
  { id: "BRW-SUGGESTED", path: "/browse?view=suggested", user: "member", key: true },
  { id: "BRW-MAP", path: "/browse?view=map", user: "member" },
  { id: "BRW-FILTERED", path: "/browse?topic=gemara", user: "member" },
  { id: "REQ-LIST", path: "/requests", user: "member", key: true },
  { id: "MATCH-CONFIRMED", path: "/matches/c3", user: "member", key: true },
  { id: "MATCH-PROPOSED", path: "/matches/c5", user: "member" },
  { id: "NOTIF", path: "/notifications", user: "member" },
  { id: "PRF-EDIT", path: "/profile", user: "member", key: true },
  { id: "PRF-HISTORY", path: "/profile/history", user: "member" },
  { id: "LRN-TODAY", path: "/learning?d=2026-12-23", user: "member", key: true },
  { id: "LRN-SHELF", path: "/learning/shelf", user: "member", key: true },
  { id: "LRN-SHELF-BOOKS", path: "/learning/shelf?view=bookshelf", user: "member" },
  { id: "LRN-SHELF-EMPTY", path: "/learning/shelf?status=done", user: "member" },
  { id: "LRN-PLANS", path: "/learning/plans", user: "member", key: true },
  { id: "LRN-PLAN", path: "/learning/plans/00000000-0000-4000-8000-0000000000a1", user: "member", key: true },
  { id: "LRN-PLAN-NEW", path: "/learning/plans/new", user: "member", key: true },
  { id: "LRN-PLAN-EDIT", path: "/learning/plans/00000000-0000-4000-8000-0000000000a1/edit", user: "member" },
  { id: "LRN-SETTINGS", path: "/learning/settings", user: "member" },
  { id: "LRN-YOURDATA", path: "/learning/your-data", user: "member" },
  { id: "SUSP-REQUESTS", path: "/requests", user: "suspended" },
  { id: "SUSP-BROWSE", path: "/browse", user: "suspended" },
  { id: "LIB-HOME", path: "/library", user: "anon", key: true },
  { id: "LIB-SEARCH", path: "/library?q=Tanya", user: "anon" },
  { id: "LIB-SEARCH-EMPTY", path: "/library?q=zzzxqj", user: "anon" },
  { id: "LIB-SUBJECT-GEMARA", path: "/library/subject/gemara", user: "anon", key: true },
  { id: "LIB-SUBJECT-CHASSIDUS", path: "/library/subject/chabad-chassidus", user: "anon" },
  { id: "LIB-SUBJECT-TANACH", path: "/library/subject/tanach", user: "anon" },
  { id: "LIB-WORK-BAVLI-DAF", path: "/library/W0041-talmud-bavli-brachos?ref=2a", user: "anon", key: true },
  { id: "LIB-WORK-BEREISHIS", path: "/library/W0001-bereishis", user: "anon", key: true },
  { id: "LIB-WORK-TANYA", path: "/library/W0140-tanya", user: "anon" },
  { id: "LIB-WORK-MISHNAH", path: "/library/W0040-mishnah-brachos?ref=1:1", user: "anon", key: true },
  { id: "LIB-RES-ALL", path: "/library/resources", user: "anon", key: true },
  { id: "LIB-RES-AUDIO", path: "/library/resources?format=audio", user: "anon" },
  { id: "LIB-RES-VIDEO", path: "/library/resources?format=video", user: "anon" },
  { id: "LIB-RES-STANDALONE", path: "/library/resources?scope=standalone", user: "anon" },
  { id: "LIB-DIRECTORY", path: "/library/directory", user: "anon" },
  { id: "LIB-WORK-BAVLI-SAVE", path: "/library/W0041-talmud-bavli-brachos?ref=2a", user: "member" },
  { id: "LIB-WORK-BAVLI-UNSAVED", path: "/library/W0041-talmud-bavli-brachos?daf=3&amud=a", user: "member", key: true },
  { id: "ADM-DASH", path: "/admin", user: "admin", key: true },
  { id: "ADM-USERS", path: "/admin/users", user: "admin" },
  { id: "ADM-USER-DETAIL", path: "/admin/profiles/00000000-0000-4000-8000-000000000002", user: "admin" },
  { id: "ADM-USER-EDIT", path: "/admin/profiles/00000000-0000-4000-8000-000000000002/edit", user: "admin" },
  { id: "ADM-REPORTS", path: "/admin/reports", user: "admin" },
  { id: "ADM-PHOTOS", path: "/admin/photos", user: "admin" },
  { id: "ADM-MESSAGES", path: "/admin/messages", user: "admin" },
  { id: "ADM-BLOCKS", path: "/admin/blocks", user: "admin" },
  { id: "ADM-MATCHES", path: "/admin/matches", user: "admin" },
  { id: "ADM-DENIED-MEMBER", path: "/admin", user: "member" },
];
/** Variants for one page: [{locale, theme, vp}] */
export function variantsFor(page) {
  const v = [];
  const add = (locale, theme, vp) => v.push({ locale, theme, vp });
  add("en", "light", "desktop"); add("en", "light", "mobile");
  if (!page.key) return v;
  for (const l of ["he", "fr", "es"]) { add(l, "light", "desktop"); add(l, "light", "mobile"); }
  for (const l of ["en", "he"]) { add(l, "dark", "desktop"); add(l, "dark", "mobile"); }
  add("en", "light", "tablet");
  add("en", "light", "tablet-landscape"); add("en", "light", "mobile-landscape");
  return v;
}
/** Incremental mode: source paths -> page-id prefixes they can affect ("*" = every key page). */
export const CHANGE_MAP = [
  [/src\/app\/\[locale\]\/\(member\)\/browse|components\/Browse|lib\/browse/i, ["BRW-", "ONB-BROWSE", "SUSP-BROWSE"]],
  [/\(member\)\/requests|\(member\)\/matches|components\/(Match|Schedule|Seder|Request|Session)/i, ["REQ-", "MATCH-", "ONB-REQUESTS", "SUSP-REQ"]],
  [/\(member\)\/profile|components\/Profile/i, ["PRF-", "ONB-PROFILE"]],
  [/\(member\)\/learning|lib\/learning/i, ["LRN-", "ONB-LEARNING"]],
  [/\(member\)\/admin|components\/admin|lib\/admin/i, ["ADM-"]],
  [/\(member\)\/notifications/i, ["NOTIF"]],
  [/app\/\[locale\]\/library|components\/library|lib\/library|content\/library/i, ["LIB-"]],
  [/app\/\[locale\]\/(about|contact|safety|privacy|terms|login|signup|forgot|reset|unsubscribe|page)/i, ["PUB-"]],
  [/NavBar|Footer|SessionNav|globals\.css|tailwind|postcss|layout\.tsx|messages\/|i18n|theme/i, ["*"]],
];
