import {test} from "node:test";
import assert from "node:assert/strict";
import {assertStockPlan,checkBindings} from "./digest-port-guard.mjs";

const rows=ip=>({"18080/tcp":[{HostIp:ip,HostPort:"55491"}]});
const expected=ip=>[{ip,host:"55491",containerPort:"18080",protocol:"tcp"}];
const check=(req,actual,plan=expected("127.0.0.1"))=>checkBindings({
  label:"probe",requested:req,actual,expected:plan,started:true,
});

test("stock startup is blocked before execution",()=>assert.throws(assertStockPlan,/startup blocked/));
test("accept exact requested and effective mappings, including explicit IPv6 loopback",()=>{
  for(const ip of ["127.0.0.1","::1"]) assert.equal(check(rows(ip),rows(ip),expected(ip)).length,2);
  assert.deepEqual(check({},{"8025/tcp":null},[]),[]);
});
test("reject omitted, wildcard, malformed, missing, extra or mismatched records on either side",()=>{
  const extra=rows("127.0.0.1");
  extra["18080/tcp"].push({HostIp:"::",HostPort:"55491"});
  for(const bad of [rows(""),rows("0.0.0.0"),rows("::"),rows("::1"),rows("192.0.2.1"),
    rows("sensitive-string"),extra,{},null,{"18080/tcp":[{HostIp:"127.0.0.1",HostPort:"1234"}]},
    {"18080/tcp":[]},{"18080/udp":[{HostIp:"127.0.0.1",HostPort:"55491"}]}]) {
    for(const pair of [[bad,rows("127.0.0.1")],[rows("127.0.0.1"),bad]]) {
      assert.throws(()=>check(...pair),e=>!e.message.includes("sensitive-string"));
    }
  }
});
