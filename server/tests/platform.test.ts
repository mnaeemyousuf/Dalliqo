import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { Business } from '../src/models/Business';
import { Client } from '../src/models/Client';
import { User } from '../src/models/User';
import { licenseJobs } from '../src/platform/licenseJobs';
import { MongoRateStore } from '../src/platform/mongoRateStore';
import { PlatformAudit, RateBucket } from '../src/platform/models';
import { platformService } from '../src/platform/platformService';
import { tenantService } from '../src/services/tenantService';
import { createClient } from './support/crm';
import { bearer, login, registerOwner, type Session } from './support/helpers';

const app = createApp();
const ROOT_EMAIL = 'root@platform.test'; // PLATFORM_ADMIN_EMAILS in tests/support/env.ts
const auth = (s: Session) => bearer(s.accessToken);
let n = 0;
const phone = () => `0300${String(1_000_000 + ++n).slice(-7)}`;

const root = () => registerOwner(app, { email: ROOT_EMAIL, businessName: 'Platform HQ' });

async function setPlan(admin: Session, businessId: string, plan: string, status = 'ACTIVE') {
  const end = new Date(Date.now() + 30 * 86_400_000).toISOString();
  return request(app).put(`/api/platform/tenants/${businessId}/subscription`).set(auth(admin)).send({ plan, status, cycle: 'MONTHLY', currentPeriodEnd: end }).expect(200);
}

describe('platform access control', () => {
  it('keeps tenants out and lets staff do only what their role allows', async () => {
    const admin = await root();
    const tenant = await registerOwner(app);
    await request(app).get('/api/platform/dashboard').set(auth(tenant)).expect(403);
    await request(app).get('/api/platform/tenants').set(auth(tenant)).expect(403);

    const dash = await request(app).get('/api/platform/dashboard').set(auth(admin)).expect(200);
    expect(dash.body.data.tenants).toBeDefined();
    const me = await request(app).get('/api/auth/me').set(auth(admin)).expect(200);
    expect(me.body.data.platform.role).toBe('SUPER_ADMIN');
    expect((await request(app).get('/api/auth/me').set(auth(tenant)).expect(200)).body.data.platform).toBeNull();

    // A VIEWER reads tenants but cannot change them or see staff.
    const viewer = await registerOwner(app);
    await request(app).put('/api/platform/staff').set(auth(admin)).send({ email: viewer.email, role: 'VIEWER' }).expect(200);
    await request(app).get('/api/platform/tenants').set(auth(viewer)).expect(200);
    await request(app).post(`/api/platform/tenants/${tenant.businessId}/status`).set(auth(viewer)).send({ status: 'SUSPENDED' }).expect(403);
    await request(app).get('/api/platform/staff').set(auth(viewer)).expect(403);
    // An admin cannot lower their own access.
    await request(app).put('/api/platform/staff').set(auth(admin)).send({ email: ROOT_EMAIL, role: 'VIEWER' }).expect(400);

    const log = await PlatformAudit.find({ action: 'staff.saved' }).lean();
    expect(log).toHaveLength(1);
  });
});

