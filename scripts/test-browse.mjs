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
  runInNewContext(outputText, { exports, require(name) {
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

function fixture({ fail = false, blocked = [] } = {}) {
  const requests = [];
  const connectRequests = [];
  const db = createClient("https://synthetic.invalid", "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const url = new URL(input);
      if (url.pathname.endsWith("/blocks")) return Response.json(blocked.map(blocked_id => ({ blocked_id })));
      if (url.pathname.endsWith("/connect_requests")) {
        connectRequests.push(url);
        return Response.json([]);
      }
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
    "next-intl/server": { setRequestLocale() {}, getTranslations: () => (key, values) =>
      values?.count === undefined ? key : key + "=" + values.count },
    "@/lib/supabase/server": { createClient: () => ({
      from: db.from.bind(db), auth: { getUser: () => ({ data: { user: { id: "viewer" } } }) },
    }) },
    "@/i18n/navigation": { Link: "a" },
    "@/lib/profile-options": profileOptions,
    "@/lib/topic-names": { topicName: key => key },
    "@/lib/browse-filters": filters,
    "@/lib/connect": loadSource("lib/connect.ts", {}),
    "@/lib/photos": { signedPhotoUrls: () => [] },
    "@/lib/verification": { PHONE_VERIFICATION_REQUIRED: false },
    "@/lib/suggestions": {},
    "@/lib/seo": {},
  };
  const page = loadSource("app/[locale]/browse/page.tsx", dependencies).default;
  return { requests, connectRequests, render: () => page({ params: { locale: "en" }, searchParams: { city: "Nowhere" } }) };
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
