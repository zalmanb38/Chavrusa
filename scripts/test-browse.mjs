// Exercise the signed-in server page with a synthetic Supabase transport.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { createClient } from "@supabase/supabase-js";
import * as jsx from "react/jsx-runtime";
import ts from "typescript";

function loadSource(path, dependencies) {
  const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, { exports, URLSearchParams, require(name) {
    if (name.startsWith("@/components/")) return { default: name, MASTHEAD_PHOTOS: {} };
    assert.ok(Object.hasOwn(dependencies, name), name);
    return dependencies[name];
  } });
  return exports;
}

const profileOptions = loadSource("lib/profile-options.ts", {});
const filters = loadSource("lib/browse-filters.ts", {
  "@/lib/profile-options": profileOptions,
  "@/lib/city-coords": {},
});

const ageRanges = loadSource("lib/age-ranges.ts", {});

function fixture({ fail = false, blocked = [], anonymous = false } = {}) {
  const requests = [];
  const connectRequests = [];
  const db = createClient("https://synthetic.invalid", "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const url = new URL(input);
      if (url.pathname.endsWith("/rpc/weekly_digest_browse")) {
        const projected = url.searchParams.get("select").split(",");
        const order = url.searchParams.get("order");
        requests.push({method:init.method, args:JSON.parse(init.body), order});
        if (order.split(",").some(term => !projected.includes(term.split(".")[0]))) {
          return Response.json({code:"42703"}, {status:400});
        }
        return Response.json([]);
      }
      if (url.pathname.endsWith("/blocks")) return Response.json(blocked.map(blocked_id => ({ blocked_id })));
      if (url.pathname.endsWith("/connect_requests")) {
        connectRequests.push(url);
        return Response.json([]);
      }
      if (url.pathname.endsWith("/profile_age_ranges")) return Response.json([]);
      assert.ok(url.pathname.endsWith("/profiles"));
      if (url.searchParams.get("id") === "eq.viewer") return Response.json([]);
      requests.push({ method: init.method, params: url.searchParams });
      if (init.method === "HEAD") return new Response(null, { headers: { "content-range": "*/1" } });
      if (fail) return Response.json({ message: "synthetic failure" }, { status: 400 });
      return Response.json([]);
    } },
  });
  const dependencies = {
    "react/jsx-runtime": jsx,
    "next/navigation": { redirect(path) { throw Error(path); }, notFound() { throw Error("not found"); } },
    "@/lib/supabase/admin": { createAdminClient: () => db },
    "@/lib/public-counts": { publicLearnerCount: async () => ({ data: 0, error: null }), publicSubjectCounts: async () => ({ data: [], error: null }), publicPreviewCards: async () => ({ data: [], error: null }) },
    "@/lib/weekly-digest-template": loadSource("lib/weekly-digest-template.ts", {
      "@/lib/profile-options":profileOptions, "@/i18n/routing":{routing:{locales:["en","he","fr","es"]}},
    }),
    "next-intl/server": { setRequestLocale() {}, getTranslations: () => (key, values) =>
      values?.count === undefined ? key : key + "=" + values.count },
    "@/lib/supabase/server": { createClient: () => ({
      from: db.from.bind(db), auth: { getUser: () => ({ data: { user: anonymous ? null : { id: "viewer" } } }) },
    }) },
    "@/lib/supabase/active-member": { requireActiveMember: async () => {} },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => {
      const client = {
        from: db.from.bind(db), auth: { getUser: () => ({ data: { user: anonymous ? null : { id: "viewer" } } }) },
      };
      return { supabase: client, user: anonymous ? null : { id: "viewer" } };
    } },
    "@/i18n/navigation": { Link: "a" },
    "@/lib/profile-options": profileOptions,
    "@/lib/locations": { locationRequired: p => p === "in_person" || p === "both" },
    "@/lib/topic-names": { topicName: key => key, topicTitle: key => key },
    "@/lib/browse-filters": filters,
    "@/lib/age-ranges": ageRanges,
    "@/lib/connect": loadSource("lib/connect.ts", {}),
    "@/lib/photos": { signedPhotoUrls: () => [] },
    "@/lib/verification": { PHONE_VERIFICATION_REQUIRED: false },
    "@/lib/suggestions": {},
    "@/lib/compat/flag": { compatEnabled: () => false, compatBadgesEnabled: () => false },
    "@/lib/compat/server": {},
    "@/lib/seo": {},
    "@/lib/page-metadata": {},
  };
  const page = loadSource("app/[locale]/(member)/browse/page.tsx", dependencies).default;
  return { requests, connectRequests, render: (searchParams = { city: "Nowhere" }, locale = "en") => page({ params: { locale }, searchParams }) };
}

