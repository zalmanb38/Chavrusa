// Inspect only Docker's binding fields. Never fetch container env, logs or stack status.
import {spawnSync} from "node:child_process";
import {isIP} from "node:net";
import {randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";

const loopbacks = new Set(["127.0.0.1", "::1"]);
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const port = value => typeof value === "string" && /^[1-9]\d{0,4}$/.test(value) && +value <= 65535;
const safeIP = value => value === "" ? "unspecified" : typeof value === "string" && isIP(value) ? value : "unknown";

function bindings(source, side, label) {
  if (!record(source)) throw Error(label + ": missing " + side + " bindings");
  const rows = [];
  for (const [key, list] of Object.entries(source)) {
    const [containerPort, protocol, ...extra] = key.split("/");
    if (!port(containerPort) || !["tcp","udp"].includes(protocol) || extra.length) {
      throw Error(label + ": unknown container port or protocol");
    }
    // Docker lists exposed-only ports with a null value in NetworkSettings.
    if (side === "actual" && list === null) continue;
    if (!Array.isArray(list) || !list.length) throw Error(label + ": missing " + side + " mapping");
    for (const item of list) {
      const ip = safeIP(item?.HostIp);
      const host = port(item?.HostPort) ? item.HostPort : "unknown";
      rows.push({side, ip, host, containerPort, protocol});
    }
  }
  return rows;
}

export function checkBindings({label,requested,actual,expected,started}) {
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(label)) throw Error("Unknown fixture service");
  const rows = bindings(requested,"requested",label);
  if (started) rows.push(...bindings(actual,"actual",label));
  const key = row => [row.ip,row.host,row.containerPort,row.protocol].join("|");
  for (const side of started ? ["requested","actual"] : ["requested"]) {
    const mappings = rows.filter(r=>r.side===side);
    if (mappings.length!==expected.length || mappings.some(r=>!loopbacks.has(r.ip)) ||
        mappings.map(key).sort().join(",") !== expected.map(key).sort().join(",")) {
      const detail = rows.map(r=>`${r.side}=${r.ip} host=${r.host} container=${r.containerPort}/${r.protocol}`).join("; ");
      throw Error(label + ": unexpected mapping; " + (detail || "no records"));
    }
  }
  return rows;
}

function docker(args) {
  const run=spawnSync("docker",args,{encoding:"utf8",windowsHide:true,stdio:["ignore","pipe","ignore"]});
  if (run.status!==0) throw Error("Docker " + args[0] + " failed (details suppressed)");
  return run.stdout.trim();
}

function inspect(container, field) {
  try { return JSON.parse(docker(["inspect","--format","{{json "+field+"}}",container])); }
  catch { throw Error("Unavailable structured Docker binding metadata"); }
}

const expectedProbe=[{ip:"127.0.0.1",host:"55491",containerPort:"18080",protocol:"tcp"}];

function verifyProbe(container,started) {
  if (inspect(container,".HostConfig.PublishAllPorts")!==false) throw Error("probe: unexpected publish-all setting");
  const rows=checkBindings({label:"probe",requested:inspect(container,".HostConfig.PortBindings"),
    actual:started ? inspect(container,".NetworkSettings.Ports") : undefined,expected:expectedProbe,started});
  for(const r of rows) console.log(`probe ${r.side}=${r.ip} host=${r.host} container=${r.containerPort}/${r.protocol}`);
}

