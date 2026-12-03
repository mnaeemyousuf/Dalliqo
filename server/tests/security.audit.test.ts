/**
 * Adversarial checks added by the December 2026 audit: cross-tenant access to the v3.1 modules,
 * NoSQL operator injection, token tampering, privilege escalation, mass assignment, upload spoofing,
 * prototype pollution and hostile query strings. Every case must be refused without a 5xx.
 */
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { Client } from '../src/models/Client';
import { addActiveMember, bearer, login, registerOwner, type Session } from './support/helpers';
import { createClient } from './support/crm';

const app = createApp();
const auth = (s: Session) => bearer(s.accessToken);
const DAY = 86_400_000;

async function project(owner: Session, name = 'Audit Towers') {
  const r = await request(app).post('/api/projects').set(auth(owner)).send({ name, type: 'APARTMENTS' });
  if (r.status !== 201) throw new Error(`project: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.data._id as string;
}

describe('cross-tenant isolation of the v3.1 modules', () => {
  it('business B can neither read nor change any record of business A', async () => {
    const a = await registerOwner(app, { businessName: 'Tenant A' });
    const b = await registerOwner(app, { businessName: 'Tenant B' });
    const pid = await project(a);
    const task = (await request(app).post('/api/tasks').set(auth(a)).send({ title: 'A secret task' }).expect(201)).body.data;
    const appr = (await request(app).post('/api/approvals').set(auth(a)).send({ kind: 'DISCOUNT', title: 'A discount', amount: 50_000 }).expect(201)).body.data;
    const con = (await request(app).post('/api/contractors').set(auth(a)).send({ name: 'A Builders', trades: ['CIVIL'] }).expect(201)).body.data;
    const rep = (await request(app).post('/api/site-reports').set(auth(a)).send({ projectId: pid, date: new Date().toISOString().slice(0, 10), workDone: 'A work' }).expect(201)).body.data;
    const co = (await request(app).post('/api/change-orders').set(auth(a)).send({ projectId: pid, title: 'A change', costImpact: 1000, timeImpactDays: 0 }).expect(201)).body.data;
    const hold = (await request(app).post('/api/portfolio').set(auth(a)).send({ name: 'A shop', acquisitionDate: new Date(Date.now() - 100 * DAY).toISOString(), acquisitionCost: 1_000_000 }).expect(201)).body.data;
    const mem = (await request(app).post('/api/association/members').set(auth(a)).send({ name: 'A member', category: 'DEALER', mobileNumber: '03001112299' }).expect(201)).body.data;
    const hook = (await request(app).post('/api/webhooks').set(auth(a)).send({ url: 'https://93.184.215.14/a', events: ['task.completed'] }).expect(201)).body.data;
    const role = (await request(app).post('/api/role-templates').set(auth(a)).send({ name: 'A role', permissions: ['clients:read'] }).expect(201)).body.data;
    const client = await createClient(app, a);

    const reads = [`/api/tasks/${task._id}`, `/api/approvals/${appr._id}`, `/api/portfolio/${hold._id}`, `/api/association/members/${mem._id}`, `/api/webhooks/${hook._id}/deliveries`, `/api/construction/${pid}/summary`, `/api/clients/${client._id}`, `/api/projects/${pid}`];
    for (const url of reads) {
      const r = await request(app).get(url).set(auth(b));
      expect({ url, blocked: [403, 404].includes(r.status), body: [403, 404].includes(r.status) ? '' : JSON.stringify(r.body).slice(0, 300) }).toEqual({ url, blocked: true, body: '' });
    }
    const writes: [string, string, object][] = [
      ['patch', `/api/tasks/${task._id}`, { title: 'pwned' }],
      ['post', `/api/tasks/${task._id}/complete`, {}],
      ['delete', `/api/tasks/${task._id}`, {}],
      ['post', `/api/approvals/${appr._id}/decide`, { decision: 'APPROVED' }],
      ['post', `/api/approvals/${appr._id}/cancel`, {}],
      ['patch', `/api/contractors/${con._id}`, { name: 'pwned' }],
      ['patch', `/api/site-reports/${rep._id}`, { workDone: 'pwned' }],
      ['post', `/api/change-orders/${co._id}/submit`, {}],
      ['patch', `/api/portfolio/${hold._id}`, { name: 'pwned' }],
      ['post', `/api/portfolio/${hold._id}/entries`, { type: 'INCOME', category: 'Rent', amount: 1, date: new Date().toISOString() }],
      ['delete', `/api/portfolio/${hold._id}`, {}],
      ['patch', `/api/association/members/${mem._id}`, { name: 'pwned' }],
      ['post', `/api/association/members/${mem._id}/activate`, {}],
      ['patch', `/api/webhooks/${hook._id}`, { active: false }],
      ['delete', `/api/webhooks/${hook._id}`, {}],
      ['put', `/api/role-templates/${role._id}`, { name: 'pwned', permissions: [] }],
      ['delete', `/api/role-templates/${role._id}`, {}],
      ['patch', `/api/clients/${client._id}`, { fullName: 'pwned' }],
      ['post', '/api/site-reports', { projectId: pid, date: new Date().toISOString().slice(0, 10), workDone: 'into A' }],
      ['post', '/api/change-orders', { projectId: pid, title: 'into A', costImpact: 1, timeImpactDays: 0 }],
    ];
    for (const [m, url, body] of writes) {
      const r = await (request(app) as unknown as Record<string, (u: string) => request.Test>)[m](url).set(auth(b)).send(body);
      expect({ url, m, refused: r.status >= 400 && r.status < 500 }).toEqual({ url, m, refused: true });
    }
    // Nothing of A changed.
    expect((await request(app).get(`/api/tasks/${task._id}`).set(auth(a)).expect(200)).body.data.title).toBe('A secret task');
    expect((await request(app).get(`/api/portfolio/${hold._id}`).set(auth(a)).expect(200)).body.data.name).toBe('A shop');
    expect((await request(app).get(`/api/clients/${client._id}`).set(auth(a)).expect(200)).body.data.fullName).not.toBe('pwned');
    // B's lists never show A's records.
    for (const url of ['/api/tasks', '/api/approvals', '/api/portfolio', '/api/association/members', '/api/webhooks', '/api/contractors', '/api/clients']) {
      const body = JSON.stringify((await request(app).get(url).set(auth(b))).body);
      expect(body).not.toContain(String(task._id));
      expect(body).not.toMatch(/A secret task|A shop|A member|A Builders|93\.184\.215\.14\/a/);
    }
  });
});

describe('injection and hostile input', () => {
  it('refuses NoSQL operators in credentials and filters', async () => {
    const owner = await registerOwner(app);
    for (const body of [{ email: { $ne: null }, password: { $ne: null } }, { email: owner.email, password: { $gt: '' } }, { email: { $regex: '.*' }, password: 'x' }]) {
      const r = await request(app).post('/api/auth/login').send(body);
      expect([400, 401]).toContain(r.status);
      expect(r.body.data?.accessToken).toBeUndefined();
    }
    await createClient(app, owner);
    for (const qs of ['categoryId[$ne]=x', 'status[$gt]=', 'q[$where]=1', 'assignedTo[$exists]=true', 'sort=__proto__', 'page=-1', 'limit=100000', 'q=(a%2B)%2B%24', 'q=' + 'a'.repeat(5000)]) {
      const r = await request(app).get(`/api/clients?${qs}`).set(auth(owner));
      expect(r.status).toBeLessThan(500);
      if (r.status === 200) expect(Array.isArray(r.body.data)).toBe(true);
    }
    for (const qs of ['assigneeId[$ne]=x', 'status[$in][]=OPEN', 'limit=99999']) {
      expect((await request(app).get(`/api/tasks?${qs}`).set(auth(owner))).status).toBeLessThan(500);
    }
  });

  it('ignores prototype pollution and mass-assigned tenant or ownership fields', async () => {
    const a = await registerOwner(app);
    const b = await registerOwner(app);
    const res = await request(app)
      .post('/api/clients')
      .set(auth(a))
      .set('Content-Type', 'application/json')
      .send('{"fullName":"Mass Assign","mobileNumber":"03004445566","purchaseOrRental":"PURCHASE","__proto__":{"isAdmin":true},"constructor":{"prototype":{"polluted":true}},"businessId":"' + b.businessId + '","createdBy":"' + b.userId + '","deletedAt":null}');
    expect(res.status).toBeLessThan(500);
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    if (res.status === 201) {
      const saved = await Client.findById(res.body.data._id).setOptions({ skipTenantGuard: true } as never).lean();
      expect(String(saved!.businessId)).toBe(a.businessId);
    }
  });

  it('returns clean 4xx for malformed bodies, ids and oversized payloads', async () => {
    const owner = await registerOwner(app);
    expect((await request(app).post('/api/clients').set(auth(owner)).set('Content-Type', 'application/json').send('{"fullName":')).status).toBe(400);
    expect((await request(app).get('/api/clients/not-an-id').set(auth(owner))).status).toBe(400);
    expect((await request(app).get('/api/tasks/../../etc/passwd').set(auth(owner))).status).toBeLessThan(500);
    const big = { fullName: 'x', notes: 'y'.repeat(1_100_000) };
    expect((await request(app).post('/api/clients').set(auth(owner)).send(big)).status).toBe(413);
  });

  it('stores script-looking text as plain data and never reflects it as HTML', async () => {
    const owner = await registerOwner(app);
    const xss = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    const t = await request(app).post('/api/tasks').set(auth(owner)).send({ title: xss });
    expect(t.status).toBeLessThan(500);
    const r = await request(app).get('/api/tasks').set(auth(owner));
    expect(r.headers['content-type']).toMatch(/application\/json/);
    const nf = await request(app).get(`/api/${encodeURIComponent('<script>alert(1)</script>')}`);
    expect(nf.headers['content-type']).toMatch(/application\/json/);
  });
});

describe('tokens and sessions', () => {
  it('rejects forged, unsigned, expired and wrong-type tokens', async () => {
    const owner = await registerOwner(app);
    const decoded = jwt.decode(owner.accessToken) as Record<string, unknown>;
    const { iat: _i, exp: _e, ...claims } = decoded;
    const forged = jwt.sign(claims, 'not-the-real-secret-0123456789abcdefghij', { expiresIn: 600 });
    const none = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.`;
    const expired = jwt.sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 60 }, env.JWT_SECRET);
    const refreshSigned = jwt.sign(claims, env.JWT_REFRESH_SECRET, { expiresIn: 600 });
    for (const t of [forged, none, expired, refreshSigned, owner.refreshToken, 'garbage', `${owner.accessToken}x`]) {
      const r = await request(app).get('/api/clients').set(bearer(t));
      expect(r.status).toBe(401);
    }
  });

  it('signs a removed member out at once and keeps refresh tokens single-use', async () => {
    const owner = await registerOwner(app);
    const member = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    await request(app).get('/api/clients').set(auth(member)).expect(200);
    const del = await request(app).delete(`/api/members/${member.memberId}`).set(auth(owner));
    if (del.status === 404 || del.status === 405) await request(app).patch(`/api/members/${member.memberId}`).set(auth(owner)).send({ status: 'DISABLED' });
    expect([401, 403]).toContain((await request(app).get('/api/clients').set(auth(member))).status);

    const s = await login(app, owner.email, owner.password);
    const first = await request(app).post('/api/auth/refresh').set('X-Client-Type', 'mobile').send({ refreshToken: s.refreshToken });
    expect(first.status).toBe(200);
    const reuse = await request(app).post('/api/auth/refresh').set('X-Client-Type', 'mobile').send({ refreshToken: s.refreshToken });
    expect(reuse.status).toBe(401);
  });
});

