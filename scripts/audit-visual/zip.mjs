// Minimal dependency-free ZIP writer (deflate), so the audit package can be built on any machine.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function walk(dir, base = dir, out = []) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, base, out); else out.push([path.relative(base, p).split(path.sep).join("/"), p]); } return out; }
export function zipDir(dir, outFile, prefix = "") {
  const fd = fs.openSync(outFile, "w"); let pos = 0; const central = [];
  const w = (b) => { fs.writeSync(fd, b); pos += b.length; };
  for (const [name, p] of walk(dir)) {
    const raw = fs.readFileSync(p); const stored = /\.(jpe?g|png|zip)$/i.test(name);
    const data = stored ? raw : zlib.deflateRawSync(raw); const method = stored ? 0 : 8;
    const nm = Buffer.from(prefix + name); const crc = crc32(raw); const off = pos;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(method, 8); h.writeUInt32LE(0x58210000, 10);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26); w(h); w(nm); w(data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(method, 10); c.writeUInt32LE(0x58210000, 12);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42); central.push(Buffer.concat([c, nm]));
  }
  const start = pos; for (const c of central) w(c);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(central.length, 8); e.writeUInt16LE(central.length, 10); e.writeUInt32LE(pos - start, 12); e.writeUInt32LE(start, 16); w(e);
  fs.closeSync(fd);
}
