// A suspended member must receive nothing about other members. The layout only DRAWS the screen
// (the page under it still runs), so every page that reads member data calls requireActiveMember()
// before its first query. This fails if a page under (member) is added or changed without it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = "src/app/[locale]/(member)";
// Pages that deliberately stay reachable or hold only the viewer's own data / have their own admin gate.
const EXEMPT = [
  /^admin\//,            // each admin page runs requireAdmin()
  /^confirm-age\//,      // the 18+ screen must stay reachable
  /^email-change\//,     // own email-change status only
  /^learning\//,         // own learning data; learning/your-data must stay open to a suspended member
];
function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? pages(path.join(dir, e.name)) : e.name === "page.tsx" ? [path.join(dir, e.name)] : []);
}

test("every member page that reads other members' data calls requireActiveMember first", () => {
  const missing = [];
  for (const file of pages(ROOT)) {
    const rel = path.relative(ROOT, file).replaceAll(path.sep, "/");
    if (EXEMPT.some((re) => re.test(rel))) continue;
    const src = fs.readFileSync(file, "utf8");
    const guard = src.indexOf("await requireActiveMember(");
    const firstRead = src.search(/getRequestAuth\(\)|auth\.getUser\(\)|createClient\(\)|createAdminClient\(\)/);
    if (guard === -1 || (firstRead !== -1 && guard > firstRead)) missing.push(rel);
  }
  assert.deepEqual(missing, []);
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
  // Today none do: the member API routes return only ok/error for the caller's own rows, and writes are
  // refused by migration 0050. This list is the set audited on 2026-12-23; a new route must be added here on purpose.
  const audited = new Set(["account/delete","admin-notify","admin/env-check","admin/messages/reply","admin/photos","admin/profile","admin/user",
    "ai-chavrusa","attribution/registration","attribution/visit","auth/send-email-hook","contact","cron/admin-digest","cron/new-member-digest",
    "cron/retention-purge","learning/data","learning/export","learning/programs","learning/settings","learning/shelf","matches/unmatch","messages/read",
    "messages","notify","phone/send-code","phone/verify-code","photos","requests/withdraw","session","sms/inbound","unsubscribe","welcome"]);
  const found = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (e.name === "route.ts") found.push(path.relative("src/app/api", path.dirname(p)).replaceAll(path.sep, "/"));
  });
  walk("src/app/api");
  assert.deepEqual(found.filter((f) => !audited.has(f)), []);
});
