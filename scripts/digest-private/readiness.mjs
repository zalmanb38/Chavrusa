import {setTimeout as delay} from "node:timers/promises";

import {createConnection} from "node:net";

export class ReadinessError extends Error {}

// Only these literal outcomes can cross the fixture boundary. Child output,
// HTTP response bodies and exceptions from fetch/spawn never enter diagnostics.
function canConnect(endpoint, timeout) {
  return new Promise(resolve=>{
    const socket = createConnection({host:endpoint.hostname, port:Number(endpoint.port)});
    function finish(connected) { socket.destroy(); resolve(connected); }
    socket.setTimeout(timeout,()=>finish(false));
    socket.once("error",()=>finish(false));
    socket.once("connect",()=>finish(true));
  });
}

// `clock` is injectable so tests do not depend on wall-clock speed.
export async function waitReady(url, child, timeoutMs = 60000, clock = {now:()=>performance.now(), sleep:delay}) {
  const deadline = clock.now() + timeoutMs;
  let category = "connection-timeout";
  while (clock.now() < deadline) {
    if (!child.pid) throw new ReadinessError("launch-failed");
    if (child.exitCode !== null || child.signalCode !== null) throw new ReadinessError("service-exited");
    const remaining = () => Math.max(1, Math.ceil(deadline - clock.now()));
    if (await canConnect(new URL(url),Math.min(1000,remaining()))) {
      try {
        const response = await fetch(url, {redirect:"manual", signal:AbortSignal.timeout(Math.min(3000,remaining()))});
        await response.body?.cancel();
        if (response.ok) return;
        category = "http-not-ready";
      } catch (error) {
        category = error.name === "TimeoutError" ? "http-timeout" : "http-transport";
      }
    }
    await clock.sleep(Math.min(500,remaining()));
  }
  if (child.exitCode !== null || child.signalCode !== null) throw new ReadinessError("service-exited");
  throw new ReadinessError(category);
}

export function failureDiagnostic(output) {
  const line = output.trim();
  const valid = /^(?:Private fixture failed at (?:database bootstrap|network verification|signed-in functional checks|migration [0-9]{4})|Private fixture failed at (?:Auth|PostgREST|Next) readiness(?: \((?:launch-failed|service-exited|connection-timeout|http-timeout|http-transport|http-not-ready)\))?)$/;
  return line.length <= 96 && valid.test(line) ? line : "no approved stage diagnostic";
}
