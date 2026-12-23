import test from "node:test";
import assert from "node:assert/strict";
import {failureDiagnostic, waitReady} from "./digest-private/readiness.mjs";

test("readiness reports only bounded, known service and phase combinations",()=>{
  for (const phase of ["Auth","PostgREST","Next"]) {
    for (const reason of ["launch-failed","service-exited","connection-timeout","http-not-ready","http-timeout","http-transport"]) {
      const line = `Private fixture failed at ${phase} readiness (${reason})`;
      assert.equal(failureDiagnostic(line+"\n"),line);
    }
  }
  for (const data of ["private@example.invalid","Private fixture failed at Auth readiness (postgres://user:secret@host)",
    "Private fixture failed at Auth readiness\nsecret","Private fixture failed at database bootstrap (service-exited)",
    "private".repeat(1000)]) assert.equal(failureDiagnostic(data),"no approved stage diagnostic");
});

test("launch, exit and deadline are classified without disclosing process or endpoint details",async()=>{
  for (const [child,reason,limit] of [
    [{pid:undefined},"launch-failed",1000],[{pid:1,exitCode:1,signalCode:null},"service-exited",1000],
    [{pid:1,exitCode:null,signalCode:"SIGTERM"},"service-exited",1000],[{pid:1,exitCode:null,signalCode:null},"connection-timeout",0]
  ]) await assert.rejects(waitReady("synthetic-private-value",child,limit),{message:reason});
});


test("distinguishes an open listener with stalled headers from a route redirect",async()=>{
  const {createServer}=await import("node:http");
  // Fake clock: only sleep() advances it, so the verdict never depends on how
// fast the runner is. The limit for "stalled" is also the real fetch abort.
for(const [mode,reason,limit] of [["stalled","http-timeout",1500],["redirect","http-not-ready",3000]]) {
    let t=0; const clock={now:()=>t,sleep:async ms=>{t+=ms;}};
    const server=createServer((_req,res)=>{ if(mode==="redirect") res.writeHead(307,{location:"/other"}).end(); });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    try {
      const child={pid:1,exitCode:null,signalCode:null};
      await assert.rejects(waitReady("http://127.0.0.1:"+server.address().port,child,limit,clock),{message:reason});
    } finally { server.closeAllConnections(); server.close(); }
  }
});