describe('tenant provisioning and lifecycle', () => {
  it('provisions a tenant whose owner must set a password, then suspends, reactivates, closes and purges it', async () => {
    const admin = await root();
    const res = await request(app)
      .post('/api/platform/tenants')
      .set(auth(admin))
      .send({ businessName: 'Provisioned Realty', ownerName: 'Ayesha Khan', ownerEmail: 'ayesha@provisioned.test', plan: 'PROFESSIONAL', status: 'TRIAL', trialDays: 21 })
      .expect(201);
    const { businessId, temporaryPassword } = res.body.data;
    expect(temporaryPassword).toMatch(/.{10,}/);
    const b = await Business.findById(businessId).lean();
    expect(b!.subscription!.plan).toBe('PROFESSIONAL');
    expect(b!.subscription!.status).toBe('TRIAL');
    expect(String(b!.provisionedBy)).toBe(admin.userId);

    const owner = await login(app, 'ayesha@provisioned.test', temporaryPassword);
    expect(owner.mustChangePassword).toBe(true);
    await request(app).post('/api/auth/change-password').set(auth(owner)).send({ currentPassword: temporaryPassword, newPassword: 'Ayesha12345' }).expect(200);
    const active = await login(app, 'ayesha@provisioned.test', 'Ayesha12345');
    await createClient(app, active, { mobileNumber: phone() });

    // Suspended: every request, sign-in and refresh is refused; data is kept.
    await request(app).post(`/api/platform/tenants/${businessId}/status`).set(auth(admin)).send({ status: 'SUSPENDED', reason: 'Unpaid invoice' }).expect(200);
    const blocked = await request(app).get('/api/clients').set(auth(active));
    expect(blocked.status).toBe(401); // sessions were revoked
    const relogin = await request(app).post('/api/auth/login').send({ email: 'ayesha@provisioned.test', password: 'Ayesha12345' });
    expect(relogin.status).toBe(403);
    expect(relogin.body.code).toBe('TENANT_SUSPENDED');
    expect(await Client.countDocuments({ businessId }).setOptions({ skipTenantGuard: true } as never)).toBe(1);

    await request(app).post(`/api/platform/tenants/${businessId}/status`).set(auth(admin)).send({ status: 'ACTIVE' }).expect(200);
    await login(app, 'ayesha@provisioned.test', 'Ayesha12345');

    // Purge needs CLOSED and the exact name; other tenants are untouched.
    const other = await registerOwner(app);
    await createClient(app, other, { mobileNumber: phone() });
    await request(app).post(`/api/platform/tenants/${businessId}/purge`).set(auth(admin)).send({ confirmName: 'Provisioned Realty' }).expect(400);
    await request(app).post(`/api/platform/tenants/${businessId}/status`).set(auth(admin)).send({ status: 'CLOSED' }).expect(200);
    await request(app).post(`/api/platform/tenants/${businessId}/purge`).set(auth(admin)).send({ confirmName: 'Wrong name' }).expect(400);
    await request(app).post(`/api/platform/tenants/${businessId}/purge`).set(auth(admin)).send({ confirmName: 'Provisioned Realty' }).expect(200);
    expect(await Business.exists({ _id: businessId })).toBeNull();
    expect(await Client.countDocuments({ businessId }).setOptions({ skipTenantGuard: true } as never)).toBe(0);
    expect(await User.exists({ email: 'ayesha@provisioned.test' })).toBeNull();
    expect(await Client.countDocuments({ businessId: other.businessId }).setOptions({ skipTenantGuard: true } as never)).toBe(1);
  });

  it('can close sign-ups for the public', async () => {
    const admin = await root();
    await request(app).put('/api/platform/settings').set(auth(admin)).send({ signupsOpen: false }).expect(200);
    const r = await request(app).post('/api/auth/register').send({ fullName: 'New Person', email: 'late@example.com', password: 'Father123', businessName: 'Late Agency', mobileNumber: '03001112222' });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('SIGNUPS_CLOSED');
  });
});

