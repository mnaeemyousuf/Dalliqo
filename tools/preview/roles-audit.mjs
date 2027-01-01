// Role audit for a built release preview: for every persona, records the menu it gets, checks
// that pages outside its role are refused when opened by URL, and that the read-only persona sees
// no create / edit buttons.   WEB_URL=http://localhost:4400 node tools/preview/roles-audit.mjs
import { writeFileSync } from 'node:fs';
import { launch } from '../manuals/lib.mjs';

const BASE = (process.env.WEB_URL ?? 'http://localhost:4400').replace(/\/$/, '');
/** Pages each persona must NOT be able to open. */
const FORBIDDEN = {
  owner: ['/platform', '/platform/sites'],
  family: ['/platform', '/platform/sites'],
  manager: ['/platform', '/billing'],
  agent: ['/platform', '/finance', '/users', '/network', '/books', '/commissions', '/reports'],
  accounts: ['/platform', '/users', '/network'],
  viewer: ['/platform', '/users', '/network', '/settings/team'],
  platform: [],
};
/** Pages each persona MUST have in its menu. */
const REQUIRED = {
  owner: ['/network', '/clients', '/finance', '/users', '/projects'],
  manager: ['/network', '/projects', '/construction'],
  agent: ['/my-builders', '/clients', '/properties', '/deals'],
  accounts: ['/finance'],
  viewer: ['/clients', '/reports'],
  platform: ['/platform', '/platform/sites'],
};
const REFUSED = /permission|not allowed|don.t have access|no access|Not part of this preview|Page not found|404/i;
const WRITE = /^(\+\s*)?(New|Add|Create|Record|Upload|Import)\b/;

const out = { at: new Date().toISOString(), personas: {}, problems: [] };
const browser = await launch();
for (const persona of Object.keys(FORBIDDEN)) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByRole('button', { name: new RegExp(`${persona}@demo.stateown.com`) }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  await page.locator('aside nav a').first().waitFor({ timeout: 15000 });
  const menu = await page.locator('aside nav a[href^="/"]').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.textContent?.trim()]));
  const hrefs = menu.map(([h]) => h);
  for (const r of REQUIRED[persona] ?? []) if (!hrefs.includes(r)) out.problems.push(`${persona}: menu is missing ${r}`);
  const refused = {};
  for (const f of FORBIDDEN[persona]) {
    if (hrefs.includes(f)) out.problems.push(`${persona}: menu shows forbidden ${f}`);
    await page.goto(`${BASE}${f}`);
    await page.waitForTimeout(700);
    const text = await page.locator('main').innerText().catch(() => '');
    const ok = REFUSED.test(text) || !page.url().includes(f);
    refused[f] = ok ? 'refused' : 'OPEN';
    if (!ok) out.problems.push(`${persona}: ${f} opens by URL`);
  }
  let writeButtons = [];
  if (persona === 'viewer') {
    for (const h of ['/clients', '/properties', '/deals', '/finance', '/projects', '/owners']) {
      await page.goto(`${BASE}${h}`);
      await page.waitForTimeout(700);
      const labels = await page.locator('main button:visible, main a.btn-primary:visible').evaluateAll((bs) => bs.map((b) => b.textContent?.trim() ?? ''));
      const w = labels.filter((l) => /^(\+\s*)?(New|Add|Create|Record|Upload|Import)\b/.test(l));
      if (w.length) { writeButtons.push(`${h}: ${w.join(', ')}`); out.problems.push(`viewer: write buttons on ${h}: ${w.join(', ')}`); }
    }
  }
  out.personas[persona] = { menu: menu.map(([h, t]) => `${t} (${h})`), refused, writeButtons };
  console.log(`${persona}: ${menu.length} menu items, ${Object.values(refused).filter((v) => v === 'OPEN').length} forbidden pages open`);
  await ctx.close();
}
await browser.close();
writeFileSync(new URL('../../docs/qa/release2-roles-audit.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(out.problems.length ? `\nProblems:\n- ${out.problems.join('\n- ')}` : '\nNo role problems found');
void WRITE;
