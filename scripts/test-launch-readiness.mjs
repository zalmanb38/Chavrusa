// Run with node --test scripts/test-launch-readiness.mjs
// Launch-readiness guards: security headers, noindex coverage, password rule.
// Synthetic input only; no network.
import assert from "node:assert/strict";
import { test } from "node:test";

const { SECURITY_HEADERS, NOINDEX_SEGMENTS } = await import("../src/lib/security-headers.ts");
const { passwordProblem } = await import("../src/lib/password-policy.ts");

test("security headers are present and framing is refused", () => {
  const map = Object.fromEntries(SECURITY_HEADERS.map((h) => [h.key, h.value]));
  assert.equal(map["X-Content-Type-Options"], "nosniff");
  assert.equal(map["X-Frame-Options"], "DENY");
  assert.match(map["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.ok(map["Referrer-Policy"]);
  assert.match(map["Permissions-Policy"], /camera=\(\)/);
});

test("every private or token page is covered by noindex", () => {
  for (const s of ["admin", "profile", "requests", "matches", "reset-password",
    "forgot-password", "confirm-age", "email-change", "unsubscribe"]) {
    assert.ok(NOINDEX_SEGMENTS.includes(s), s);
  }
  for (const s of ["about", "privacy", "terms", "contact", "safety", "library", "login", "signup"]) {
    assert.ok(!NOINDEX_SEGMENTS.includes(s), `${s} must stay indexable`);
  }
});

test("password rule: length, letter and number; Unicode letters count", () => {
  assert.equal(passwordProblem("abc1"), "tooShort");
  assert.equal(passwordProblem("abcdefgh"), "needsLetterAndDigit");
  assert.equal(passwordProblem("12345678"), "needsLetterAndDigit");
  assert.equal(passwordProblem("abcdefg1"), null);
  assert.equal(passwordProblem("שלוםשלום1"), null);
  assert.equal(passwordProblem("éééééé12"), null);
});

const { claimNotification, withinNotifyWindow, resetNotificationMemo, NOTIFY_WINDOW_MS } =
  await import("../src/lib/notify-guard.ts");

test("notification replay guard: one send per row state, fresh rows only", () => {
  resetNotificationMemo();
  const now = Date.now();
  assert.equal(claimNotification("connect_request:1:t1", now), true);
  assert.equal(claimNotification("connect_request:1:t1", now + 1000), false, "replay refused");
  assert.equal(claimNotification("connect_request:1:t2", now + 1000), true, "new state (counter) allowed");
  assert.equal(claimNotification("connect_request:1:t1", now + NOTIFY_WINDOW_MS + 1), true, "memo expires");
  assert.equal(withinNotifyWindow(new Date(now - 60_000).toISOString(), now), true);
  assert.equal(withinNotifyWindow(new Date(now - NOTIFY_WINDOW_MS - 1000).toISOString(), now), false);
  assert.equal(withinNotifyWindow("not a date", now), false);
  assert.equal(withinNotifyWindow(new Date(now + 1000).toISOString(), now), false, "a future timestamp is never fresh");
});
