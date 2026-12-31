// Records the API responses the release previews replay, from the local demo server (seeded
// sample data): one file per sign-in persona plus one for the public pages and portals.
//   WEB_URL=http://localhost:4301 node tools/preview/record.mjs [persona ...]
// Output: web/src/preview/fixtures/<persona>.json, public.json, links.json
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { launch, signIn, go, settle, BASE, PASSWORD } from '../manuals/lib.mjs';

const OUT = new URL('../../web/src/preview/fixtures/', import.meta.url);
mkdirSync(OUT, { recursive: true });

/** Preview persona -> demo account it is recorded from. */
const PERSONAS = {
  owner: 'owner@demo.recrm.test',
  family: 'son@demo.recrm.test',
  manager: 'manager@demo.recrm.test',
  agent: 'agent@demo.recrm.test',
  accounts: 'accounts@demo.recrm.test',
  viewer: 'viewer@demo.recrm.test',
  platform: 'platform@demo.recrm.test',
};
/** Detail route -> list API it takes record ids from. */
const DETAILS = {
  clients: 'clients', properties: 'properties', owners: 'owners', deals: 'deals', agreements: 'agreements',
  projects: 'projects', partners: 'partners', leases: 'leases', installments: 'installments', 'platform/tenants': 'platform/tenants',
};
const MAX_DETAILS = 6;

const keyOf = (u, method = 'GET') => {
  const url = new URL(u);
  const path = url.pathname.replace(/^\/api/, '');
  const qs = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
  return `${method} ${qs ? `${path}?${qs}` : path}`;
};
const load = (f) => (existsSync(new URL(f, OUT)) ? JSON.parse(readFileSync(new URL(f, OUT), 'utf8')) : {});
const publicStore = load('public.json');
const links = load('links.json');

