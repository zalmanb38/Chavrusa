// Renders the REAL client components (transpiled from src/) in jsdom, with
// next-intl, the router, notify and Supabase replaced by in-memory fakes.
// Used by the scheduling component tests; nothing here touches a network.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);

export function setupDom() {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/" });
  for (const k of ["window", "document", "navigator", "HTMLElement", "Node", "Event", "MouseEvent", "HTMLInputElement", "HTMLFormElement", "MutationObserver", "KeyboardEvent", "getComputedStyle"]) {
    Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true });
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  return dom;
}

/** In-memory study_sessions with a supabase-like builder and failure injection. */
export function fakeDb(rows) {
  const db = {
    rows,
    clock: 0,
    log: [],
    /** next write: "error" response | "throw" before commit | "commit-then-throw" lost response */
    failWrite: null,
    failRead: null,
    reads: 0,
  };
  const bump = () => new Date(Date.UTC(2026, 11, 17, 12, 0, ++db.clock)).toISOString();
  function builder(op, payload) {
    const filters = [];
    let one = null, orderBy = null, lim = null;
    const q = {
      eq(c, v) { filters.push((r) => String(r[c]) === String(v)); return q; },
      neq(c, v) { filters.push((r) => String(r[c]) !== String(v)); return q; },
      order(c, o) { orderBy = [c, o?.ascending !== false]; return q; },
      limit(n) { lim = n; return q; },
      select() { return q; },
      single() { one = "single"; return q; },
      maybeSingle() { one = "maybe"; return q; },
      then(res, rej) { return run().then(res, rej); },
    };
    async function run() {
      await Promise.resolve();
      db.log.push(op);
      const match = () => db.rows.filter((r) => filters.every((f) => f(r)));
      if (op === "select") {
        db.reads++;
        if (db.failRead === "throw") throw new TypeError("offline");
        if (db.failRead === "error") return { data: null, error: { message: "read failed" } };
        let found = match();
        if (orderBy) found = [...found].sort((a, b) => (a[orderBy[0]] < b[orderBy[0]] ? -1 : 1) * (orderBy[1] ? 1 : -1));
        if (lim) found = found.slice(0, lim);
        return one ? { data: found[0] ?? null, error: null } : { data: found, error: null };
      }
      const fail = db.failWrite; db.failWrite = null;
      if (fail === "throw") throw new TypeError("offline");
      if (fail === "error") return { data: null, error: { message: "permission denied for table study_sessions" } };
      let out;
      if (op === "update") {
        const hit = match();
        hit.forEach((r) => Object.assign(r, payload, { updated_at: bump() }));
        out = { data: hit.map((r) => ({ id: r.id })), error: null };
      } else {
        const row = { id: `new-${db.rows.length + 1}`, status: "proposed", created_at: bump(), updated_at: bump(), ...payload };
        db.rows.push(row);
        out = { data: one ? { id: row.id } : [{ id: row.id }], error: null };
      }
      if (fail === "commit-then-throw") throw new TypeError("response lost");
      return out;
    }
    return q;
  }
  db.client = {
    from: () => ({
      update: (p) => builder("update", p),
      insert: (p) => builder("insert", p),
      select: () => builder("select"),
    }),
  };
  return db;
}

const cache = new Map();
/** Load a src file as a CommonJS module, resolving imports from `mocks`. */
export function loadTsx(path, mocks) {
  const key = path + (mocks.__key ?? "");
  if (cache.has(key)) return cache.get(key);
  const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const mod = { exports: {} };
  cache.set(key, mod.exports);
  const req = (id) => {
    if (id in mocks) return mocks[id];
    if (id === "react" || id.startsWith("react/") || id.startsWith("react-dom")) return nodeRequire(id);
    if (id.startsWith("@/lib/") && !id.includes("supabase")) {
      const rel = id.slice(2) + ".ts";
      return loadTsx(rel, mocks);
    }
    throw new Error(`unmocked import ${id} from ${path}`);
  };
  new Function("module", "exports", "require", outputText)(mod, mod.exports, req);
  cache.set(key, mod.exports);
  return mod.exports;
}
