// Pre-delivery duplicate check. Usage:
//   node check-duplicates.mjs <catalogue.json> <fragment.json> [<fragment.json> ...]
// Files need a `resources` array of { id, url, title }. Exits 1 if two records share an ID or
// a destination. Repeated titles are listed for review only: some are legitimate.
import fs from 'node:fs';

export function destinationKey(raw) {
  const u = new URL(raw);
  const host = u.hostname.toLowerCase().replace(/^(www|beta|m)\./, '');
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|si$|uo$)/.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  let path = u.pathname.replace(/\/+$/, '');
  const aid = /(^|\.)chabad\.org$/.test(host) && path.match(/\/aid\/(\d+)/);
  if (aid) path = '/aid/' + aid[1];
  return host + path + u.search;
}

const files = process.argv.slice(2);
if (files.length < 2) { console.error('Usage: node check-duplicates.mjs <catalogue.json> <fragment.json> [...]'); process.exit(2); }
const all = files.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')).resources.map((r) => ({ ...r, file: f })));
const repeats = (key) => {
  const m = new Map();
  for (const r of all) { const k = key(r); m.set(k, [...(m.get(k) ?? []), r]); }
  return [...m.values()].filter((v) => v.length > 1);
};
let bad = 0;
for (const [name, key, fatal] of [['id', (r) => r.id, true], ['destination', (r) => destinationKey(r.url), true], ['title', (r) => r.title.trim().toLowerCase(), false]]) {
  const found = repeats(key).filter((v) => fatal || v.some((r) => r.file !== files[0]));
  console.log(`${name}: ${found.length} repeated`);
  for (const v of found) console.log('  ' + v.map((r) => `${r.id} ${r.url}`).join('  =  '));
  if (fatal) bad += found.length;
}
console.log(`${all.length} records checked`);
process.exitCode = bad ? 1 : 0;
