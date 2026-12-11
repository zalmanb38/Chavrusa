// Shared local browser harness for scripted library checks: `next dev` in private library mode plus a headless
// Edge/Chrome driven over the Chrome DevTools Protocol with Node's built-in WebSocket. No new dependency.
// It owns every process it starts, stops them (and anything still listening on its two ports) and restores the data file.
import {spawn, spawnSync} from "node:child_process";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const sleep = delay;
const privDir = join(root, "src/content/library/private"), priv = join(privDir, "projection.json");
const synthetic = join(root, "src/content/library/synthetic.json");
const BROWSERS = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"];

/** projection: "hide" (synthetic fixtures load), "corrupt" (invalid data), "keep". Returns a session. */
export async function openSession({projection = "hide", port = 3113, debugPort = 9333, width = 1280, height = 900} = {}) {
  const browserPath = BROWSERS.find(existsSync);
  if (!browserPath) return null;
  const original = existsSync(priv) ? readFileSync(priv) : null;
  const procs = [];
  let profile;
  const kill = pid => spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {stdio: "ignore"});
  const restore = () => { if (original) writeFileSync(priv, original); else rmSync(priv, {force: true}); };
  const session = {port, restore, base: `http://localhost:${port}`};
  session.close = async () => {
    restore();
    for (const pid of procs) kill(pid);
    await delay(1500);
    const net = spawnSync("netstat", ["-ano", "-p", "tcp"], {encoding: "utf8"}).stdout ?? "";
    for (const line of net.split(/\r?\n/)) {
      const m = line.match(new RegExp(`^\\s*TCP\\s+\\S+:(${port}|${debugPort})\\s+\\S+\\s+LISTENING\\s+(\\d+)`));
      if (m) kill(Number(m[2]));
    }
    if (profile) try { rmSync(profile, {recursive: true, force: true}); } catch {}
  };
  try {
    if (projection === "hide") rmSync(priv, {force: true});
    if (projection === "corrupt") {
      const bad = JSON.parse((original ?? readFileSync(synthetic)).toString("utf8"));
      bad.resources[0].url = "http://insecure.example/x";
      mkdirSync(privDir, {recursive: true});
      writeFileSync(priv, JSON.stringify(bad));
    }
    const env = {...process.env, LIBRARY_MODE: "private", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_ANON_KEY: "dummy-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "dummy", NEXT_PUBLIC_SITE_URL: session.base};
    const next = spawn(process.execPath, [join(root, "node_modules/next/dist/bin/next"), "dev", "-p", String(port)], {cwd: root, env, stdio: "ignore"});
    procs.push(next.pid);
    profile = mkdtempSync(join(tmpdir(), "lib-browser-"));
    const br = spawn(browserPath, ["--headless=new", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", `--window-size=${width},${height}`, "about:blank"], {stdio: "ignore"});
    procs.push(br.pid);
    const waitHttp = async (url, ms) => { for (const end = Date.now() + ms; Date.now() < end; await delay(500)) { try { return await fetch(url); } catch {} } throw Error("timeout waiting for " + url); };
    await waitHttp(`${session.base}/en/library`, 120000);
    const targets = await (await waitHttp(`http://127.0.0.1:${debugPort}/json`, 30000)).json();
    const ws = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pending = new Map(); session.events = [];
    ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) pending.get(d.id)?.(d); else session.events.push(d); };
    const send = (method, params = {}) => new Promise(res => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({id: n, method, params})); });
    session.send = send;
    session.eval = async expr => (await send("Runtime.evaluate", {expression: expr, awaitPromise: true, returnByValue: true})).result?.result?.value;
    await send("Page.enable"); await send("Network.enable");
    await send("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: width < 600});
    session.resize = (w, h) => send("Emulation.setDeviceMetricsOverride", {width: w, height: h, deviceScaleFactor: 1, mobile: w < 600});
    session.goto = async path => { session.events.length = 0; await send("Page.navigate", {url: session.base + path}); await delay(300); };
    session.waitFor = async (expr, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end; await delay(300)) if (await session.eval(expr)) return true; return false; };
    session.status = () => session.events.find(e => e.method === "Network.responseReceived" && e.params.type === "Document")?.params.response.status;
    session.screenshot = async file => { const r = await send("Page.captureScreenshot", {format: "png"}); writeFileSync(file, Buffer.from(r.result.data, "base64")); };
    return session;
  } catch (e) { await session.close(); throw e; }
}