async function api(token, method, path, body) {
  const r = await fetch(`${BASE}/api${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}

/** Clicks every tab on the page (and the tabs those reveal), so their data is recorded. */
async function openTabs(page, depth = 0) {
  const tabs = page.locator('main [role="tab"]');
  const n = Math.min(await tabs.count(), 16);
  for (let i = 0; i < n; i++) {
    await tabs.nth(i).click({ timeout: 3000 }).catch(() => undefined);
    await settle(page, 350);
    if (depth === 0) {
      const inner = await page.locator('main [role="tab"]').count();
      if (inner > n) await openTabs(page, 1);
    }
  }
}

/** Opens the page's create dialogs once (their pickers load lists), then closes them. */
async function openCreate(page) {
  const url = page.url();
  const buttons = page.locator('main button').filter({ hasText: /^\s*(\+\s*)?(Add|New|Create|Record|Register)\b/i });
  const n = Math.min(await buttons.count(), 3);
  for (let i = 0; i < n; i++) {
    await buttons.nth(i).click({ timeout: 3000 }).catch(() => undefined);
    await settle(page, 600);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await settle(page, 200);
    if (page.url() !== url) await go(page, new URL(url).pathname + new URL(url).search);
  }
}

async function record(browser, persona, email) {
  const store = {};
  const { context, page } = await signIn(browser, email);
  page.on('response', async (res) => {
    const url = res.url();
    if (!url.startsWith(BASE) || !url.includes('/api/') || res.request().method() !== 'GET' || !res.ok()) return;
    if (!(res.headers()['content-type'] ?? '').includes('json')) return;
    try {
      const key = keyOf(url);
      (key.startsWith('GET /public/') ? publicStore : store)[key] = await res.json();
    } catch { /* body gone after navigation */ }
  });
  const login = await (await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD, deviceName: 'Web browser' }) })).json();
  const token = login.data.accessToken;
  delete login.data.accessToken;
  store['POST /auth/login'] = login;

  const nav = await page.$$eval('aside nav a[href]', (as) => as.map((a) => a.getAttribute('href')));
  const routes = [...new Set(['/', ...nav, '/notifications', '/settings'])];
  for (const r of routes) {
    await go(page, r);
    await openTabs(page);
    await openCreate(page);
    // My Day and follow-ups open on the team's day, so the preview is never empty.
    if (r === '/my-day') {
      await page.getByText('Everyone', { exact: true }).first().click().catch(() => undefined);
      await settle(page, 500);
    }
  }
  for (const [route, list] of Object.entries(DETAILS)) {
    if (!routes.includes(`/${route.split('/')[0]}`)) continue;
    const listKey = Object.keys(store).find((k) => k.startsWith(`GET /${list}?`) || k === `GET /${list}`);
    const items = listKey ? store[listKey].data : [];
    for (const it of (Array.isArray(items) ? items : []).slice(0, MAX_DETAILS)) {
      const id = it.id ?? it._id;
      if (!id) continue;
      await go(page, `/${route}/${id}`);
      await openTabs(page);
    }
  }

  // "Assigned to me" lists show the team's records for the demo personas.
  const me = login.data.user.id ?? login.data.user._id;
  if (store['GET /my-day?scope=all']) store['GET /my-day?scope=mine'] = store['GET /my-day?scope=all'];
  for (const k of Object.keys(store)) {
    if (!k.includes(`assignedTo=${me}`)) continue;
    const team = k.slice(4).replace(new RegExp(`assignedTo=${me}&?`), '').replace(/[?&]$/, '');
    const body = await api(token, 'GET', team);
    if (body?.success) store[k] = body;
  }

  if (persona === 'owner') await recordPublic(page, token, store);
  store.__recordedAt = new Date().toISOString();
  writeFileSync(new URL(`${persona}.json`, OUT), JSON.stringify(store));
  console.log(`${persona}: ${Object.keys(store).length - 1} responses`);
  await context.close();
}

/** Agency website, listing / agent / project pages and the client, owner and partner portals. */
async function recordPublic(page, token, store) {
  const site = (await api(token, 'GET', '/website')).data;
  const slug = site?.slug ?? site?.settings?.slug ?? 'yousuf-estate-demo';
  const plans = store[Object.keys(store).find((k) => k.startsWith('GET /installments?'))]?.data ?? [];
  const clientId = plans[0]?.clientId?._id ?? plans[0]?.clientId ?? plans[0]?.client?._id;
  const ownerId = store[Object.keys(store).find((k) => k.startsWith('GET /owners?'))]?.data?.[0]?._id;
  const partnerId = store[Object.keys(store).find((k) => k.startsWith('GET /partners?') || k === 'GET /partners')]?.data?.[0]?._id;
  const tokenOf = (x) => x?.token ?? (x?.url ? String(x.url).split('/').pop() : undefined);
  if (clientId) links.clientPortal = tokenOf((await api(token, 'POST', '/portal-links', { kind: 'CLIENT', partyId: String(clientId), days: 365 })).data);
  if (ownerId) links.ownerPortal = tokenOf((await api(token, 'POST', '/portal-links', { kind: 'OWNER', partyId: String(ownerId), days: 365 })).data);
  if (partnerId) links.partnerPortal = tokenOf((await api(token, 'POST', `/partners/${partnerId}/portal`)).data);
  links.site = slug;

  await go(page, `/w/${slug}`);
  const listingIds = await page.$$eval(`a[href^="/w/${slug}/p/"]`, (as) => [...new Set(as.map((a) => a.getAttribute('href')))]);
  for (const href of listingIds.slice(0, 12)) await go(page, href);
  const agentIds = await page.$$eval(`a[href^="/w/${slug}/a/"]`, (as) => [...new Set(as.map((a) => a.getAttribute('href')))]);
  for (const href of agentIds.slice(0, 4)) await go(page, href);
  const projects = (await api(token, 'GET', `/public/sites/${slug}/projects`)).data ?? [];
  for (const p of projects) await go(page, `/w/${slug}/projects/${p.slug}`);
  links.projects = projects.map((p) => p.slug);
  for (const [k, t] of [['clientPortal', '/portal/'], ['ownerPortal', '/portal/'], ['partnerPortal', '/partner/']]) {
    if (!links[k]) continue;
    await go(page, `${t}${links[k]}`);
    await openTabs(page);
  }
  // Raw public data the marketplace is built from.
  publicStore[`GET /public/sites/${slug}/listings?limit=48`] = await api(token, 'GET', `/public/sites/${slug}/listings?limit=48`);
  publicStore[`GET /public/sites/${slug}/members`] = await api(token, 'GET', `/public/sites/${slug}/members`);
}

const only = process.argv.slice(2);
const browser = await launch();
for (const [persona, email] of Object.entries(PERSONAS)) if (!only.length || only.includes(persona)) await record(browser, persona, email);
publicStore.__recordedAt = new Date().toISOString();
writeFileSync(new URL('public.json', OUT), JSON.stringify(publicStore));
writeFileSync(new URL('links.json', OUT), JSON.stringify(links, null, 2));
console.log('public:', Object.keys(publicStore).length - 1, 'links:', links);
await browser.close();
