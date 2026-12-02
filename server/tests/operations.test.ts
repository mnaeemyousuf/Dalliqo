import request from 'supertest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { Business } from '../src/models/Business';
import { AuditLog } from '../src/models/AuditLog';
import { Notification } from '../src/models/Notification';
import { signBody, useWebhookTransport, webhookService, WebhookDelivery, isPrivateAddress } from '../src/modules/integrations/webhooks';
import { taskService } from '../src/modules/work/service';
import { associationService } from '../src/modules/association';
import { addActiveMember, bearer, registerOwner, type Session } from './support/helpers';
import { createClient } from './support/crm';

const app = createApp();
const auth = (s: Session) => bearer(s.accessToken);
const DAY = 86_400_000;

async function project(owner: Session, name = 'Skyline Towers') {
  const r = await request(app).post('/api/projects').set(auth(owner)).send({ name, type: 'APARTMENTS' });
  if (r.status !== 201) throw new Error(`project: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.data._id as string;
}

describe('tasks and action plans', () => {
  it('assigns, hides others’ tasks, repeats recurring tasks and runs a template', async () => {
    const owner = await registerOwner(app);
    const agent = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    const other = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    const due = new Date(Date.now() + DAY).toISOString();
    const t = (await request(app).post('/api/tasks').set(auth(owner)).send({ title: 'Call Bilal about the plot', assigneeId: agent.userId, dueAt: due, recurrence: 'WEEKLY', priority: 'HIGH' }).expect(201)).body.data;
    expect(await Notification.countDocuments({ businessId: owner.businessId, userId: agent.userId, title: 'New task for you' }).setOptions({ skipTenantGuard: true } as never)).toBe(1);

    // The assignee sees it; another member does not; members cannot assign to others.
    expect((await request(app).get('/api/tasks').set(auth(agent)).expect(200)).body.data).toHaveLength(1);
    expect((await request(app).get('/api/tasks').set(auth(other)).expect(200)).body.data).toHaveLength(0);
    await request(app).get(`/api/tasks/${t._id}`).set(auth(other)).expect(404);
    await request(app).post('/api/tasks').set(auth(other)).send({ title: 'For agent', assigneeId: agent.userId }).expect(403);

    // Completing a weekly task schedules the next one a week later.
    await request(app).post(`/api/tasks/${t._id}/complete`).set(auth(agent)).expect(200);
    const open = (await request(app).get('/api/tasks').set(auth(agent)).expect(200)).body.data;
    expect(open).toHaveLength(1);
    expect(new Date(open[0].dueAt).getTime() - new Date(due).getTime()).toBe(7 * DAY);

    // Overdue reminder once.
    await request(app).post('/api/tasks').set(auth(owner)).send({ title: 'Late one', assigneeId: agent.userId, dueAt: new Date(Date.now() - DAY).toISOString() }).expect(201);
    expect(await taskService.notifyOverdue()).toBe(1);
    expect(await taskService.notifyOverdue()).toBe(0);

    // Action plan: three steps, due on day 0, 2 and 7, linked to a client.
    const c = await createClient(app, owner, { mobileNumber: '03001231234' });
    const tpl = (await request(app).post('/api/task-templates').set(auth(owner)).send({ name: 'New buyer', steps: [{ title: 'Welcome call', offsetDays: 0, priority: 'HIGH' }, { title: 'Send 3 matches', offsetDays: 2, priority: 'MEDIUM' }, { title: 'Arrange visit', offsetDays: 7, priority: 'MEDIUM' }] }).expect(201)).body.data;
    const run = (await request(app).post(`/api/task-templates/${tpl._id}/apply`).set(auth(owner)).send({ link: { type: 'client', id: c._id, label: c.fullName } }).expect(201)).body.data;
    expect(run.tasks).toBe(3);
    const linked = (await request(app).get(`/api/tasks?linkType=client&linkId=${c._id}`).set(auth(owner)).expect(200)).body.data;
    expect(linked.map((x: { title: string }) => x.title).sort()).toEqual(['Arrange visit', 'Send 3 matches', 'Welcome call']);
  });
});

describe('approvals', () => {
  it('needs distinct approvers per policy, never the requester, and a rejection ends it', async () => {
    const owner = await registerOwner(app);
    const m1 = await addActiveMember(app, owner, { permissions: ['clients:read', 'approvals:decide'] });
    const m2 = await addActiveMember(app, owner, { permissions: ['clients:read', 'approvals:decide'] });
    const agent = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    await request(app).put('/api/approvals/policies').set(auth(owner)).send({ policies: [{ kind: 'DISCOUNT', minAmount: 0, requiredApprovals: 1 }, { kind: 'DISCOUNT', minAmount: 500_000, requiredApprovals: 2 }] }).expect(200);
    await request(app).put('/api/approvals/policies').set(auth(agent)).send({ policies: [] }).expect(403);

    const big = (await request(app).post('/api/approvals').set(auth(agent)).send({ kind: 'DISCOUNT', title: 'Discount on A-12', amount: 750_000, requestKey: 'disc-a12' }).expect(201)).body.data;
    expect(big.requiredApprovals).toBe(2);
    // Idempotent retry.
    expect((await request(app).post('/api/approvals').set(auth(agent)).send({ kind: 'DISCOUNT', title: 'Discount on A-12', amount: 750_000, requestKey: 'disc-a12' }).expect(201)).body.data._id).toBe(big._id);
    await request(app).post(`/api/approvals/${big._id}/decide`).set(auth(agent)).send({ decision: 'APPROVED' }).expect(403);
    expect((await request(app).get('/api/approvals/pending-count').set(auth(m1)).expect(200)).body.data.count).toBe(1);
    const first = (await request(app).post(`/api/approvals/${big._id}/decide`).set(auth(m1)).send({ decision: 'APPROVED' }).expect(200)).body.data;
    expect(first.status).toBe('PENDING');
    await request(app).post(`/api/approvals/${big._id}/decide`).set(auth(m1)).send({ decision: 'APPROVED' }).expect(400);
    expect((await request(app).post(`/api/approvals/${big._id}/decide`).set(auth(m2)).send({ decision: 'APPROVED' }).expect(200)).body.data.status).toBe('APPROVED');

    const small = (await request(app).post('/api/approvals').set(auth(agent)).send({ kind: 'DISCOUNT', title: 'Small discount', amount: 20_000 }).expect(201)).body.data;
    expect(small.requiredApprovals).toBe(1);
    expect((await request(app).post(`/api/approvals/${small._id}/decide`).set(auth(m2)).send({ decision: 'REJECTED', note: 'Too early' }).expect(200)).body.data.status).toBe('REJECTED');
    expect(await AuditLog.countDocuments({ businessId: owner.businessId, action: 'approval.approved' }).setOptions({ skipTenantGuard: true } as never)).toBe(2);
  });
});

describe('construction', () => {
  it('records one site report per day and routes change orders through approval', async () => {
    const owner = await registerOwner(app);
    const pm = await addActiveMember(app, owner, { permissions: ['projects:read', 'construction:read', 'construction:manage'] });
    const approver = await addActiveMember(app, owner, { permissions: ['projects:read', 'approvals:decide'] });
    const pid = await project(owner);
    const con = (await request(app).post('/api/contractors').set(auth(pm)).send({ name: 'Ali Builders', trades: ['CIVIL', 'STRUCTURE'] }).expect(201)).body.data;
    const today = new Date().toISOString().slice(0, 10);
    await request(app).post('/api/site-reports').set(auth(pm)).send({ projectId: pid, date: today, workDone: 'Slab casting level 3', labourCount: 42, contractorIds: [con._id], weather: 'HEAT', progressPct: 35 }).expect(201);
    await request(app).post('/api/site-reports').set(auth(pm)).send({ projectId: pid, date: today, workDone: 'Again' }).expect(409);
    await request(app).post('/api/site-reports').set(auth(pm)).send({ projectId: pid, date: new Date(Date.now() + 5 * DAY).toISOString(), workDone: 'Future' }).expect(400);
    await request(app).post('/api/site-reports').set(auth(approver)).send({ projectId: pid, date: today, workDone: 'No rights' }).expect(403);

    const co = (await request(app).post('/api/change-orders').set(auth(pm)).send({ projectId: pid, title: 'Extra basement waterproofing', costImpact: 1_200_000, timeImpactDays: 10, contractorId: con._id }).expect(201)).body.data;
    expect(co.changeNo).toBe('CO-0001');
    const sent = (await request(app).post(`/api/change-orders/${co._id}/submit`).set(auth(pm)).expect(200)).body.data;
    expect(sent.status).toBe('PENDING_APPROVAL');
    await request(app).post(`/api/approvals/${sent.approvalId}/decide`).set(auth(approver)).send({ decision: 'APPROVED' }).expect(200);
    const s = (await request(app).get(`/api/construction/${pid}/summary`).set(auth(pm)).expect(200)).body.data;
    expect(s.changeOrders).toMatchObject({ total: 1, pending: 0, approvedCostImpact: 1_200_000, approvedTimeImpactDays: 10 });
    expect(s.lastReport.labourCount).toBe(42);
  });
});

describe('investment portfolio', () => {
  it('computes transparent figures from entries and valuations, for the business’s share', async () => {
    const owner = await registerOwner(app);
    const h = (await request(app).post('/api/portfolio').set(auth(owner)).send({ name: 'Shop 12, Bahria', acquisitionDate: new Date(Date.now() - 400 * DAY).toISOString(), acquisitionCost: 10_000_000, capitalCosts: 500_000, ownershipPct: 60, partners: [{ name: 'Kamran', sharePct: 40 }] }).expect(201)).body.data;
    await request(app).post('/api/portfolio').set(auth(owner)).send({ name: 'Bad', acquisitionDate: new Date().toISOString(), acquisitionCost: 1, ownershipPct: 70, partners: [{ name: 'X', sharePct: 40 }] }).expect(400);
    await request(app).post(`/api/portfolio/${h._id}/entries`).set(auth(owner)).send({ type: 'INCOME', category: 'Rent', amount: 1_200_000, date: new Date(Date.now() - 30 * DAY).toISOString() }).expect(200);
    await request(app).post(`/api/portfolio/${h._id}/entries`).set(auth(owner)).send({ type: 'EXPENSE', category: 'Maintenance', amount: 150_000, date: new Date(Date.now() - 20 * DAY).toISOString() }).expect(200);
    const d = (await request(app).post(`/api/portfolio/${h._id}/valuations`).set(auth(owner)).send({ date: new Date().toISOString(), value: 12_600_000, source: 'Agent estimate' }).expect(200)).body.data;
    expect(d.figures).toMatchObject({ totalInvested: 10_500_000, currentValue: 12_600_000, netOperatingIncome: 1_050_000, capitalGain: 2_100_000, cashYieldPct: 10, totalReturnPct: 30 });
    expect(d.figures.yourShare).toMatchObject({ totalInvested: 6_300_000, currentValue: 7_560_000 });
    expect(d.formulas.disclaimer).toMatch(/not forecasts or guaranteed/);
    // Module gating: STARTER has no portfolio.
    await Business.updateOne({ _id: owner.businessId }, { $set: { 'subscription.plan': 'STARTER', 'subscription.status': 'ACTIVE' } });
    expect((await request(app).get('/api/portfolio').set(auth(owner))).body.code).toBe('MODULE_NOT_IN_PLAN');
  });
});

describe('associations', () => {
  it('takes public applications, activates members with dues, renews, runs events and keeps the directory minimal', async () => {
    const owner = await registerOwner(app, { businessName: 'Lahore Estate Dealers Association' });
    await request(app).put('/api/website').set(auth(owner)).send({ enabled: true, slug: 'leda' }).then((r) => expect([200, 201]).toContain(r.status));
    await request(app).put('/api/association/settings').set(auth(owner)).send({ categories: [{ key: 'DEALER', name: 'Dealer', annualFee: 12_000 }, { key: 'FIRM', name: 'Firm', annualFee: 30_000 }], memberNoPrefix: 'LEDA', publicApplications: true }).expect(200);

    const applied = await request(app).post('/api/public/sites/leda/membership-applications').send({ name: 'Imran Qureshi', firmName: 'Qureshi Estate', category: 'DEALER', mobileNumber: '03214567890', city: 'Lahore', publicListing: true }).expect(201);
    expect(applied.body.data.received).toBe(true);
    await request(app).post('/api/public/sites/leda/membership-applications').send({ name: 'Imran Again', category: 'DEALER', mobileNumber: '03214567890' }).expect(409);
    const list = (await request(app).get('/api/association/members?status=APPLIED').set(auth(owner)).expect(200)).body.data;
    expect(list).toHaveLength(1);

    const active = (await request(app).post(`/api/association/members/${list[0]._id}/activate`).set(auth(owner)).expect(200)).body.data;
    expect(active).toMatchObject({ status: 'ACTIVE', memberNo: 'LEDA-00001' });
    expect(active.dues).toHaveLength(1);
    expect(active.dues[0]).toMatchObject({ amount: 12_000, status: 'DUE' });
    const paid = (await request(app).post(`/api/association/dues/${active.dues[0]._id}/pay`).set(auth(owner)).send({ reference: 'RCPT-1' }).expect(200)).body.data;
    expect(paid.dues[0].status).toBe('PAID');

    // Directory: only consenting active members, and no phone numbers.
    const dir = (await request(app).get('/api/public/sites/leda/members').expect(200)).body.data;
    expect(dir).toHaveLength(1);
    expect(dir[0]).toMatchObject({ memberNo: 'LEDA-00001', name: 'Imran Qureshi' });
    expect(dir[0].mobileNumber).toBeUndefined();

    // Events: capacity enforced.
    const ev = (await request(app).post('/api/association/events').set(auth(owner)).send({ title: 'Annual dinner', startsAt: new Date(Date.now() + 10 * DAY).toISOString(), capacity: 1 }).expect(201)).body.data;
    await request(app).post(`/api/association/events/${ev._id}/registrations`).set(auth(owner)).send({ memberId: active._id }).expect(200);
    const second = (await request(app).post('/api/association/members').set(auth(owner)).send({ name: 'Second', category: 'DEALER', mobileNumber: '03001112223' }).expect(201)).body.data;
    await request(app).post(`/api/association/members/${second._id}/activate`).set(auth(owner)).expect(200);
    await request(app).post(`/api/association/events/${ev._id}/registrations`).set(auth(owner)).send({ memberId: second._id }).expect(409);

    // Lapse and renewal.
    await request(app).get('/api/association/summary').set(auth(owner)).expect(200);
    const { AssocMember } = await import('../src/modules/association');
    await AssocMember.updateOne({ _id: second._id }, { $set: { expiresAt: new Date(Date.now() - DAY) } }).setOptions({ skipTenantGuard: true } as never);
    expect(await associationService.lapseExpired()).toBe(1);
    const renewed = (await request(app).post(`/api/association/members/${second._id}/renew`).set(auth(owner)).expect(200)).body.data;
    const due = renewed.dues.find((x: { status: string }) => x.status === 'DUE');
    const after = (await request(app).post(`/api/association/dues/${due._id}/pay`).set(auth(owner)).send({}).expect(200)).body.data;
    expect(after.status).toBe('ACTIVE');
    expect(new Date(after.expiresAt).getTime()).toBeGreaterThan(Date.now() + 300 * DAY);

    // A non-association business has no public directory.
    const other = await registerOwner(app);
    await Business.updateOne({ _id: other.businessId }, { $set: { 'subscription.plan': 'STARTER', 'subscription.status': 'ACTIVE', website: { enabled: true, slug: 'plain-agency' } } });
    await request(app).get('/api/public/sites/plain-agency/members').expect(404);
  });
});

describe('webhooks', () => {
  afterEach(() => useWebhookTransport(null));

  it('refuses private targets, signs deliveries and retries failures', async () => {
    expect(isPrivateAddress('10.1.2.3')).toBe(true);
    expect(isPrivateAddress('169.254.169.254')).toBe(true);
    expect(isPrivateAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
    const owner = await registerOwner(app);
    await request(app).post('/api/webhooks').set(auth(owner)).send({ url: 'http://example.com/hook', events: ['task.completed'] }).expect(400);
    await request(app).post('/api/webhooks').set(auth(owner)).send({ url: 'https://127.0.0.1/hook', events: ['task.completed'] }).expect(400);
    await request(app).post('/api/webhooks').set(auth(owner)).send({ url: 'https://169.254.169.254/latest', events: ['task.completed'] }).expect(400);
    const hook = (await request(app).post('/api/webhooks').set(auth(owner)).send({ url: 'https://93.184.215.14/hook', events: ['task.completed'] }).expect(201)).body.data;
    expect(hook.secret).toMatch(/^whsec_/);
    expect((await request(app).get('/api/webhooks').set(auth(owner)).expect(200)).body.data[0].secret).toBeUndefined();

    const sent: { body: string; headers: Record<string, string> }[] = [];
    let fail = true;
    useWebhookTransport(async (_url, body, headers) => {
      sent.push({ body, headers });
      return fail ? 500 : 200;
    });
    const t = (await request(app).post('/api/tasks').set(auth(owner)).send({ title: 'Hooked task' }).expect(201)).body.data;
    await request(app).post(`/api/tasks/${t._id}/complete`).set(auth(owner)).expect(200);
    await new Promise((r) => setTimeout(r, 200));
    expect(sent).toHaveLength(1);
    const h0 = sent[0].headers;
    expect(h0['X-Stateown-Event']).toBe('task.completed');
    expect(h0['X-Stateown-Signature']).toBe(`sha256=${signBody(hook.secret, h0['X-Stateown-Timestamp'], sent[0].body)}`);
    expect(JSON.parse(sent[0].body).data).toMatchObject({ id: t._id, title: 'Hooked task' });

    await WebhookDelivery.updateMany({}, { $set: { nextAttemptAt: new Date(Date.now() - 1000) } }).setOptions({ skipTenantGuard: true } as never);
    fail = false;
    expect(await webhookService.retryDue()).toBe(1);
    const d = await WebhookDelivery.findOne({}).setOptions({ skipTenantGuard: true } as never).lean();
    expect(d).toMatchObject({ status: 'DELIVERED', attempts: 2 });
  });
});

describe('role templates', () => {
  it('creates roles within the creator’s own rights, applies them and re-applies edits', async () => {
    const owner = await registerOwner(app);
    const a = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    const b = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    const role = (await request(app).post('/api/role-templates').set(auth(owner)).send({ name: 'Project sales officer', permissions: ['clients:read', 'clients:create', 'projects:read', 'units:book'] }).expect(201)).body.data;
    await request(app).post('/api/role-templates').set(auth(owner)).send({ name: 'Project sales officer', permissions: [] }).expect(409);
    const ids = [a.memberId, b.memberId];
    await request(app).post(`/api/role-templates/${role._id}/apply`).set(auth(owner)).send({ memberIds: ids }).expect(200);
    const members = (await request(app).get('/api/members').set(auth(owner)).expect(200)).body.data as { _id: string; permissions: string[] }[];
    expect(members.find((m) => m._id === a.memberId)!.permissions.sort()).toEqual(['clients:create', 'clients:read', 'projects:read', 'units:book']);
    await request(app).put(`/api/role-templates/${role._id}`).set(auth(owner)).send({ name: 'Project sales officer', permissions: ['clients:read', 'projects:read'] }).expect(200);
    const after = (await request(app).get('/api/members').set(auth(owner)).expect(200)).body.data as { _id: string; permissions: string[] }[];
    expect(after.find((m) => m._id === b.memberId)!.permissions.sort()).toEqual(['clients:read', 'projects:read']);
    // A manager cannot create a role with permissions they do not hold.
    const mgr = await addActiveMember(app, owner, { permissions: ['members:read', 'members:manage', 'clients:read'] });
    await request(app).post('/api/role-templates').set(auth(mgr)).send({ name: 'Too strong', permissions: ['finance:delete'] }).expect(400);
  });
});

describe('AI assistant operating tools', () => {
  it('offers task/approval tools to everyone, hides module tools without permission, and audits tool use', async () => {
    const { AI_PROVIDERS } = await import('../src/services/ai/providers');
    const seenTools: string[][] = [];
    AI_PROVIDERS.stub = {
      name: 'stub',
      configured: () => true,
      model: () => 'stub-1',
      async generateJson<T>() {
        return {} as T;
      },
      async runTools(req, report) {
        seenTools.push(req.tools.map((t) => t.name));
        await req.runTool('propose_task', { title: 'Call Zara tomorrow', due: new Date(Date.now() + DAY).toISOString(), priority: 'HIGH', assignee_user_id: null, client_id: null });
        await req.runTool('portfolio_summary', {});
        await report({ model: 'stub-1', inputTokens: 1, outputTokens: 1, outcome: 'OK' });
        return { text: 'Done', exhausted: false };
      },
    };
    const prev = env.AI_PROVIDER;
    (env as { AI_PROVIDER: string }).AI_PROVIDER = 'stub';
    try {
      const owner = await registerOwner(app);
      const agent = await addActiveMember(app, owner, { permissions: ['clients:read'] });
      const r = (await request(app).post('/api/ai/assistant').set(auth(agent)).send({ messages: [{ role: 'user', content: 'Remind me to call Zara' }] }).expect(200)).body.data;
      expect(seenTools[0]).toEqual(expect.arrayContaining(['my_tasks', 'propose_task', 'pending_approvals', 'propose_approval_request']));
      expect(seenTools[0]).not.toContain('portfolio_summary');
      expect(seenTools[0]).not.toContain('overdue_installments');
      expect(r.proposals).toEqual([expect.objectContaining({ kind: 'TASK', title: 'Call Zara tomorrow', priority: 'HIGH' })]);
      // Nothing was saved by the AI.
      expect((await request(app).get('/api/tasks').set(auth(agent)).expect(200)).body.data).toHaveLength(0);
      await new Promise((res) => setTimeout(res, 100));
      expect(await AuditLog.countDocuments({ businessId: owner.businessId, action: 'ai.tool_used', entityLabel: 'propose_task' }).setOptions({ skipTenantGuard: true } as never)).toBe(1);
      expect(await AuditLog.countDocuments({ businessId: owner.businessId, action: 'ai.tool_refused', entityLabel: 'portfolio_summary' }).setOptions({ skipTenantGuard: true } as never)).toBe(1);
    } finally {
      (env as { AI_PROVIDER: string }).AI_PROVIDER = prev;
      delete AI_PROVIDERS.stub;
    }
  });
});

describe('mobile support endpoints', () => {
  it('accepts site photos (images only) and publishes the app version policy', async () => {
    const owner = await registerOwner(app);
    const pid = await project(owner, 'Photo Tower');
    const rep = (await request(app).post('/api/site-reports').set(auth(owner)).send({ projectId: pid, date: new Date().toISOString().slice(0, 10), workDone: 'Brickwork level 2' }).expect(201)).body.data;
    // Minimal valid JPEG header bytes.
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
    const up = await request(app).post(`/api/site-reports/${rep._id}/photos`).set(auth(owner)).attach('files', jpeg, { filename: 'site.jpg', contentType: 'image/jpeg' }).expect(200);
    expect(up.body.data.photoUrls).toHaveLength(1);
    expect(up.body.data.photoUrls[0]).toMatch(/\/site\/[0-9a-f-]+\.jpg$/);
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    await request(app).post(`/api/site-reports/${rep._id}/photos`).set(auth(owner)).attach('files', html, { filename: 'x.jpg', contentType: 'image/jpeg' }).expect(400);

    const v0 = (await request(app).get('/api/public/app-version').expect(200)).body.data;
    expect(v0).toMatchObject({ minBuild: 0, latestBuild: 0 });
    const { PlatformSettings } = await import('../src/platform/models');
    await PlatformSettings.updateOne({ _id: 'global' }, { $set: { mobileMinBuild: 24, mobileLatestBuild: 26, mobileDownloadUrl: 'https://example.com/app.apk' } }, { upsert: true });
    expect((await request(app).get('/api/public/app-version').expect(200)).body.data).toMatchObject({ minBuild: 24, latestBuild: 26, downloadUrl: 'https://example.com/app.apk' });
  });
});
