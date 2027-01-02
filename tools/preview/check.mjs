// Smoke-tests a built release preview: signs in as every persona, opens every sidebar screen and
// the first record on each list, plus the public pages and the marketplace, and reports screens
// that show an error or no data.   WEB_URL=http://localhost:4400 node tools/preview/check.mjs
import { readFileSync } from 'node:fs';
import { launch } from '../manuals/lib.mjs';

const BASE = (process.env.WEB_URL ?? 'http://localhost:4400').replace(/\/$/, '');
const links = JSON.parse(readFileSync(new URL('../../web/src/preview/fixtures/links.json', import.meta.url), 'utf8'));
const PERSONAS = ['owner', 'family', 'manager', 'agent', 'accounts', 'viewer', 'platform'];
const BAD = /Something went wrong|Not part of this preview|[Cc]ouldn.t load|Request failed|Arrives in release/;
const problems = [];
let visited = 0;

async function check(page, label) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(500);
  visited++;
  const text = await page.locator('body').innerText().catch(() => '');
  const m = text.match(BAD);
  if (m) problems.push(`${label}: "${m[0]}"`);
  if (text.trim().length < 80) problems.push(`${label}: almost empty page`);
}

const browser = await launch();
for (const persona of PERSONAS) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/login`);
  await page.getByRole('button', { name: new RegExp(`${persona}@demo.stateown.com`) }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  await page.locator('aside nav a[href="/clients"], aside nav a[href="/platform"]').first().waitFor({ timeout: 15000 });
  const hrefs = [...new Set(await page.locator('aside a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href'))))];
  for (const h of [...hrefs, '/settings', '/notifications']) {
    if (h === '/assistant') continue;
    await page.goto(`${BASE}${h}`);
    await check(page, `${persona} ${h}`);
    // First record on list screens.
    const rec = page.locator(`main a[href^="${h}/"]`).first();
    if (h !== '/' && (await rec.count())) {
      const href = await rec.getAttribute('href');
      await page.goto(`${BASE}${href}`);
      await check(page, `${persona} ${href}`);
    }
  }
  if (errors.length) problems.push(`${persona}: page errors ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  console.log(`${persona}: ${hrefs.length} screens`);
  await ctx.close();
}

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const pub = [`/w/${links.site}`, `/w/${links.site}/projects/${links.projects[0]}`, `/portal/${links.clientPortal}`, `/portal/${links.ownerPortal}`, `/partner/${links.partnerPortal}`, '/portal/any-other-code',
  '/explore', '/explore/search?purpose=SALE', '/explore/search?purpose=RENT&city=Lahore', '/explore/projects', '/explore/agencies', '/explore/dealers', '/explore/signin',
  '/explore?site=yousuf-estate-demo', '/explore/search?purpose=SALE', '/explore/projects', '/explore/about', '/explore/team', '/explore/contact',
  '/explore?site=emaar-heights-builders', '/explore/projects', '/explore/about', '/explore/team', '/explore/contact', '/explore?site='];
for (const p of pub) {
  await page.goto(`${BASE}${p}`);
  await check(page, p);
}
for (const sel of ['main a[href^="/w/"][href*="/p/"]', 'a[href^="/explore/property/"]', 'a[href^="/explore/projects/"]', 'a[href^="/explore/agencies/"]']) {
  const from = sel.includes('/w/') ? `/w/${links.site}` : sel.includes('agencies') ? '/explore/agencies' : sel.includes('projects') ? '/explore/projects' : '/explore';
  await page.goto(`${BASE}${from}`);
  await page.waitForLoadState('networkidle');
  const a = page.locator(sel).first();
  if (!(await a.count())) { problems.push(`${from}: no link ${sel}`); continue; }
  const href = await a.getAttribute('href');
  await page.goto(`${BASE}${href}`);
  await check(page, href);
}
await browser.close();
console.log(`\n${visited} screens checked, ${problems.length} problems`);
for (const p of problems) console.log(' -', p);
