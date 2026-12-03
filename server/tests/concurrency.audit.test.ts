/** Concurrent writes found by the December 2026 audit: every race must end in one consistent state. */
import request from 'supertest';
import { createApp } from '../src/app';
import { addActiveMember, bearer, registerOwner, type Session } from './support/helpers';

const app = createApp();
const auth = (s: Session) => bearer(s.accessToken);

describe('concurrent approvals', () => {
  it('two approvers deciding at the same moment complete a two-step request', async () => {
    const owner = await registerOwner(app);
    const agent = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    const m1 = await addActiveMember(app, owner, { permissions: ['clients:read', 'approvals:decide'] });
    const m2 = await addActiveMember(app, owner, { permissions: ['clients:read', 'approvals:decide'] });
    await request(app).put('/api/approvals/policies').set(auth(owner)).send({ policies: [{ kind: 'DISCOUNT', minAmount: 0, requiredApprovals: 2 }] }).expect(200);
    for (let round = 0; round < 5; round++) {
      const a = (await request(app).post('/api/approvals').set(auth(agent)).send({ kind: 'DISCOUNT', title: `Race ${round}`, amount: 900_000 }).expect(201)).body.data;
      expect(a.requiredApprovals).toBe(2);
      const [r1, r2] = await Promise.all([
        request(app).post(`/api/approvals/${a._id}/decide`).set(auth(m1)).send({ decision: 'APPROVED' }),
        request(app).post(`/api/approvals/${a._id}/decide`).set(auth(m2)).send({ decision: 'APPROVED' }),
      ]);
      expect([r1.status, r2.status]).toEqual([200, 200]);
      const final = (await request(app).get(`/api/approvals/${a._id}`).set(auth(owner)).expect(200)).body.data;
      expect({ round, status: final.status, decisions: final.decisions.length }).toEqual({ round, status: 'APPROVED', decisions: 2 });
    }
  });

  it('a cancel racing a decision leaves exactly one outcome', async () => {
    const owner = await registerOwner(app);
    const agent = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    const a = (await request(app).post('/api/approvals').set(auth(agent)).send({ kind: 'DISCOUNT', title: 'Cancel race', amount: 10_000 }).expect(201)).body.data;
    const [d, c] = await Promise.all([
      request(app).post(`/api/approvals/${a._id}/decide`).set(auth(owner)).send({ decision: 'APPROVED' }),
      request(app).post(`/api/approvals/${a._id}/cancel`).set(auth(agent)),
    ]);
    const final = (await request(app).get(`/api/approvals/${a._id}`).set(auth(owner)).expect(200)).body.data;
    expect(['APPROVED', 'CANCELLED']).toContain(final.status);
    expect([d.status, c.status].filter((s) => s === 200)).toHaveLength(1);
    expect([d.status, c.status].every((s) => s < 500)).toBe(true);
  });
});

describe('duplicate submissions', () => {
  it('a double-clicked approval request with the same key creates one record', async () => {
    const owner = await registerOwner(app);
    const agent = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    const send = () => request(app).post('/api/approvals').set(auth(agent)).send({ kind: 'REFUND', title: 'Double click', amount: 5_000, requestKey: 'dbl-1' });
    const rs = await Promise.all([send(), send(), send()]);
    expect(rs.every((r) => r.status < 500)).toBe(true);
    const ids = new Set(rs.filter((r) => r.status === 201).map((r) => r.body.data._id));
    expect(ids.size).toBe(1);
    const list = (await request(app).get('/api/approvals?scope=mine').set(auth(agent)).expect(200)).body.data as { title: string }[];
    expect(list.filter((x) => x.title === 'Double click')).toHaveLength(1);
  });

  it('two site reports for the same project and day: one wins, the other gets 409', async () => {
    const owner = await registerOwner(app);
    const pid = (await request(app).post('/api/projects').set(auth(owner)).send({ name: 'Race Towers', type: 'APARTMENTS' }).expect(201)).body.data._id;
    const day = new Date().toISOString().slice(0, 10);
    const rs = await Promise.all([1, 2, 3].map((i) => request(app).post('/api/site-reports').set(auth(owner)).send({ projectId: pid, date: day, workDone: `Report ${i}` })));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });
});
