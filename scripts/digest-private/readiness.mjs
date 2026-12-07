import {setTimeout as delay} from "node:timers/promises";

export class ReadinessError extends Error {}

// Only these literal outcomes can cross the fixture boundary. Child output,
// HTTP response bodies and exceptions from fetch/spawn never enter diagnostics.
export async function waitReady(url, child, timeoutMs = 60000) {
  const deadline = performance.now() + timeoutMs;
  let category = "connection-timeout";
  while (performance.now() < deadline) {
    if (!child.pid) throw new ReadinessError("launch-failed");
    if (child.exitCode !== null || child.signalCode !== null) throw new ReadinessError("service-exited");
    try {
      const response = await fetch(url, {redirect:"error", signal:AbortSignal.timeout(3000)});
      await response.body?.cancel();
      if (response.ok) return;
      category = "http-not-ready";
    } catch { /* Only report the fixed category. */ }
    await delay(500);
  }
  throw new ReadinessError(category);
}

export function failureDiagnostic(output) {
  const line = output.trim();
  const valid = /^(?:Private fixture failed at (?:database bootstrap|network verification|signed-in functional checks|migration [0-9]{4})|Private fixture failed at (?:Auth|PostgREST|Next) readiness(?: \((?:launch-failed|service-exited|connection-timeout|http-not-ready)\))?)$/;
  return line.length <= 96 && valid.test(line) ? line : "no approved stage diagnostic";
}
