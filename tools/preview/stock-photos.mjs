// Puts real property photos (free Unsplash licence, web/preview-media/stock/) on the preview:
//  - marketplace listings and projects (web/src/marketplace/data.json) point at /preview-media/stock/…
//  - the recorded CRM photos (web/preview-media/public/**) are overwritten with a stock photo of
//    the same property type, so the fixtures keep their URLs.
// Idempotent: the same input always gives the same photos.   node tools/preview/stock-photos.mjs
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const STOCK = `${ROOT}web/preview-media/stock/`;
const names = readdirSync(STOCK).filter((f) => f.endsWith('.jpg') && !f.endsWith('-thumb.jpg')).map((f) => f.slice(0, -4)).sort();
const pool = (prefix) => names.filter((n) => n.startsWith(`${prefix}-`));
const POOLS = {
  house: pool('house'), flat: pool('flat'), interior: pool('interior'), plot: pool('plot'),
  shop: pool('shop'), office: pool('office'), farm: pool('farm'), build: pool('build'),
};
const KIND = {
  HOUSE: 'house', PORTION: 'house', FARMHOUSE: 'farm', FLAT: 'flat', APARTMENT: 'flat', PENTHOUSE: 'flat',
  RESIDENTIAL_PLOT: 'plot', COMMERCIAL_PLOT: 'plot', AGRICULTURAL_LAND: 'plot', SHOP: 'shop', OFFICE: 'office', WAREHOUSE: 'office', BUILDING: 'office',
};
const INDOOR = new Set(['house', 'flat']);
const counters = {};
const next = (kind) => {
  const list = POOLS[kind] ?? POOLS.house;
  const i = (counters[kind] = (counters[kind] ?? -1) + 1);
  return list[i % list.length];
};
/** Gallery for one property: an exterior first, then interiors for homes. */
const gallery = (type, n) => {
  const kind = KIND[type] ?? 'house';
  return Array.from({ length: n }, (_, i) => (i === 0 || !INDOOR.has(kind) ? next(kind) : next('interior')));
};

// ── Marketplace ──
const mFile = `${ROOT}web/src/marketplace/data.json`;
const m = JSON.parse(readFileSync(mFile, 'utf8'));
for (const l of m.listings) {
  const kind = KIND[l.type] ?? 'house';
  l.images = gallery(l.type, INDOOR.has(kind) ? 4 : 2).map((n) => `/preview-media/stock/${n}.jpg`);
}
const PROJECT_KIND = { APARTMENTS: 'build', COMMERCIAL: 'office', HOUSING_SOCIETY: 'plot', FARMHOUSES: 'farm' };
for (const p of m.projects) p.cover = `/preview-media/stock/${next(PROJECT_KIND[p.type] ?? 'build')}.jpg`;
writeFileSync(mFile, JSON.stringify(m));

// ── Recorded CRM photos ──
const FIX = `${ROOT}web/src/preview/fixtures/`;
const assigned = new Map(); // base url (no -thumb) -> stock name
function collect(o, out) {
  if (Array.isArray(o)) o.forEach((x) => collect(x, out));
  else if (o && typeof o === 'object') Object.values(o).forEach((x) => collect(x, out));
  else if (typeof o === 'string' && o.startsWith('/preview-media/public/') && o.endsWith('.jpg')) out.push(o.replace(/-thumb\.jpg$/, '.jpg'));
}
function walk(o) {
  if (Array.isArray(o)) return o.forEach(walk);
  if (!o || typeof o !== 'object') return;
  if (typeof o.propertyType === 'string') {
    const urls = [];
    collect(o, urls);
    const fresh = [...new Set(urls)].filter((u) => !assigned.has(u));
    gallery(o.propertyType, fresh.length).forEach((n, i) => assigned.set(fresh[i], n));
  }
  Object.values(o).forEach(walk);
}
for (const f of readdirSync(FIX).filter((x) => x.endsWith('.json') && x !== 'links.json')) walk(JSON.parse(readFileSync(FIX + f, 'utf8')));
let copied = 0;
for (const [url, n] of assigned) {
  const dest = `${ROOT}web${url}`;
  if (!existsSync(dest)) continue;
  copyFileSync(`${STOCK}${n}.jpg`, dest);
  const thumb = dest.replace(/\.jpg$/, '-thumb.jpg');
  if (existsSync(thumb)) copyFileSync(`${STOCK}${n}-thumb.jpg`, thumb);
  copied++;
}
console.log(`stock photos: ${names.length} in library, ${m.listings.length} listings, ${m.projects.length} projects, ${copied} recorded photos replaced`);
