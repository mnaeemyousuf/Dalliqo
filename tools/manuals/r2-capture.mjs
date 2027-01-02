// Release 2 manuals, step 1: signs in to a built release preview as every persona, opens every
// screen of its menu (plus a few record pages, dialogs and the public pages) and saves a
// screenshot and what the screen offers that role (title, subtitle, tabs, buttons).
//
//   node tools/manuals/r2-capture.mjs            (preview served at http://localhost:4400)
//   → docs/user-manuals/release-2/shots/*.jpg + capture.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '../../docs/user-manuals/release-2');
const SHOTS = join(OUT, 'shots');
mkdirSync(SHOTS, { recursive: true });
const BASE = (process.env.WEB_URL ?? 'http://localhost:4400').replace(/\/$/, '');
const links = JSON.parse(readFileSync(join(here, '../../web/src/preview/fixtures/links.json'), 'utf8'));
const PERSONAS = ['owner', 'family', 'manager', 'agent', 'accounts', 'viewer', 'platform'];
const only = process.argv.slice(2);
const SKIP = new Set(['/assistant']);
/** List screens whose first record also gets a page in the manual. */
const DETAIL = ['/clients', '/properties', '/deals', '/projects', '/leases'];
/** Extra views reached by a click: [path, button or tab text, key]. */
const EXTRA = {
  owner: [['/network', 'Allocate units', 'network-allocate'], ['/network', 'Add agent', 'network-add'], ['/network', 'Requests from agents', 'network-requests'], ['/sales-desk', null, null]],
  agent: [['/my-builders', 'Ask to sell', 'mybuilders-find']],
  platform: [['/platform/sites', 'Configure', 'sites-configure']],
};

const capture = existsJson(join(OUT, 'capture.json')) ?? {};
function existsJson(p) { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } }
const slug = (p) => (p === '/' ? 'dashboard' : p.replace(/^\//, '').replace(/[/?=&]+/g, '-'));

async function describe(page) {
  return page.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    const txt = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const h1 = main.querySelector('h1');
    let subtitle = '';
    if (h1) { const p = h1.parentElement?.querySelector('p:not(:first-child)') ?? h1.nextElementSibling; subtitle = p && p.tagName === 'P' ? txt(p) : ''; }
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const buttons = [...main.querySelectorAll('button, a.btn-primary, a.btn-secondary, a.btn-accent')].filter(vis).map(txt).filter((t) => t && t.length < 40 && !/^\d+$/.test(t));
    const tabs = [...main.querySelectorAll('[role="tab"]')].filter(vis).map(txt).filter(Boolean);
    return { title: txt(h1), subtitle, buttons: [...new Set(buttons)].slice(0, 14), tabs: [...new Set(tabs)] };
  });
}

async function shot(page, key, fullPage = false) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(900);
  const file = `${key}.jpg`;
  await page.screenshot({ path: join(SHOTS, file), type: 'jpeg', quality: 72, fullPage, clip: fullPage ? undefined : undefined });
  return file;
}