describe('privilege escalation', () => {
  it('a limited member cannot grant themselves permissions, read finance or reach the Control Center', async () => {
    const owner = await registerOwner(app);
    const agent = await addActiveMember(app, owner, { permissions: ['clients:read', 'clients:create'] });
    for (const [m, url, body] of [
      ['patch', `/api/members/${agent.memberId}`, { permissions: ['*', 'finance:read', 'users:manage'] }],
      ['patch', `/api/members/${agent.memberId}/permissions`, { permissions: ['finance:read'] }],
      ['post', '/api/members', { fullName: 'Shadow', email: 'shadow@example.com', temporaryPassword: 'TempPass1' }],
      ['post', '/api/role-templates', { name: 'Mine', permissions: ['finance:read'] }],
      ['put', '/api/approvals/policies', { policies: [] }],
      ['post', '/api/webhooks', { url: 'https://93.184.215.14/x', events: ['task.completed'] }],
    ] as [string, string, object][]) {
      const r = await (request(app) as unknown as Record<string, (u: string) => request.Test>)[m](url).set(auth(agent)).send(body);
      expect({ url, status: r.status >= 400 && r.status < 500 }).toEqual({ url, status: true });
    }
    for (const url of ['/api/transactions', '/api/finance/summary', '/api/platform/tenants', '/api/platform/settings', '/api/audit-logs', '/api/portfolio']) {
      const r = await request(app).get(url).set(auth(agent));
      expect({ url, ok: [401, 403, 404].includes(r.status) }).toEqual({ url, ok: true });
    }
    const me = (await request(app).get('/api/auth/me').set(auth(agent)).expect(200)).body.data;
    expect(JSON.stringify(me)).not.toContain('finance:read');
  });
});

