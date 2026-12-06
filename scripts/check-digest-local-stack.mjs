// Standalone integration fixture for the dedicated disposable Windows stack.
// Reads ONLY its CLI status on stdin. All network destinations are loopback.
import {createServerClient} from "@supabase/ssr";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
const config = JSON.parse(readFileSync(0,"utf8").replace(/^\uFEFF/,""));
assert.equal(config.API_URL,"http://127.0.0.1:55321");
assert.ok(config.ANON_KEY && config.SERVICE_ROLE_KEY);
const url = config.API_URL;
const service = config.SERVICE_ROLE_KEY, anon = config.ANON_KEY;
async function call(path, method, body, token=service, key=service) {
  const response = await fetch(url+path, {method, redirect:"error", headers:{
    apikey:key, Authorization:"Bearer "+token, "Content-Type":"application/json",

  }, ...(body === undefined ? {} : {body:JSON.stringify(body)})});
  return {status:response.status, data: await response.json().catch(()=>null)};
}
async function ok(path, method, body, token, key) {
  const {status,data} = await call(path,method,body,token,key);
  assert.ok(status>=200 && status<300, "Local fixture request failed with HTTP "+status);
  return data;
}
const rpc=(name,args)=>ok("/rest/v1/rpc/"+name,"POST",args);
const password=randomUUID()+"Aa9!";
const dayMs=86400000;
const shifted=new Date(Date.now()-15*3600000);
const cutoff=Date.UTC(shifted.getUTCFullYear(),shifted.getUTCMonth(),shifted.getUTCDate()-shifted.getUTCDay(),15);
async function member(age,daysAgo,name) {
  const email=randomUUID()+"@example.invalid";
  const account=await ok("/auth/v1/admin/users","POST",{email,password,email_confirm:true,user_metadata:{age_confirmed:age}});
  await ok("/rest/v1/profiles?id=eq."+account.id,"PATCH",{name,is_active:true,is_looking:true,
    languages:["en"],preference:"both",topics:["chumash"],created_at:new Date(cutoff-daysAgo*dayMs).toISOString()});
  return {id:account.id,email};
}
const reader=await member(true,30,"Synthetic Reader");
const learner=await member(true,1,"Synthetic Included");
await member(false,1,"Synthetic Excluded");
const session=await ok("/auth/v1/token?grant_type=password","POST",{email:reader.email,password},anon,anon);
const openArgs={p_phone:false,p_topics:["chumash"]};
for(const token of [anon,session.access_token]) {
  const denied=await call("/rest/v1/rpc/weekly_digest_open","POST",openArgs,token,anon);
  assert.ok([401,403,404].includes(denied.status));
}
const edition=await rpc("weekly_digest_open",openArgs);
const args={p_week:edition.week,p_id:reader.id,p_phone:false};
const row=await rpc("weekly_digest_read",args);
assert.equal(row.new_member_count,1);
const claim={...args,p_content:row,p_fingerprint:"fixture"};
const outcomes=await Promise.all([rpc("weekly_digest_claim",claim),rpc("weekly_digest_claim",claim)]);
assert.deepEqual(outcomes.sort(),["claimed","skipped"]);
assert.equal(await rpc("weekly_digest_accept",{p_week:edition.week,p_id:reader.id,p_fingerprint:"fixture"}),true);
const browseArgs={p_week:edition.week,p_viewer:reader.id,p_topic:"chumash",p_phone:false};
for(const token of [anon,session.access_token]) {
  const denied=await call("/rest/v1/rpc/weekly_digest_browse","POST",browseArgs,token,anon);
  assert.ok([401,403,404].includes(denied.status));
}
const browse=()=>rpc("weekly_digest_browse",browseArgs);
assert.equal((await browse()).length,1);
assert.ok((await browse())[0].id===learner.id);
// The accompanying procedure starts this app with the same loopback project.
const app="http://127.0.0.1:35419";
const cookies = new Map();
const browserSession=createServerClient(url,anon,{cookies:{
  getAll:()=>Array.from(cookies,([name,value])=>({name,value})),
  setAll:values=>values.forEach(({name,value})=>cookies.set(name,value)),
}});
const {error}=await browserSession.auth.setSession(session);
assert.ok(!error,"Could not establish a synthetic local session");
const cookie=Array.from(cookies,([k,v])=>k+"="+v).join("; ");
const path="/en/browse?edition="+edition.week+"&editionTopic=chumash";
const guest=await fetch(app+path,{redirect:"manual"});
assert.ok([303,307,308].includes(guest.status),"Expected an internal sign-in redirect");
const login=new URL(guest.headers.get("location"),app);
assert.equal(login.pathname,"/en/login");
assert.equal(login.searchParams.get("next"),path);
const memberPage=await fetch(app+path,{headers:{cookie},redirect:"manual"});
assert.equal(memberPage.status,200);
const html=await memberPage.text();
assert.ok(html.includes("Synthetic Included") && !html.includes("Synthetic Excluded"),"Edition results differed");
for(const ordinary of ["/en/browse","/en/browse?view=suggested"]){
  const res=await fetch(app+ordinary,{headers:{cookie},redirect:"manual"});
  assert.equal(res.status,200);
}
for(const [blocker,blocked] of [[reader,learner],[learner,reader]]) {
  await ok("/rest/v1/blocks","POST",{blocker_id:blocker.id,blocked_id:blocked.id});
  assert.equal((await browse()).length,0);
  await ok("/rest/v1/blocks?blocker_id=eq."+blocker.id+"&blocked_id=eq."+blocked.id,"DELETE");
}
await ok("/rest/v1/notification_preferences?id=eq."+reader.id,"PATCH",{new_member_emails:false});
assert.equal((await browse()).length,0);
console.log("Local Auth, REST permissions, age gate, contention, personalized results, blocks and preference checks passed.");