const browser = await launch();
for (const persona of PERSONAS.filter((p) => !only.length || only.includes(p))) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { try { localStorage.setItem('recrm.theme', 'light'); } catch { /* */ } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await shot(page, `${persona}--login`);
  await page.getByRole('button', { name: new RegExp(`${persona}@demo.stateown.com`) }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  await page.locator('aside nav a').first().waitFor({ timeout: 15000 });
  const menu = await page.locator('aside nav a[href^="/"]').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), (a.textContent ?? '').replace(/R\d$/, '').trim()]));
  const screens = {};
  for (const [path, label] of [...menu, ['/notifications', 'Notifications'], ['/settings', 'Settings']]) {
    if (SKIP.has(path) || screens[path]) continue;
    await page.goto(`${BASE}${path}`);
    const key = `${persona}--${slug(path)}`;
    const file = await shot(page, key);
    screens[path] = { label, shot: file, ...(await describe(page)) };
    if (DETAIL.includes(path)) {
      const rec = page.locator(`main a[href^="${path}/"]`).first();
      if (await rec.count()) {
        const href = await rec.getAttribute('href');
        await page.goto(`${BASE}${href}`);
        screens[`${path}/:id`] = { label: `${label} — record page`, shot: await shot(page, `${key}-record`), ...(await describe(page)) };
      }
    }
  }
  for (const [path, click, key] of EXTRA[persona] ?? []) {
    if (!click) continue;
    await page.goto(`${BASE}${path}`);
    await page.waitForTimeout(700);
    const target = page.getByRole('button', { name: click }).or(page.getByRole('tab', { name: click })).first();
    if (!(await target.count())) { console.log(`  ${persona}: no "${click}" on ${path}`); continue; }
    await target.click();
    screens[`#${key}`] = { label: click, shot: await shot(page, `${persona}--${key}`), title: click, subtitle: '', buttons: [], tabs: [] };
  }
  // The side menu itself, for the "getting around" chapter.
  await page.goto(`${BASE}/`);
  await page.waitForTimeout(600);
  await page.locator('aside').first().screenshot({ path: join(SHOTS, `${persona}--menu.jpg`), type: 'jpeg', quality: 75 }).catch(() => {});
  capture[persona] = { menu, screens };
  writeFileSync(join(OUT, 'capture.json'), JSON.stringify(capture, null, 1));
  console.log(`${persona}: ${Object.keys(screens).length} screens`);
  await ctx.close();
}

// Public pages (buyers, partners, property owners, website visitors) and the phone-size marketplace.
if (!only.length || only.includes('public')) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('recrm.theme', 'light'); } catch { /* */ } });
  const page = await ctx.newPage();
  const pub = {
    'explore': '/explore', 'explore-search': '/explore/search?purpose=SALE', 'explore-rent': '/explore/search?purpose=RENT&city=Lahore', 'explore-projects': '/explore/projects',
    'explore-agencies': '/explore/agencies', 'explore-dealers': '/explore/dealers', 'explore-signin': '/explore/signin',
    'site-agency': '/explore?site=yousuf-estate-demo', 'site-about': '/explore/about?site=yousuf-estate-demo', 'site-team': '/explore/team?site=yousuf-estate-demo', 'site-contact': '/explore/contact?site=yousuf-estate-demo',
    'site-builder': '/explore?site=emaar-heights-builders', 'site-builder-about': '/explore/about?site=emaar-heights-builders', 'agency-project': `/w/${links.site}/projects/${links.projects[0]}`,
    'client-portal': `/portal/${links.clientPortal}`, 'owner-portal': `/portal/${links.ownerPortal}`, 'partner-portal': `/partner/${links.partnerPortal}`,
  };
  const screens = {};
  for (const [key, path] of Object.entries(pub)) {
    await page.goto(`${BASE}${path}`);
    screens[key] = { path, shot: await shot(page, `public--${key}`), ...(await describe(page)) };
  }
  await page.goto(`${BASE}/explore?site=`);
  await page.evaluate(() => sessionStorage.removeItem('stateown.site.active'));
  for (const [key, sel] of [['explore-property', 'a[href^="/explore/property/"]'], ['explore-project', 'a[href^="/explore/projects/"]'], ['explore-agency', 'a[href^="/explore/agencies/"]']]) {
    await page.goto(`${BASE}/explore`);
    await page.waitForTimeout(800);
    const a = page.locator(sel).first();
    if (!(await a.count())) continue;
    const href = await a.getAttribute('href');
    await page.goto(`${BASE}${href}`);
    screens[key] = { path: href, shot: await shot(page, `public--${key}`), ...(await describe(page)) };
  }
  await ctx.close();
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pp = await phone.newPage();
  await pp.goto(`${BASE}/explore`);
  screens['explore-phone'] = { path: '/explore', shot: await shot(pp, 'public--explore-phone'), title: 'Explore on a phone', subtitle: '', buttons: [], tabs: [] };
  await phone.close();
  capture.public = { screens };
  console.log(`public: ${Object.keys(screens).length} screens`);
}
await browser.close();
writeFileSync(join(OUT, 'capture.json'), JSON.stringify(capture, null, 1));
