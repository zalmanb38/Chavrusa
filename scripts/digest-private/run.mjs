import {spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {pathToFileURL} from "node:url";

const proxyKeys=["HTTP_PROXY","HTTPS_PROXY","NO_PROXY","ALL_PROXY","FTP_PROXY"].flatMap(k=>[k,k.toLowerCase()]);
const empty = value => value == null || (typeof value === "object" && Object.keys(value).length===0);
const exact = (a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function verify(c, image, live) {
  const h=c.HostConfig, n=c.NetworkSettings;
  const checks={
    image:c.Image===image && c.Config.User==="postgres" &&
      exact(c.Config.Entrypoint,["/usr/local/bin/node","scripts/digest-private/inside.mjs"]) && empty(c.Config.Cmd),
    network:h.NetworkMode==="none" && exact(Object.keys(n.Networks),["none"]) &&
      !n.Networks.none.IPAddress && !n.Networks.none.GlobalIPv6Address && !n.Networks.none.Gateway,
    ports:!h.PublishAllPorts && empty(h.PortBindings) && empty(n.Ports) && empty(c.Config.ExposedPorts),
    routes:empty(h.ExtraHosts) && empty(h.Links) && exact(h.Dns,["127.0.0.1"]),
    privileges:h.Privileged===false && h.ReadonlyRootfs===true && exact(h.CapDrop,["ALL"]) &&
      empty(h.CapAdd) && empty(h.Devices) && empty(h.DeviceRequests) && h.PidMode==="" &&
      ["private",""].includes(h.IpcMode) && exact(h.SecurityOpt,["no-new-privileges"]),
    mounts:empty(h.Binds) && empty(h.VolumesFrom) && empty(h.Mounts) && empty(c.Config.Volumes) &&
      (c.Mounts??[]).every(m=>m.Type==="tmpfs" && Object.hasOwn(h.Tmpfs,m.Destination)) &&
      exact(Object.keys(h.Tmpfs).sort(),["/app/.next","/tmp"]),
    environment: c.Config.Env.every(s=>["PATH","HOME","NEXT_TELEMETRY_DISABLED"].includes(s.split("=")[0]) || proxyKeys.some(k=>s===k+"=")),
    state:c.State.Status===(live?"running":"created")
  };
  for(const [field,ok] of Object.entries(checks)) if(!ok) throw Error("Fixture rejected: "+field);
}
function docker(args,allowFailure=false) {
  const r=spawnSync("docker",args,{encoding:"utf8",timeout:20000,stdio:["ignore","pipe","ignore"]});
  if(r.status!==0 && !allowFailure) throw Error("Fixture Docker "+args[0]+" failed");
  return r.status===0 ? r.stdout.trim() : null;
}
async function run(image) {
  if(!/^sha256:[a-f0-9]{64}$/.test(image??"")) throw Error("Expected prepared local image ID");
  if(process.env.DOCKER_HOST || process.env.DOCKER_CONTEXT ||
    !/^(unix:\/\/\/var\/run\/docker\.sock|npipe:\/\/\/\/\.\/pipe\/docker(?:DesktopLinuxEngine|_engine))$/.test(docker(["context","inspect","--format","{{.Endpoints.docker.Host}}"]))) throw Error("Local Docker context required");
  const label=randomUUID(), name="digest133-"+label;
  // Select only isolation fields. The engine emits environment names and an
  // empty-value marker, never environment values, process args or service logs.
  const fields = names => names.split(" ").map(k=>'"'+k+'":{{json (index . "'+k+'")}}').join(",");
  const view = '{"Image":{{json .Image}},"HostConfig":{{with .HostConfig}}{'+
    fields("NetworkMode PublishAllPorts PortBindings ExtraHosts Links Dns Privileged ReadonlyRootfs CapDrop CapAdd Devices DeviceRequests PidMode IpcMode SecurityOpt Binds VolumesFrom Mounts Tmpfs")+
    '}{{end}},"Mounts":{{json .Mounts}},"NetworkSettings":{{with .NetworkSettings}}{'+fields("Networks Ports")+
    '}{{end}},"State":{{with .State}}{'+fields("Status ExitCode")+'}{{end}},"Config":{{with .Config}}{'+
    fields("User Entrypoint Cmd ExposedPorts Volumes")+
    ',"Env":[{{range $i,$s := .Env}}{{if $i}},{{end}}{{if eq (index (split $s "=") 0 | printf "%s=") $s}}{{json $s}}{{else}}{{json (index (split $s "=") 0)}}{{end}}{{end}}]}{{end}}}';
  const inspect=()=>JSON.parse(docker(["inspect","--type","container","--format",view,name]));
  const cleanup=()=>{
    const owned=docker(["container","ls","-aq","--no-trunc","--filter","label=digest133.fixture="+label]);
    for(const id of owned.split(/\s+/).filter(Boolean)) docker(["rm","-fv",id]);
    if(docker(["container","ls","-aq","--filter","label=digest133.fixture="+label])) throw Error("Fixture cleanup incomplete");
  };
  const stop=()=>{try {cleanup();} finally {process.exit(1);}};
  for(const signal of ["SIGINT","SIGTERM","SIGHUP"]) process.once(signal,stop);
  try {
    docker(["create","--pull=never","--name",name,"--label","digest133.fixture="+label,
      ...proxyKeys.flatMap(k=>["--env",k+"="]),"--network","none","--dns","127.0.0.1","--cap-drop","ALL","--security-opt","no-new-privileges",
      "--read-only","--ipc","private","--tmpfs","/tmp:rw,nosuid,nodev,mode=1777",
      "--tmpfs","/app/.next:rw,nosuid,nodev,mode=1777","--restart","no",image]);
    verify(inspect(),image,false);
    docker(["start",name]);
    verify(inspect(),image,true);
    docker(["exec",name,"touch","/tmp/approved"]);
    const deadline=Date.now()+600000;
    while(Date.now()<deadline) {
      const c=inspect();
      if(c.State.Status==="exited") {
        const log=docker(["logs",name]);
        if(c.State.ExitCode!==0) throw Error("Fixture failed; "+(log.match(/^Private fixture failed at (database bootstrap|Auth readiness|migration \d{4}|PostgREST readiness|Next readiness|signed-in functional checks|network verification)$/m)?.[0]??"no approved stage diagnostic"));
        if(!log.includes("Signed-in edition order, ordinary Browse, Suggested, both block directions and community opt-out passed.")) throw Error("Missing functional confirmation");
        console.log("Signed-in edition order, ordinary Browse, Suggested, both block directions and community opt-out passed.");
        return;
      }
      verify(c,image,true);
      await delay(500);
    }
    throw Error("Fixture timed out");
  } finally { cleanup(); console.log("Fixture cleanup verified"); }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {await run(process.argv[2]);} catch(error){console.error(error.message);process.exitCode=1;}
}
