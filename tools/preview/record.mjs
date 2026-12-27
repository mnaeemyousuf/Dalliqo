// Records the API responses the Release-1 preview screens need, from the local demo server
// (seeded sample data), into web/src/preview/fixtures.json. Usage:
//   WEB_URL=http://localhost:4301 node tools/preview/record.mjs
import { writeFileSync } from 'node:fs';
import { launch, signIn, go, settle } from '../manuals/lib.mjs';

const OUT = new URL('../../web/src/preview/fixtures.json', import.meta.url);
const ROUTES = ['/', '/my-day', '/clients', '/properties', '/projects', '/deals', '/followups', '/notifications'];
const DETAILS = { clients: '/clients/', properties: '/properties/', projects: '/projects/', deals: '/deals/' };
const MAX_DETAILS = 12;

const fixtures = {};
const keyOf = (u) => {
  const url = new URL(u);
  const path = url.pathname.replace(/^\/api/, '');
  const qs = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
  return qs ? `${path}?${qs}` : path;
};

const browser = await launch();
const { page } = await signIn(browser, 'owner@demo.recrm.test');
page.on('response', async (res) => {
  const url = res.url();
  if (!url.includes('/api/') || res.request().method() !== 'GET' || !res.ok()) return;
  if (!(res.headers()['content-type'] ?? '').includes('json')) return;
  try {
    fixtures[`GET ${keyOf(url)}`] = await res.json();
  } catch { /* body gone (navigation) */ }
});
// The sign-in response itself: replayed for any e-mail/password in the preview.
const login = await page.evaluate(async () => {
  const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@demo.recrm.test', password: 'Demo1234!', deviceName: 'Web browser' }) });
  return r.json();
});
const token = login.data.accessToken;
delete login.data.accessToken;
fixtures['POST /auth/login'] = login;

for (const r of ROUTES) {
  await go(page, r);
  // My Day opens on the team's day, so the preview is never empty.
  if (r === '/my-day' || r === '/followups') {
    await page.getByText('Everyone', { exact: true }).first().click().catch(() => undefined);
    await settle(page, 600);
  }
  if (r === '/followups') {
    for (const tab of ['Upcoming', 'Overdue', 'Done', 'Today']) {
      await page.getByText(tab, { exact: true }).first().click().catch(() => undefined);
      await settle(page, 500);
    }
  }
}
for (const [list, prefix] of Object.entries(DETAILS)) {
  const listKey = Object.keys(fixtures).find((k) => k.startsWith(`GET /${list}?`) || k === `GET /${list}`);
  const items = listKey ? fixtures[listKey].data : [];
  for (const it of (Array.isArray(items) ? items : []).slice(0, MAX_DETAILS)) {
    const id = it.id ?? it._id;
    if (!id) continue;
    await go(page, `${prefix}${id}`);
    // Open every tab on the detail page so its data is recorded too.
    const tabs = page.getByRole('tab');
    for (let i = 0; i < (await tabs.count()); i++) {
      await tabs.nth(i).click().catch(() => undefined);
      await settle(page, 300);
    }
  }
}
await settle(page, 800);
if (fixtures['GET /my-day?scope=all']) fixtures['GET /my-day?scope=mine'] = fixtures['GET /my-day?scope=all'];
// "Assigned to me" lists show the team's records, so the preview is not empty for the demo owner.
const me = login.data.user.id ?? login.data.user._id;
const BASE = (process.env.WEB_URL ?? 'http://localhost:5173').replace(/\/$/, '');
for (const k of Object.keys(fixtures)) {
  if (!k.includes(`assignedTo=${me}`)) continue;
  const team = k.slice(4).replace(new RegExp(`assignedTo=${me}&?`), '').replace(/[?&]$/, '');
  const r = await fetch(`${BASE}/api${team}`, { headers: { authorization: `Bearer ${token}` } });
  if (r.ok) fixtures[k] = await r.json();
}
for (const k of Object.keys(fixtures)) if (!k.startsWith('GET /') && !k.startsWith('POST /')) delete fixtures[k];
for (const k of Object.keys(fixtures)) if (k.includes('/maps/')) delete fixtures[k];
fixtures.__recordedAt = new Date().toISOString();
writeFileSync(OUT, JSON.stringify(fixtures));
console.log(`recorded ${Object.keys(fixtures).length - 1} responses`);
await browser.close();
