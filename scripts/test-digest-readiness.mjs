import test from "node:test";
import assert from "node:assert/strict";
import {failureDiagnostic, waitReady} from "./digest-private/readiness.mjs";

test("readiness reports only bounded, known service and phase combinations",()=>{
  for (const phase of ["Auth","PostgREST","Next"]) {
    for (const reason of ["launch-failed","service-exited","connection-timeout","http-not-ready"]) {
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
    [{pid:1,exitCode:null,signalCode:"SIGTERM"},"service-exited",1000],[{},"connection-timeout",0]
  ]) await assert.rejects(waitReady("synthetic-private-value",child,limit),{message:reason});
});
