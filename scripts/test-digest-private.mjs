import test from "node:test";
import assert from "node:assert/strict";
import {verify} from "./digest-private/run.mjs";
const image="sha256:"+"1".repeat(64);
function fixture() {
  return {Image:image,Config:{User:"postgres",Entrypoint:["/usr/local/bin/node","scripts/digest-private/inside.mjs"],Env:["HOME=/tmp"]},
    HostConfig:{NetworkMode:"none",PublishAllPorts:false,Dns:["127.0.0.1"],Privileged:false,ReadonlyRootfs:true,CapDrop:["ALL"],
      PidMode:"",IpcMode:"private",SecurityOpt:["no-new-privileges"],Tmpfs:{"/tmp":"rw"}},
    NetworkSettings:{Networks:{none:{}}},State:{Status:"created"}};
}
test("pre-start and live fixture metadata",()=>{
  const c=fixture(); verify(c,image,false);
  c.State.Status="running";verify(c,image,true);
});
test("reject routes, DNS, published ports, host access, or unexpected processes before and during tests",()=>{
  for(const bad of [
    c=>c.HostConfig.Tmpfs["/app/.next"]="rw", c=>c.HostConfig.NetworkMode="host", c=>c.NetworkSettings.Networks.bridge={},
    c=>c.NetworkSettings.Networks.none.Gateway="172.17.0.1",c=>c.HostConfig.ExtraHosts=["host:host-gateway"],
    c=>c.HostConfig.Dns=["127.0.0.11"],c=>c.HostConfig.Privileged=true,c=>c.HostConfig.CapAdd=["NET_ADMIN"],
    c=>c.HostConfig.Binds=["/var/run/docker.sock:/sock"],c=>c.HostConfig.PidMode="host",
    c=>c.HostConfig.PortBindings={"80/tcp":[{HostIp:"::",HostPort:"80"}]},c=>c.HostConfig.PublishAllPorts=true,
    c=>c.NetworkSettings.Ports={"80/tcp":[{HostIp:"0.0.0.0",HostPort:"80"}]},c=>c.Config.Cmd=["other"],
    c=>c.Config.Env.push("HTTP_PROXY=redacted"),c=>c.Mounts=[{Type:"volume",Destination:"/data"}]
  ]) for(const live of [false,true]) {
    const c=fixture(); if(live)c.State.Status="running";
    bad(c); assert.throws(()=>verify(c,image,live),/^Error: Fixture rejected: [a-z]+$/);
  }
});