function diagnostic(image) {
  if (!/^sha256:[a-f0-9]{64}$/.test(image??"")) throw Error("Supply a cached fixture image ID");
  const context=docker(["context","inspect","--format","{{.Endpoints.docker.Host}}"]);
  if (!/^npipe:\/\/\/\/\.\/pipe\/docker(?:DesktopLinuxEngine|_engine)$/.test(context) ||
      process.env.DOCKER_HOST || process.env.DOCKER_CONTEXT) throw Error("Expected local Windows Desktop named-pipe context");
  const network="digest-bind-"+randomUUID();
  const owned=[];
  let createdNetwork=false;
  try {
    docker(["network","create","--internal","--driver","bridge","--opt","com.docker.network.bridge.host_binding_ipv4=127.0.0.1",network]);
    createdNetwork=true;
    for (const explicit of [false,true]) {
      const container=docker(["create","--pull=never","--network",network,"--read-only","--cap-drop","ALL",
        "--security-opt","no-new-privileges","--user","65534:65534","--entrypoint","/bin/sleep",
        "-p",(explicit?"127.0.0.1:":"")+"55491:18080/tcp", image,"45"]);
      owned.push(container);
      if (!explicit) {
        // Match the CLI syntax on a STOPPED container. Never start this one.
        const rows=bindings(inspect(container,".HostConfig.PortBindings"),"requested","cli-shape");
        for(const r of rows) console.log(`cli-shape (never started) requested=${r.ip} host=${r.host} container=${r.containerPort}/${r.protocol}`);
        continue;
      }
      verifyProbe(container,false);
      docker(["start",container]); // /bin/sleep only; no server, mounts, secrets or member data.
      verifyProbe(container,true);
    }
  } finally {
    let failed=false;
    for(const id of owned.reverse()) {
      try { docker(["rm","-fv",id]); } catch { failed=true; }
    }
    if(createdNetwork) { try { docker(["network","rm",network]); } catch { failed=true; } }
    if(failed) throw Error("Probe cleanup incomplete; inspect disposable network "+network);
  }
}

// Expected published ports for the unmodified CLI 3.5.0 JSONC fixture layout.
const layout = {kong:["55321","8000"],db:["55322","5432"],studio:["55323","3000"],
  inbucket:["55324","8025"],analytics:["55327","4000"]};

function verifyStack(project) {
  if (!/^digest133-[a-f0-9]{32}$/.test(project)) throw Error("Invalid fixture project");
  const ids=docker(["ps","--filter","network="+project,"--format","{{.ID}}"]).split(/\s+/).filter(Boolean);
  if (!ids.length) throw Error("No running fixture containers");
  const seen=new Set();
  for (const id of ids) {
    const name=inspect(id,".Name");
    const match=typeof name==="string" && name.match(new RegExp("^/supabase_([a-z][a-z0-9_-]*)_"+project+"$"));
    if (!match || seen.has(match[1])) throw Error("Unknown or duplicate fixture service");
    const service=match[1];
    seen.add(service);
    if (inspect(id,".HostConfig.PublishAllPorts")!==false || inspect(id,".HostConfig.NetworkMode")!==project) {
      throw Error("Unexpected publish-all or fixture network mode");
    }
    const pair=Object.hasOwn(layout,service) ? layout[service] : null;
    const expected=pair ? [{ip:"127.0.0.1",host:pair[0],containerPort:pair[1],protocol:"tcp"}] : [];
    checkBindings({label:service.replaceAll("_","-"),requested:inspect(id,".HostConfig.PortBindings"),
      actual:inspect(id,".NetworkSettings.Ports"),expected,started:true});
  }
  for(const service of Object.keys(layout)) if (!seen.has(service)) throw Error("Missing fixture service: "+service);
}

export function assertStockPlan() {
  // Pinned formatPortBindingFlag emits only hostPort:containerPort. Neither
  // Docker's default nor a successful unrelated canary changes that request.
  throw Error("Stock Supabase CLI 3.5.0 omits the host address on published ports. Fixture startup blocked before container creation.");
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    switch(process.argv[2]) {
      case "diagnose": diagnostic(process.argv[3]); break;
      case "verify-stack": verifyStack(process.argv[3]); break;
      case "stock-preflight": assertStockPlan(); break;
      default: throw Error("Unknown fixture guard mode");
    }
  }
  catch(error) { console.error(error.message); process.exitCode=1; }
}
