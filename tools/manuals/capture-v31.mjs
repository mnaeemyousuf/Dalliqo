// Capture steps for the operating modules (version 3.1, manuals Rev. G) and the Control Center.
// Imported by capture.mjs; uses the same helpers it passes in.
import { go, settle, signIn } from './lib.mjs';

export function makeV31({ PRESET, step, shot, closeOverlays }) {
  async function v31(page, role) {
    const P = new Set(PRESET[role]);
    const can = (...p) => p.every((x) => P.has(x));
    await step(role, 'g-tasks', async () => {
      await go(page, '/tasks');
      const everyone = page.getByRole('tab', { name: /Everyone/ });
      if (await everyone.count()) {
        await everyone.first().click();
        await settle(page, 700);
      }
      await shot(page, role, 'g-tasks');
    });
    await step(role, 'g-approvals', async () => {
      await go(page, '/approvals');
      await shot(page, role, 'g-approvals');
    });
    await step(role, 'g-approval-request', async () => {
      await go(page, '/approvals');
      await page.getByRole('button', { name: /Request approval/ }).first().click();
      await settle(page, 600);
      await shot(page, role, 'g-approval-request');
      await closeOverlays(page);
    });
    if (can('construction:read')) {
      await step(role, 'g-construction', async () => {
        await go(page, '/construction');
        await shot(page, role, 'g-construction', { fullPage: true });
      });
    }
    if (can('portfolio:read')) {
      await step(role, 'g-portfolio', async () => {
        await go(page, '/portfolio');
        await shot(page, role, 'g-portfolio');
      });
    }
    if (can('association:read')) {
      await step(role, 'g-association', async () => {
        await go(page, '/association');
        await shot(page, role, 'g-association');
      });
    }
    if (role === 'owner') {
      for (const [id, tabName, text] of [['g-workflow', 'workflow', null], ['g-branding', 'branding', null], ['g-webhooks', 'security', 'Webhooks']]) {
        await step(role, id, async () => {
          await go(page, `/settings?tab=${tabName}`);
          if (text) await page.getByText(text, { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
          if (text) await page.mouse.wheel(0, -80);
          await settle(page, 600);
          await shot(page, role, id);
        });
      }
      await step(role, 'g-roles', async () => {
        await go(page, '/users');
        await page.getByText('Roles', { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
        await page.mouse.wheel(0, -80);
        await settle(page, 600);
        await shot(page, role, 'g-roles');
      });
    }
  }

  /** Control Center, signed in as the demo's Stateown staff account. */
  async function controlCenter(browser) {
    const role = 'platform';
    console.log('\nplatform (platform@demo.recrm.test)');
    const { context, page } = await signIn(browser, 'platform@demo.recrm.test');
    for (const [id, tabName] of [['cc-overview', 'overview'], ['cc-tenants', 'tenants'], ['cc-plans', 'plans'], ['cc-flags', 'flags'], ['cc-announcements', 'announcements'], ['cc-settings', 'settings'], ['cc-staff', 'staff'], ['cc-audit', 'audit']]) {
      await step(role, id, async () => {
        await go(page, `/platform?tab=${tabName}`);
        await shot(page, role, id);
      });
    }
    await step(role, 'cc-tenant', async () => {
      await go(page, '/platform?tab=tenants');
      await page.locator('main tbody tr').first().click();
      await page.waitForURL((u) => u.pathname.startsWith('/platform/tenants/'), { timeout: 10_000 });
      await settle(page, 800);
      await shot(page, role, 'cc-tenant');
    });
    await context.close();
  }

  return { v31, controlCenter };
}
