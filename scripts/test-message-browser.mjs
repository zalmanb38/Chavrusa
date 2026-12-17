// Optional browser regression. Set MESSAGE_PLAYWRIGHT to an installed Playwright
// module and CHROME_BIN to a Chromium executable. All fixtures run on loopback.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

test("match page reconciles sends and incoming rows during read writes", {
  skip: !process.env.MESSAGE_PLAYWRIGHT && "requires local Playwright and Chromium",
  timeout: 120000,
}, async t => {
  const { chromium } = await import(process.env.MESSAGE_PLAYWRIGHT);
  const match = "synthetic-match";
  const otherMatch = "another-match";
  const viewer = "synthetic-viewer";
  const partner = "synthetic-partner";
  function row(id, sender_id, second) {
    return { id, connect_request_id: match, sender_id, body: id,
      created_at: `2026-01-01T00:00:0${second}Z`, read_at: null };
  }
  const first = row("first incoming", partner, 1);
  const second = row("second incoming", partner, 2);
  const sent = row("my reply", viewer, 3);
  const rows = [first];
  const queries = [];
  let releaseFirst;
  let writeCount = 0;
  let insertCount = 0;
  let rateLimited = true;
  let refuseRead = false;
  const db = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const table = url.pathname.split("/").pop();
    let result = [];
    if (url.pathname === "/auth/v1/user") result = { id: viewer };
    if (table === "connect_requests") {
      const detail = { id: match, requester_id: viewer, recipient_id: partner, status: "accepted" };
      if (url.searchParams.has("id")) result = [{ ...detail, id: url.searchParams.get("id").slice(3) }];
      if (url.searchParams.get("status") === "eq.accepted") {
        result = [{ ...detail, created_at: first.created_at,
          requester: { id: viewer, name: "Viewer" }, recipient: { id: partner, name: "Partner" } },
          { ...detail, id: otherMatch, created_at: first.created_at,
            requester: { id: viewer, name: "Viewer" }, recipient: { id: "other", name: "Other partner" } }];
      }
    }
    if (table === "messages") {
      const params = url.searchParams;
      if (req.method === "PATCH") {
        queries.push(Object.fromEntries(params));
        writeCount++;
        if (refuseRead) res.statusCode = 403;
        else {
          for (const r of rows) if (r.sender_id !== viewer) r.read_at = sent.created_at;
          if (writeCount === 1) await new Promise(resolve => { releaseFirst = resolve; });
        }
      } else if (req.method === "POST") {
        insertCount++;
        const posted = JSON.parse(await new Promise(r => { let b = ""; req.on("data", c => { b += c; }); req.on("end", () => r(b || "{}")); }));
        sent.id = posted.id ?? sent.id; result = [sent]; // The next thread GET deliberately lags the insert.
      } else if (req.method === "HEAD") {
        let count = rows.filter(r => r.sender_id !== viewer && !r.read_at).length;
        if (params.has("created_at")) count = rateLimited ? 1000 : 0;
        // Suppress the optional notification path inside the test transport.
        if (req.headers.apikey === "synthetic-admin") count = 0;
        res.setHeader("Content-Range", `*/${count}`);
      } else if (params.has("id")) result = rows.filter(r => r.id === params.get("id").slice(3)); // idempotent-send lookup
      else if (params.has("read_at")) result = rows.filter(r => !r.read_at);
      else if (params.get("connect_request_id") === "eq." + match) result = rows;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  const dbPort = await listen(db);
  t.after(() => { releaseFirst?.(); db.closeAllConnections(); db.close(); });
  const reserve = createServer();
  const port = await listen(reserve);
  await new Promise(resolve => reserve.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev",
    "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { PATH: process.env.PATH, HOME: "/tmp", NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${dbPort}`,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic", SUPABASE_SERVICE_ROLE_KEY: "synthetic-admin" },
    stdio: ["ignore", "pipe", "pipe"], detached: true,
  });
  t.after(() => { if (app.exitCode === null) process.kill(-app.pid, "SIGTERM"); });
  let log = "";
  app.stdout.on("data", chunk => { log += chunk; });
  app.stderr.on("data", chunk => { log += chunk; });
  for (let i = 0; !log.includes("Ready") && i < 300; i++) {
    assert.equal(app.exitCode, null, log);
    await delay(100);
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  t.after(() => browser.close());
  const context = await browser.newContext({ timezoneId: "Pacific/Auckland", locale: "en-US" });
  const page = await context.newPage();
  const session = { access_token: "synthetic", refresh_token: "synthetic",
    expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: viewer } };
  await context.addCookies([{ name: "sb-127-auth-token", url: base,
    value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url") },
    // The 18+ gate (proxy.ts) skips its lookup for a member with this cookie.
    { name: "cl_age_ok", value: viewer, url: base }]);
  await context.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1"
    ? route.continue() : route.abort());
  await page.goto(base + "/en/requests");
  await page.getByText("1 new message", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Partner", exact: true }).click();
  const composer = page.locator("#message-body");
  const submit = page.locator("form").filter({ has: composer }).locator("button");
  const badge = page.getByLabel("1 unread message", { exact: true }).first();
  await badge.waitFor({ state: "attached" });
  await composer.fill(sent.body);
  await page.route("**/api/messages", route => route.fulfill({ status: 403, body: "{}" }), { times: 1 });
  await submit.click();
  await page.getByRole("alert").filter({ hasText: "didn't send" }).waitFor();
  assert.equal(await composer.inputValue(), sent.body);
  await submit.click();
  await page.getByRole("alert").filter({ hasText: "lot of messages" }).waitFor();
  assert.equal(await composer.inputValue(), sent.body);
  assert.equal(writeCount, 1);
  rows.push(second);
  rateLimited = false;
  await composer.evaluate(input => {
    input.form.requestSubmit();
    input.form.requestSubmit();
  });
  const bodies = page.locator("ol li bdi");
  // Times are shown in the viewer's own zone, not the server's (UTC):
  // 00:00:01Z on 1 Jan is 1:00 PM in Auckland (NZDT).
  assert.match(await page.locator("ol li span").first().textContent(), /Jan 1, 2026.*1:00\s?PM/);
  await page.getByText(second.body, { exact: true }).waitFor();
  assert.deepEqual(await bodies.allTextContents(), [first.body, second.body, sent.body]);
  assert.equal(writeCount, 1);
  assert.equal(await composer.inputValue(), "");
  rows.push(sent);
  releaseFirst();
  await badge.waitFor({ state: "detached" });
  assert.equal(writeCount, 2);
  assert.equal(insertCount, 1);
  assert.deepEqual(await bodies.allTextContents(), [first.body, second.body, sent.body]);
  for (const params of queries) {
    assert.equal(params.connect_request_id, "eq." + match);
    assert.equal(params.sender_id, "neq." + viewer);
    assert.equal(params.read_at, "is.null");
  }
  const requestsPage = await context.newPage();
  await requestsPage.goto(base + "/en/requests");
  await requestsPage.getByRole("link", { name: "Partner", exact: true }).waitFor();
  assert.equal(await requestsPage.getByText("1 new message", { exact: true }).count(), 0);
  await requestsPage.close();

  refuseRead = true;
  rows.push(row("unread after failed write", partner, 4));
  let refreshes = 0;
  page.on("request", req => { if (req.headers().rsc === "1") refreshes++; });
  const failure = page.waitForResponse(r => r.url().endsWith("/api/messages/read") && !r.ok());
  await page.reload();
  await badge.waitFor({ state: "attached" });
  await failure;
  const afterFailure = refreshes;
  await delay(500);
  assert.equal(writeCount, 3);
  assert.equal(refreshes, afterFailure);
  assert.equal(await badge.textContent(), "1");
  await composer.fill("draft for first thread");
  await page.locator('main a[href="/en/requests"]').first().click();
  await page.getByText("1 new message", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Other partner", exact: true }).click();
  await composer.waitFor();
  assert.equal(await composer.inputValue(), "");
  assert.equal(await bodies.count(), 0);
  assert.equal(writeCount, 3);
});