describe('dynamic licensing', () => {
  it('enforces a custom plan, then licence overrides on top of it', async () => {
    const admin = await root();
    const tenant = await registerOwner(app);
    const plan = {
      key: 'GOLD_TEST',
      name: 'Gold test',
      modules: ['crm', 'matching'],
      limits: { users: 2, branches: 1, storageMb: 100, clients: 1 },
      priceMonthly: 1000,
      priceAnnual: 10000,
      trialDays: 0,
      graceDays: 3,
      whiteLabel: false,
      isPublic: false,
      active: true,
    };
    await request(app).post('/api/platform/plans').set(auth(admin)).send(plan).expect(201);
    await request(app).post('/api/platform/plans').set(auth(admin)).send(plan).expect(409);
    await setPlan(admin, tenant.businessId, 'GOLD_TEST');

    await createClient(app, tenant, { mobileNumber: phone() });
    const over = await request(app).post('/api/clients').set(auth(tenant)).send({ fullName: 'Second Client', mobileNumber: phone() });
    expect(over.status).toBe(403);
    expect(over.body.code).toBe('QUOTA_EXCEEDED');
    const deals = await request(app).get('/api/deals').set(auth(tenant));
    expect(deals.body.code).toBe('MODULE_NOT_IN_PLAN');

    // A plan in use cannot be deleted.
    expect((await request(app).delete('/api/platform/plans/GOLD_TEST').set(auth(admin))).status).toBeGreaterThanOrEqual(400);

    // Per-tenant licence: more clients and the deals module, without a new plan.
    await request(app).put(`/api/platform/tenants/${tenant.businessId}/license`).set(auth(admin)).send({ addModules: ['deals'], limits: { clients: 5 } }).expect(200);
    await request(app).post('/api/clients').set(auth(tenant)).send({ fullName: 'Second Client', mobileNumber: phone() }).expect(201);
    await request(app).get('/api/deals').set(auth(tenant)).expect(200);
    const me = (await request(app).get('/api/auth/me').set(auth(tenant)).expect(200)).body.data.entitlements;
    expect(me.limits.clients).toBe(5);
    expect(me.modules).toContain('deals');

    // Editing the plan reaches its tenants (cache is 0 in tests, PLATFORM_CACHE_MS in production).
    await request(app).put('/api/platform/plans/GOLD_TEST').set(auth(admin)).send({ ...plan, key: undefined, modules: ['crm', 'matching', 'reports'] }).expect(200);
    await request(app).get('/api/reports/inventory').set(auth(tenant)).then((r) => expect(r.body.code).not.toBe('MODULE_NOT_IN_PLAN'));
  });

  it('sends renewal reminders once and expires lapsed subscriptions after grace', async () => {
    const t1 = await registerOwner(app);
    const t2 = await registerOwner(app);
    const day = 86_400_000;
    await Business.updateOne({ _id: t1.businessId }, { $set: { 'subscription.status': 'TRIAL', 'subscription.trialEndsAt': new Date(Date.now() + 2.5 * day), 'subscription.remindersSent': [] } });
    await Business.updateOne({ _id: t2.businessId }, { $set: { 'subscription.plan': 'STARTER', 'subscription.status': 'ACTIVE', 'subscription.currentPeriodEnd': new Date(Date.now() - 8 * day) } });

    expect(await licenseJobs.renewalReminders()).toBe(1);
    expect(await licenseJobs.renewalReminders()).toBe(0);
    const b1 = await Business.findById(t1.businessId).lean();
    expect(b1!.subscription!.remindersSent).toEqual(expect.arrayContaining([7, 3]));

    expect(await licenseJobs.expire()).toBe(1); // STARTER grace is 7 days; 8 have passed
    expect((await Business.findById(t2.businessId).lean())!.subscription!.status).toBe('EXPIRED');
    expect(await licenseJobs.expire()).toBe(0);
    const write = await request(app).post('/api/clients').set(auth(t2)).send({ fullName: 'After Expiry', mobileNumber: phone() });
    expect(write.status).toBe(402);
  });
});

describe('feature flags and announcements', () => {
  it('turns a feature off for one tenant and targets announcements by plan', async () => {
    const admin = await root();
    const a = await registerOwner(app);
    const b = await registerOwner(app);
    await request(app).put(`/api/platform/tenants/${a.businessId}/flags/buyer_alerts`).set(auth(admin)).send({ enabled: false }).expect(200);
    expect((await request(app).get('/api/auth/me').set(auth(a))).body.data.entitlements.features.buyer_alerts).toBe(false);
    expect((await request(app).get('/api/auth/me').set(auth(b))).body.data.entitlements.features.buyer_alerts).toBe(true);

    await setPlan(admin, b.businessId, 'BUSINESS');
    await request(app).post('/api/platform/announcements').set(auth(admin)).send({ title: 'Maintenance tonight', body: 'Short downtime at 2 am.', level: 'WARNING' }).expect(201);
    await request(app).post('/api/platform/announcements').set(auth(admin)).send({ title: 'Business plan news', body: 'New reports for Business plans.', level: 'INFO', plans: ['BUSINESS'] }).expect(201);
    const forA = (await request(app).get('/api/announcements').set(auth(a)).expect(200)).body.data.map((x: { title: string }) => x.title);
    const forB = (await request(app).get('/api/announcements').set(auth(b)).expect(200)).body.data.map((x: { title: string }) => x.title);
    expect(forA).toEqual(['Maintenance tonight']);
    expect(forB.sort()).toEqual(['Business plan news', 'Maintenance tonight']);
  });
});

