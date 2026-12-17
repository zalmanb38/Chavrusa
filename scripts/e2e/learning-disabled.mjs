// Checks what is reachable while the Learning Center is SWITCHED OFF (app started without LEARNING_CENTER=1), against the
// local bridge. A member's own download and delete stay available on purpose; everything else must be absent.
//   node scripts/e2e/learning-disabled.mjs [appPort] [bridgePort]
const APP = `http://localhost:${process.argv[2] ?? 3131}`;
const DB = `http://127.0.0.1:${process.argv[3] ?? 54998}`;
const ctl = (p, b) => fetch(`${DB}/__ctl/${p}`, { method: "POST", body: JSON.stringify(b ?? {}) }).then((r) => r.json());

const session = { access_token: "token-a", refresh_token: "r", token_type: "bearer", expires_in: 999999, expires_at: Math.floor(Date.now() / 1000) + 999999, user: { id: "x" } };
const cookie = "sb-127-auth-token=base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
const call = (path, { member = true, method = "GET", body } = {}) =>
  fetch(APP + path, { method, redirect: "manual", headers: { origin: APP, ...(member ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(180000) });

let failed = 0, passed = 0;
const check = (name, ok, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `  [${detail}]`}`); };

await ctl("reset");
await ctl("sql", { sql: "insert into public.shelf_items (user_id, item_key) values ('00000000-0000-0000-0000-00000000000a', 'work:W0001')" });

for (const locale of ["en", "he", "fr", "es"]) {
  for (const page of ["/learning", "/learning/shelf", "/learning/settings"]) {
    for (const member of [true, false]) {
      const r = await call(`/${locale}${page}`, { member });
      const html = await r.text();
      // A streamed not-found page can carry status 200; what matters is that none of the feature is rendered.
      check(`${member ? "member" : "visitor"} ${locale}${page} is not found`, (r.status === 404 || html.includes("NEXT_HTTP_ERROR_FALLBACK;404")) && !/id="st-|lc-tz|learning-delete/.test(html), r.status);
    }
  }
}
for (const [method, path, body] of [["POST", "/api/learning/shelf", { key: "work:W0002" }], ["PATCH", "/api/learning/shelf", { id: "00000000-0000-0000-0000-000000000000", status: "done" }], ["DELETE", "/api/learning/shelf?key=work:W0001"], ["PUT", "/api/learning/settings", { timezone: "UTC", location: "israel", week_starts_on: "sunday" }]]) {
  for (const member of [true, false]) {
    const r = await call(path, { member, method, body });
    check(`${member ? "member" : "visitor"} ${method} ${path.split("?")[0]} is 404`, r.status === 404, r.status);
  }
}
const rows = await ctl("sql", { sql: "select item_key from public.shelf_items" });
check("nothing was written or removed", rows.length === 1 && rows[0].item_key === "work:W0001", JSON.stringify(rows));

for (const path of ["/en", "/en/library", "/en/library/W0001-bereishis?ref=1", "/en/library/resources", "/en/profile"]) {
  const html = await (await call(path)).text();
  check(`${path} shows no Save control and no Learning Center menu link`, !/aria-pressed="(true|false)"[^>]*>(<svg[^>]*><path d="M6 3h12)/.test(html) && !/href="\/en\/learning"/.test(html));
}
const sitemap = await (await call("/sitemap.xml", { member: false })).text();
check("the sitemap lists no Learning page", !sitemap.includes("/learning"));

// Deliberately still available: a member's own data.
const exp = await call("/api/learning/export");
check("a member can still download their data", exp.status === 200 && (await exp.json()).shelf.length === 1, exp.status);
check("a visitor cannot", (await call("/api/learning/export", { member: false })).status === 401);
check("the member's data page is still there", (await call("/en/learning/your-data")).status === 200);
check("a member can still delete their data", (await call("/api/learning/data", { method: "DELETE" })).status === 200 && (await ctl("sql", { sql: "select 1 from public.shelf_items" })).length === 0);

await ctl("reset");
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
