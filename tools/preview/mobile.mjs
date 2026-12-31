// Adds what the Android app asks for (offline sync snapshot, permission catalogue, app version)
// to each persona's recorded preview data, then copies the preview data into the app's assets
// for the preview APK. Run after record.mjs, before media.mjs; run again with --copy after media.mjs.
//   WEB_URL=http://localhost:4301 node tools/preview/mobile.mjs [--copy]
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const BASE = (process.env.WEB_URL ?? 'http://localhost:4301').replace(/\/$/, '');
const FIX = new URL('../../web/src/preview/fixtures/', import.meta.url);
const ASSETS = new URL('../../mobile/assets/preview/', import.meta.url);
const PERSONAS = { owner: 'owner', family: 'son', manager: 'manager', agent: 'agent', accounts: 'accounts', viewer: 'viewer', platform: 'platform' };

async function call(token, path, init = {}) {
  const r = await fetch(`${BASE}/api${path}`, { ...init, headers: { 'content-type': 'application/json', 'x-client-type': 'mobile', ...(token && { authorization: `Bearer ${token}` }), ...init.headers } });
  return r.json();
}

if (!process.argv.includes('--copy')) for (const [persona, local] of Object.entries(PERSONAS)) {
  const file = new URL(`${persona}.json`, FIX);
  let store;
  try {
    store = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    console.log(`${persona}: no recording, skipped`);
    continue;
  }
  const login = await call(null, '/auth/login', { method: 'POST', body: JSON.stringify({ email: `${local}@demo.recrm.test`, password: 'Demo1234!' }) });
  const token = login.data.accessToken;
  const boot = await call(token, '/sync/bootstrap');
  store['GET /sync/bootstrap'] = boot;
  store[`GET /sync/pull?cursor=${boot.data.cursor}&limit=500`] = await call(token, `/sync/pull?cursor=${encodeURIComponent(boot.data.cursor)}&limit=500`);
  for (const p of ['/meta/permissions', '/auth/me', '/devices']) store[`GET ${p}`] ??= await call(token, p);
  store['GET /public/app-version'] = await call(null, '/public/app-version');
  writeFileSync(file, JSON.stringify(store));
  console.log(`${persona}: sync snapshot ${JSON.stringify(boot.data).length} bytes`);
}

mkdirSync(ASSETS, { recursive: true });
// Photos are served by the web preview (see media.mjs); the app loads them from there.
const SITE = process.env.PREVIEW_SITE ?? 'https://demo.stateown.com';
for (const f of readdirSync(FIX).filter((x) => x.endsWith('.json'))) writeFileSync(new URL(f, ASSETS), readFileSync(new URL(f, FIX), 'utf8').replaceAll('"/preview-media/', `"${SITE}/preview-media/`));
console.log('copied preview data to mobile/assets/preview');
