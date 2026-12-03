/** Audit (Dec 2026): how many database round trips does one signed-in request cost? */
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app';
import { bearer, registerOwner } from './support/helpers';
import { createClient } from './support/crm';

const app = createApp();

describe('database round trips per request', () => {
  it('keeps the per-request query count small', async () => {
    const owner = await registerOwner(app);
    await createClient(app, owner);
    const counts: Record<string, string[]> = {};
    let current: string[] | null = null;
    mongoose.set('debug', (coll: string, method: string) => { current?.push(`${coll}.${method}`); });
    for (const url of ['/api/auth/me', '/api/clients', '/api/dashboard', '/api/tasks']) {
      await request(app).get(url).set(bearer(owner.accessToken)); // warm caches
      current = [];
      const r = await request(app).get(url).set(bearer(owner.accessToken));
      counts[`${url} (${r.status})`] = current;
      current = null;
    }
    mongoose.set('debug', false);
    // eslint-disable-next-line no-console
    console.log(Object.entries(counts).map(([k, v]) => `${k}: ${v.length} queries\n  ${v.join(', ')}`).join('\n'));
    for (const v of Object.values(counts)) expect(v.length).toBeLessThan(40);
  });
});
