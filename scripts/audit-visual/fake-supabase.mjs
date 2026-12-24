// Fake Supabase (auth + PostgREST subset) for the local visual audit. Synthetic data only; the user is chosen by the mock token in the session cookie.
import http from "node:http";
import { buildFixtures, USERS, ORPHAN } from "./fixtures.mjs";
const FIX = buildFixtures();
const userFor = (token) => { const k = Object.keys(USERS).find((x) => USERS[x].token === token); if (!k) return null; const u = USERS[k]; return { id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" }; };
const tokenOf = (req) => { const b = /Bearer (mock-token-\w+)/.exec(req.headers.authorization || ""); if (b) return b[1]; const c = /mock-token-\w+/.exec(decodeURIComponent(req.headers.cookie || "")); return c ? c[0] : null; };
const send = (res, code, body, h = {}) => { res.writeHead(code, { "content-type": "application/json", ...h }); res.end(body === undefined ? "" : JSON.stringify(body)); };
function applyFilters(rows, params) {
  let out = rows;
  for (const [k, v] of params) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k)) continue;
    const m = /^(not\.)?(eq|neq|in|is|gt|gte|lt|lte|ilike|like|cs|ov)\.(.*)$/.exec(v);
    if (!m) continue;
    const [, neg, op, val] = m;
    const test = (r) => {
      const x = r[k];
      switch (op) {
        case "eq": return String(x) === val;
        case "neq": return String(x) !== val;
        case "in": return val.replace(/^\(|\)$/g, "").split(",").map((s) => s.replace(/^"|"$/g, "")).includes(String(x));
        case "is": return val === "null" ? x == null : val === "true" ? x === true : x === false;
        case "gt": return x > val; case "gte": return x >= val; case "lt": return x < val; case "lte": return x <= val;
        case "ilike": case "like": return new RegExp("^" + val.replace(/%/g, ".*") + "$", "i").test(String(x ?? ""));
        case "cs": case "ov": { const want = val.replace(/^[{(]|[})]$/g, "").split(","); return Array.isArray(x) ? want.some((w) => x.includes(w)) : false; }
      }
      return true;
    };
    out = out.filter((r) => (neg ? !test(r) : test(r)));
  }
  const orp = params.get("or");
  if (orp) { const parts = orp.replace(/^\(|\)$/g, "").split(","); out = out.filter((r) => parts.some((pt) => { const [c, o, ...v] = pt.split("."); return o === "eq" && String(r[c]) === v.join("."); })); }
  const ord = params.get("order");
  if (ord) { const [col, dir] = ord.split(",")[0].split("."); out = [...out].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === "desc" ? -1 : 1)); }
  const lim = params.get("limit"); const off = Number(params.get("offset") || 0);
  if (lim || off) out = out.slice(off, lim ? off + Number(lim) : undefined);
  return out;
}
let DELAY = 0; // /__ctl?delay=ms slows every response, to capture loading states
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"); const p = u.pathname;
  // Browser-side Supabase calls (for example sign-out) come from the page's origin, so they need CORS like the real API.
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
  res.setHeader("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", async () => {
    if (p === "/__ctl") { DELAY = Number(u.searchParams.get("delay") || 0); return send(res, 200, { delay: DELAY }); }
    if (DELAY) await new Promise((r) => setTimeout(r, DELAY));
    const USER = userFor(tokenOf(req));
    if (p === "/auth/v1/user") return USER ? send(res, 200, USER) : send(res, 401, { code: 401, msg: "no session" });
    if (p === "/auth/v1/admin/users" && req.method === "GET") { const all = [...Object.keys(USERS).map((k) => userFor(USERS[k].token)), { id: ORPHAN.id, aud: "authenticated", role: "authenticated", email: ORPHAN.email, created_at: ORPHAN.created_at, app_metadata: {}, user_metadata: {} }]; return send(res, 200, { users: all, aud: "authenticated" }); }
    if (p.startsWith("/auth/v1/admin/users/") && req.method === "GET") { const id = p.split("/").pop(); const k = Object.keys(USERS).find((x) => USERS[x].id === id); if (k) return send(res, 200, userFor(USERS[k].token)); if (id === ORPHAN.id) return send(res, 200, { id: ORPHAN.id, aud: "authenticated", email: ORPHAN.email, created_at: ORPHAN.created_at, app_metadata: {}, user_metadata: {} }); return send(res, 404, { code: 404, msg: "not found" }); }
    if (p.startsWith("/auth/v1/")) return send(res, 200, { user: USER, session: null });
    if (p.startsWith("/rpc/") || p.startsWith("/rest/v1/rpc/")) {
      const fn = p.split("/rpc/")[1]; const r = FIX.rpc?.[fn];
      return send(res, 200, r === undefined ? [] : r);
    }
    if (p.startsWith("/rest/v1/")) {
      const t = p.slice("/rest/v1/".length); const rows = FIX.tables?.[t] ?? [];
      // A conditional DELETE answers with the rows it WOULD remove (not persisted), so conditional deletes can be exercised.
      if (req.method === "DELETE") return send(res, 200, applyFilters(rows, u.searchParams));
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 201, []);
      let out = applyFilters(rows, u.searchParams);
      const sel = u.searchParams.get("select") || "";
      const embeds = [...sel.matchAll(/(?:(\w+):)?(\w+)\(/g)].map((m) => ({ alias: m[1] || m[2], fk: m[2] }));
      if (embeds.length) out = out.map((r) => { const o = { ...r }; for (const e of embeds) { const tbl = FIX.fk?.[e.fk] || "profiles"; const col = r[e.fk] !== undefined ? e.fk : e.fk + "_id"; if (r[col] !== undefined) o[e.alias] = (FIX.tables?.[tbl] || []).find((x) => x.id === r[col]) || null; } return o; });
      const acc = req.headers.accept || "";
      if (acc.includes("vnd.pgrst.object")) return out.length ? send(res, 200, out[0]) : send(res, 406, { code: "PGRST116", message: "no rows" });
      const hdr = {}; if ((req.headers.prefer || "").includes("count=")) hdr["content-range"] = `0-${Math.max(out.length - 1, 0)}/${out.length}`;
      return send(res, 200, out, hdr);
    }
    send(res, 404, {});
  });
}).listen(Number(process.env.FAKE_SUPABASE_PORT || 54321), "127.0.0.1", () => console.log("fake supabase up"));
