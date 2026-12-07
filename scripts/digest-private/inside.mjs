// PID 1 owns all subprocesses. The engine removes the namespace on exit.
import {networkInterfaces} from "node:os";
import {readFileSync, readdirSync} from "node:fs";
import {spawn, spawnSync} from "node:child_process";
import {createServer, request} from "node:http";
import {createHmac, randomBytes} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";

function isolated() {
  if (readdirSync("/sys/class/net").join() !== "lo" ||
      Object.values(networkInterfaces()).flat().some(x => !x.internal) ||
      readFileSync("/proc/net/route","utf8").trim().split("\n").length !== 1 ||
      readFileSync("/proc/net/ipv6_route","utf8").trim().split("\n").some(r => r && !/\slo$/.test(r))) {
    throw Error("unexpected network interface or route");
  }
}
let stage = "network verification";
const stdio = ["pipe","ignore","ignore"];
function run(bin,args,input) {
  if (spawnSync(bin,args,{input,stdio,timeout:120000}).status !== 0) throw Error();
}
function start(bin,args,env={}) {
  const child = spawn(bin,args,{env:{...process.env,...env},stdio:"ignore"});
  child.on("error",()=>process.exit(1));
  return child;
}
async function ready(url,child) {
  for (let i=0;i<120;i++) {
    if (child.exitCode !== null) throw Error();
    try { if ((await fetch(url,{signal:AbortSignal.timeout(3000)})).ok) return; } catch {}
    await delay(500);
  }
  throw Error();
}
try {
  isolated();
  // Controller verifies live metadata while only this process is waiting.
  for(let i=0;!readdirSync("/tmp").includes("approved");i++) {
    if(i===120) throw Error();
    await delay(250);
  }
  isolated();
  setInterval(()=>{try { isolated(); } catch { process.exit(1); }},500).unref();
  stage="database bootstrap";
  run("initdb",["-D","/tmp/db","-U","postgres","--auth=trust","--no-locale","--encoding=UTF8"]);
  run("pg_ctl",["-D","/tmp/db","-l","/tmp/pg.log","-o","-k /tmp -c listen_addresses=127.0.0.1","-w","start"]);
  const sql = input=>run("psql",["-X","-v","ON_ERROR_STOP=1","-h","/tmp","-U","postgres"],input);
  sql(readFileSync("scripts/digest-private/bootstrap.sql"));
  const secret=randomBytes(48).toString("hex");
  const api="http://127.0.0.1:55321";
  const auth=start("auth",[],{GOTRUE_DB_DRIVER:"postgres",GOTRUE_DB_DATABASE_URL:"postgresql://supabase_auth_admin@127.0.0.1/postgres",
    GOTRUE_DB_MIGRATIONS_PATH:"/usr/local/etc/auth/migrations",GOTRUE_API_HOST:"127.0.0.1",GOTRUE_API_PORT:"9999",
    API_EXTERNAL_URL:api,GOTRUE_SITE_URL:"http://127.0.0.1:35419",GOTRUE_JWT_SECRET:secret,GOTRUE_JWT_ADMIN_ROLES:"service_role",GOTRUE_JWT_AUD:"authenticated",
    GOTRUE_EXTERNAL_EMAIL_ENABLED:"true",GOTRUE_MAILER_AUTOCONFIRM:"true"});
  stage="Auth readiness";
  await ready("http://127.0.0.1:9999/health",auth);
  const files=readdirSync("supabase/migrations").filter(f=>/^\d{4}_.*\.sql$/.test(f) && +f.slice(0,4)<=52).sort();
  if(!files.at(-1)?.startsWith("0052_")) throw Error();
  for(const file of files) { stage="migration "+file.slice(0,4); sql(readFileSync("supabase/migrations/"+file)); }
  stage="PostgREST readiness";
  const rest=start("postgrest",[],{PGRST_DB_URI:"postgresql://authenticator@127.0.0.1/postgres",PGRST_DB_SCHEMAS:"public",
    PGRST_DB_ANON_ROLE:"anon",PGRST_SERVER_HOST:"127.0.0.1",PGRST_SERVER_PORT:"3001",PGRST_JWT_SECRET:secret});
  await ready("http://127.0.0.1:3001/",rest);
  // Minimal local gateway. Only the two fixed upstream services are routable.
  createServer((req,res)=>{
    const prefix=["/auth/v1","/rest/v1"].find(p=>req.url.startsWith(p+"/"));
    if(!prefix) {res.writeHead(404).end();return;}
    const upstream=request({hostname:"127.0.0.1",port:prefix==="/auth/v1"?9999:3001,path:req.url.slice(prefix.length),method:req.method,headers:req.headers},
      reply=>{res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);});
    upstream.on("error",()=>res.writeHead(502).end());
    req.pipe(upstream);
  }).listen(55321,"127.0.0.1");
  function jwt(role) {
    const enc=obj=>Buffer.from(JSON.stringify(obj)).toString("base64url");
    const content=enc({alg:"HS256",typ:"JWT"})+"."+enc({role,exp:Math.floor(Date.now()/1000)+3600});
    return content+"."+createHmac("sha256",secret).update(content).digest("base64url");
  }
  const keys={API_URL:api,ANON_KEY:jwt("anon"),SERVICE_ROLE_KEY:jwt("service_role")};
  stage="Next readiness";
  const app=start("node",["node_modules/next/dist/bin/next","dev","-H","127.0.0.1","-p","35419"],{
    NEXT_PUBLIC_SUPABASE_URL:api,NEXT_PUBLIC_SUPABASE_ANON_KEY:keys.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:keys.SERVICE_ROLE_KEY,
    WELCOME_EMAIL_ENABLED:"false",NEW_MEMBER_DIGEST_ENABLED:"false",NEXT_PUBLIC_REQUIRE_PHONE_VERIFICATION:"false"});
  await ready("http://127.0.0.1:35419/en/login",app);
  stage="signed-in functional checks";
  run("node",["scripts/check-digest-local-stack.mjs"],JSON.stringify(keys));
  isolated();
  console.log("Signed-in edition order, ordinary Browse, Suggested, both block directions and community opt-out passed.");
  process.exit(0);
} catch {
  console.log("Private fixture failed at "+stage);
  process.exit(1);
}
