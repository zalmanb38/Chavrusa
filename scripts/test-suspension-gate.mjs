// A suspended member must receive nothing about other members. The layout only DRAWS the screen
// (the page under it still runs), so every page that reads member data calls requireActiveMember()
// before its first query. This fails if a page under (member) is added or changed without it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = "src/app/[locale]/(member)";
// Explicit file allow-list (not folder prefixes): a NEW page under learning/, admin/, confirm-age/ or
// email-change/ is NOT exempt and fails until it is guarded or added here on purpose.
const OWN_DATA_ONLY = new Set([
  "confirm-age/page.tsx",        // the 18+ screen must stay reachable
  "email-change/page.tsx",       // own email-change status only
  "learning/page.tsx",           // own learning data (requireMember)
  "learning/settings/page.tsx",
  "learning/shelf/page.tsx",
  "learning/plans/page.tsx",     // own plans only (requirePlans); writes are refused for suspended members by the database
  "learning/plans/new/page.tsx",
  "learning/plans/[id]/page.tsx",
  "learning/plans/[id]/edit/page.tsx",
  "learning/your-data/page.tsx", // must stay open to a suspended member
]);
function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? pages(path.join(dir, e.name)) : e.name === "page.tsx" ? [path.join(dir, e.name)] : []);
}
// The first await in the page function, ignoring params and translation lookups (no data), must be the guard.
function firstAwait(src) {
  const start = src.indexOf("export default async function");
  if (start === -1) return "(no default async page function)";
  for (const m of src.slice(start).matchAll(/await\s+([A-Za-z_.]+)/g)) {
    if (/^(params|searchParams|getTranslations|getLocale)$/.test(m[1])) continue;
    return m[1];
  }
  return "(none)";
}

test("every member page that reads member data starts with its guard (first await)", () => {
  const wrong = [];
  for (const file of pages(ROOT)) {
    const rel = path.relative(ROOT, file).replaceAll(path.sep, "/");
    if (OWN_DATA_ONLY.has(rel)) continue;
    const want = rel.startsWith("admin/") ? "requireAdmin" : "requireActiveMember";
    const got = firstAwait(fs.readFileSync(file, "utf8"));
    if (got !== want) wrong.push(`${rel}: first await is ${got}, expected ${want}`);
  }
  assert.deepEqual(wrong, []);
});

test("the allow-list names only pages that exist", () => {
  for (const rel of OWN_DATA_ONLY) assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
});

test("a suspended admin is refused by every admin gate", () => {
  for (const f of ["src/lib/admin.ts", "src/lib/admin-api.ts", "src/app/api/admin/photos/route.ts",
    "src/app/api/admin/messages/reply/route.ts", "src/app/api/admin/env-check/route.ts"]) {
    const src = fs.readFileSync(f, "utf8");
    assert.match(src, /is_admin, suspended/, f);
    assert.match(src, /\.is_admin \|\| (\w+\??\.)?suspended/, f);
  }
});

test("/api/session returns nothing when its own profile read fails", () => {
  const src = fs.readFileSync("src/app/api/session/route.ts", "utf8");
  assert.match(src, /profileError !== null \|\| profile\?\.suspended === true/);
});

test("learning/your-data stays open to a suspended member", () => {
  const src = fs.readFileSync(path.join(ROOT, "learning/your-data/page.tsx"), "utf8");
  assert.ok(!src.includes("requireActiveMember"));
});

test("the guard fails closed and redirects suspended members to support, not to data", () => {
  const src = fs.readFileSync("src/lib/supabase/active-member.ts", "utf8");
  assert.match(src, /standing === "unknown"\) throw/);
  assert.match(src, /standing === "suspended"\) redirect\(\{ href: "\/contact"/);
});

test("API routes that return other members' data are not added without a suspension check", () => {
  // The list catches a new route directory, not a changed route. Today none return other members' data: the member API routes return only ok/error for the caller's own rows, and writes are
  // refused by migration 0050 (compat: own answers only, write function refuses suspended members). This list is the set audited on 2026-12-23; a new route must be added here on purpose.
  const audited = new Set(["account/delete","admin-notify","admin/env-check","admin/messages/reply","admin/photos","admin/profile","admin/user",
    "ai-chavrusa","attribution/registration","attribution/visit","auth/send-email-hook","contact","cron/admin-digest","cron/new-member-digest",
    "cron/retention-purge","cron/session-reminders-dry-run","compat","learning/data","learning/export","learning/programs","learning/settings","learning/plans","learning/plans/search","learning/shelf","matches/unmatch","messages/read",
    "messages","notify","phone/send-code","phone/verify-code","photos","privacy/data-link","requests/withdraw","session","sms/inbound","unsubscribe","welcome"]);
  const found = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (e.name === "route.ts") found.push(path.relative("src/app/api", path.dirname(p)).replaceAll(path.sep, "/"));
  });
  walk("src/app/api");
  assert.deepEqual(found.filter((f) => !audited.has(f)), []);
});