describe('uploads', () => {
  it('rejects files whose bytes are not the image they claim to be', async () => {
    const owner = await registerOwner(app);
    const pid = await project(owner);
    const rep = (await request(app).post('/api/site-reports').set(auth(owner)).send({ projectId: pid, date: new Date().toISOString().slice(0, 10), workDone: 'xyz' }).expect(201)).body.data;
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(300, 0)]);
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
    for (const [buf, name, type] of [[exe, 'photo.jpg', 'image/jpeg'], [html, 'photo.png', 'image/png'], [svg, 'photo.svg', 'image/svg+xml']] as [Buffer, string, string][]) {
      const r = await request(app).post(`/api/site-reports/${rep._id}/photos`).set(auth(owner)).attach('files', buf, { filename: name, contentType: type });
      expect({ name, status: r.status }).toEqual({ name, status: 400 });
    }
  });
});

describe('response headers', () => {
  it('sends security headers on API responses', async () => {
    const r = await request(app).get('/api/health').expect(200);
    expect(r.headers['permissions-policy']).toContain('payment=()');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
    expect(r.headers['x-powered-by']).toBeUndefined();
  });

  it('never serves source maps of the web app', async () => {
    expect((await request(app).get('/assets/index-abc.js.map')).status).toBe(404);
  });
});