describe('white-label branding and custom domains', () => {
  it('allows branding only on white-label plans and verifies a domain by DNS TXT', async () => {
    const admin = await root();
    const t = await registerOwner(app);
    await setPlan(admin, t.businessId, 'PROFESSIONAL');
    const denied = await request(app).put('/api/branding').set(auth(t)).send({ displayName: 'Skyline Homes', primaryColor: '#0F766E' });
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('MODULE_NOT_IN_PLAN');

    await setPlan(admin, t.businessId, 'WHITE_LABEL');
    await request(app).put('/api/branding').set(auth(t)).send({ primaryColor: 'red' }).expect(400);
    await request(app).put('/api/branding').set(auth(t)).send({ logoUrl: 'javascript:alert(1)' }).expect(400);
    await request(app).put('/api/branding').set(auth(t)).send({ displayName: 'Skyline Homes', primaryColor: '#0F766E', hidePoweredBy: true }).expect(200);
    const me = (await request(app).get('/api/auth/me').set(auth(t)).expect(200)).body.data;
    expect(me.branding).toMatchObject({ name: 'Skyline Homes', primaryColor: '#0F766E', hidePoweredBy: true });

    const set = (await request(app).put('/api/branding/domain').set(auth(t)).send({ host: 'CRM.Skyline-Homes.pk' }).expect(200)).body.data;
    expect(set.customDomain).toMatchObject({ host: 'crm.skyline-homes.pk', verified: false, record: { type: 'TXT', name: '_stateown-verify.crm.skyline-homes.pk' } });
    const token = set.customDomain.record.value as string;

    // Another tenant cannot claim the same host.
    const other = await registerOwner(app);
    await setPlan(admin, other.businessId, 'WHITE_LABEL');
    await request(app).put('/api/branding/domain').set(auth(other)).send({ host: 'crm.skyline-homes.pk' }).expect(409);

    await expect(platformService.verifyDomain(t.businessId, async () => [['something-else']])).rejects.toMatchObject({ code: 'DOMAIN_NOT_VERIFIED' });
    expect(await tenantService.byCustomDomain('crm.skyline-homes.pk')).toBeNull();
    await platformService.verifyDomain(t.businessId, async () => [[token]]);
    tenantService.forget(null);
    expect(await tenantService.byCustomDomain('crm.skyline-homes.pk')).toMatchObject({ businessId: t.businessId });
    expect(tenantService.isTenantOrigin('https://crm.skyline-homes.pk')).toBe(true);
    expect(tenantService.isTenantOrigin('http://crm.skyline-homes.pk')).toBe(false);
  });
});

describe('tenant isolation at scale', () => {
  it('never shows one tenant’s records to another, across many tenants', async () => {
    const tenants: { s: Session; ids: string[] }[] = [];
    for (let i = 0; i < 8; i++) {
      const s = await registerOwner(app, { businessName: `Agency ${i}` });
      const ids: string[] = [];
      for (let j = 0; j < 3; j++) ids.push((await createClient(app, s, { fullName: `Client ${i}-${j}`, mobileNumber: phone() }))._id);
      tenants.push({ s, ids });
    }
    for (const [i, t] of tenants.entries()) {
      const list = (await request(app).get('/api/clients?limit=100').set(auth(t.s)).expect(200)).body.data as { _id: string; fullName: string }[];
      expect(list.map((c) => c._id).sort()).toEqual([...t.ids].sort());
      expect(list.every((c) => c.fullName.startsWith(`Client ${i}-`))).toBe(true);
      const foreign = tenants[(i + 1) % tenants.length].ids[0];
      await request(app).get(`/api/clients/${foreign}`).set(auth(t.s)).expect(404);
      await request(app).patch(`/api/clients/${foreign}`).set(auth(t.s)).send({ fullName: 'Hijacked' }).expect(404);
      await request(app).delete(`/api/clients/${foreign}`).set(auth(t.s)).expect(404);
    }
    expect(await Client.countDocuments({ fullName: 'Hijacked' }).setOptions({ skipTenantGuard: true } as never)).toBe(0);
    // A guarded model refuses a query without a tenant filter.
    await expect(Client.find({}).lean()).rejects.toThrow();
  });
});

describe('shared rate-limit store', () => {
  it('counts across calls, resets after the window and on request', async () => {
    const store = new MongoRateStore('test');
    store.init({ windowMs: 60_000 } as never);
    expect((await store.increment('1.2.3.4')).totalHits).toBe(1);
    expect((await store.increment('1.2.3.4')).totalHits).toBe(2);
    // A second instance (another API machine) sees the same bucket.
    const other = new MongoRateStore('test');
    other.init({ windowMs: 60_000 } as never);
    expect((await other.increment('1.2.3.4')).totalHits).toBe(3);
    await store.decrement('1.2.3.4');
    expect((await store.get('1.2.3.4'))!.totalHits).toBe(2);
    await RateBucket.updateOne({ _id: 'rl:test:1.2.3.4' }, { $set: { resetAt: new Date(Date.now() - 1000) } });
    expect((await store.increment('1.2.3.4')).totalHits).toBe(1);
    await store.resetKey('1.2.3.4');
    expect(await store.get('1.2.3.4')).toBeUndefined();
    expect(Types.ObjectId.isValid('x')).toBe(false);
  });
});