test("a failed Browse results query reaches the locale error boundary", async () => {
  const { render, requests, connectRequests } = fixture({ fail: true });
  await assert.rejects(render, /Browse profiles query failed/);
  assert.equal(connectRequests.length, 0);
  assert.deepEqual(requests.map(r => r.method), ["GET"]);
});

for (const blocked of [[], ["blocked-one", "blocked-two"]]) {
  test("a successful empty Browse result counts discoverable learners with " + blocked.length + " blocks", async () => {
    const { render, requests } = fixture({ blocked });
    const tree = await render();
    assert.match(JSON.stringify(tree), /"emptyFilteredBody=1"/);
    assert.deepEqual(requests.map(r => r.method), ["GET", "HEAD"]);
    for (const { params } of requests) {
      const expected = ["neq.viewer"];
      if (blocked.length) expected.push("not.in.(" + blocked.join(",") + ")");
      assert.deepEqual(params.getAll("id"), expected);
    }
    assert.ok(requests[0].params.has("city"));
    assert.ok(!requests[1].params.has("city"));
  });
}

test("edition Browse uses only the personalized RPC and never falls back to general profiles", async () => {
  const {render,requests} = fixture();
  await render({edition:"2026-12-06",editionTopic:"tanya"});
  assert.deepEqual(requests,[{method:"POST",order:"created_at.desc,id.asc",args:{
    p_viewer:"viewer",p_week:"2026-12-06",p_phone:false,p_topic:"tanya",
  }}]);
});
test("edition sign-in continuation is rebuilt from allowlisted fields only", async () => {
  const {render,requests} = fixture({anonymous:true});
  for (const locale of ["en","he","es","fr"]) {
    const next = `/${locale}/browse?edition=2026-12-06&editionTopic=tanya`;
    await assert.rejects(render({edition:"2026-12-06",editionTopic:"tanya",next:"//outside.invalid"},locale),
      e => e.message === `/${locale}/login?next=${encodeURIComponent(next)}`);
  }
  await assert.rejects(render({edition:"invalid"}), /not found/);
  assert.equal(requests.length,0);
});

test("Browse list length is clamped to whole pages", () => {
  const { shownCount, BROWSE_PAGE_SIZE, BROWSE_MAX_SHOWN } = filters;
  assert.equal(shownCount(undefined), BROWSE_PAGE_SIZE);
  assert.equal(shownCount("abc"), BROWSE_PAGE_SIZE);
  assert.equal(shownCount("-5"), BROWSE_PAGE_SIZE);
  assert.equal(shownCount("49"), 72);
  assert.equal(shownCount(["48", "9"]), 48);
  assert.equal(shownCount("99999999"), BROWSE_MAX_SHOWN);
});

test("fetchEveryRow reads past the API row limit and never silently truncates", async () => {
  const { fetchEveryRow } = filters;
  const total = 2500;
  const calls = [];
  const page = async (from, to) => {
    calls.push([from, to]);
    const data = [];
    // The server's own limit: never more than 1,000 rows a request.
    for (let i = from; i <= Math.min(to, from + 999, total - 1); i++) data.push(i);
    return { data, error: null };
  };
  const all = await fetchEveryRow(page);
  assert.equal(all.data.length, total);
  assert.equal(all.truncated, false);
  assert.equal(calls.length, 3);
  // A result of exactly one page costs one extra empty read, not a loss.
  const exact = await fetchEveryRow(async (from, to) => ({ data: from === 0 ? Array.from({ length: 1000 }, (_, i) => i) : [], error: null }));
  assert.equal(exact.data.length, 1000);
  // An error mid-way is reported, not swallowed.
  const failing = await fetchEveryRow(async (from) => from === 0 ? { data: Array(1000).fill(0), error: null } : { data: null, error: "boom" });
  assert.equal(failing.error, "boom");
  // Hitting the safety ceiling is reported as truncation.
  const capped = await fetchEveryRow(async () => ({ data: Array(1000).fill(0), error: null }), 1000, 3000);
  assert.equal(capped.truncated, true);
});
