// Pre-delivery duplicate check. Usage:
//   node check-duplicates.mjs <catalogue.json> <fragment.json> [<fragment.json> ...]
// Files need a `resources` array of { id, url, title }. Exits 1 if two records share an ID or
// a destination. Repeated titles are listed for review only: some are legitimate.
import fs from 'node:fs';

// Same rule as canonicalUrl in src/lib/library/validate.ts. See DUPLICATE-RULE.md.
export function destinationKey(raw) {
  const u = new URL(raw.trim());
  const host = u.hostname.toLowerCase().replace(/^(?:www|beta|m)\./, '');
  let path = u.pathname;
  try { path = decodeURIComponent(path); } catch { /* keep as written */ }
  path = path.replace(/\/+$/, '');
  const article = host === 'chabad.org' ? /\/aid\/(\d+)(?:\/|$)/.exec(path) : null;
  if (article) path = `/aid/${article[1]}`;
  const keep = [...u.searchParams.entries()].filter(([k]) => !/^utm_/i.test(k) && !['fbclid', 'gclid', 'si', 'uo', 'feature'].includes(k.toLowerCase()));
  keep.sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
  return `${host}${path}${keep.length ? '?' + keep.map(([k, v]) => `${k}=${v}`).join('&') : ''}`;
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
