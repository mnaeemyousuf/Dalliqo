import request from 'supertest';
import {
  affordability,
  approvalStanding,
  installmentPreview,
  mortgagePayment,
  overallProgress,
  partnerCommissionPct,
  rentalYield,
  unitPrice,
} from '@recrm/shared';
import { createApp } from '../src/app';
import { BusinessMember } from '../src/models/BusinessMember';
import { Client } from '../src/models/Client';
import { FollowUp } from '../src/models/FollowUp';
import { InstallmentPlan } from '../src/models/InstallmentPlan';
import { ProjectUnit } from '../src/models/ProjectUnit';
import { Transaction } from '../src/models/Transaction';
import { Vendor } from '../src/models/Maintenance';
import { Business } from '../src/models/Business';
import { projectService } from '../src/services/projectService';
import { createClient, createProperty } from './support/crm';
import { addActiveMember, bearer, registerOwner, type Session } from './support/helpers';

const app = createApp();
const auth = (s: Session) => bearer(s.accessToken);
const raw = { skipTenantGuard: true } as never;

describe('stakeholder maths (shared)', () => {
  it('prices units, slabs commissions and summarises approvals and progress', () => {
    expect(unitPrice(1_000_000, [{ name: 'Corner', kind: 'PERCENT', value: 10 }, { name: 'Park', kind: 'FIXED', value: 50_000 }])).toEqual({ base: 1_000_000, premium: 150_000, total: 1_150_000 });
    expect(unitPrice(1_000_000, [], 900_000).total).toBe(900_000);
    expect(partnerCommissionPct(2, [{ minBookings: 5, pct: 3 }, { minBookings: 10, pct: 4 }], 0)).toBe(2);
    expect(partnerCommissionPct(2, [{ minBookings: 5, pct: 3 }, { minBookings: 10, pct: 4 }], 4)).toBe(3);
    expect(partnerCommissionPct(2, [{ minBookings: 5, pct: 3 }, { minBookings: 10, pct: 4 }], 12)).toBe(4);
    expect(approvalStanding([], 'HOUSING_SOCIETY')).toBe('PENDING');
    expect(approvalStanding([{ type: 'NOC', status: 'APPROVED' }], 'HOUSING_SOCIETY')).toBe('APPROVED');
    expect(approvalStanding([{ type: 'NOC', status: 'APPROVED' }], 'APARTMENTS')).toBe('PENDING');
    expect(approvalStanding([{ type: 'NOC', status: 'APPROVED', expiresAt: new Date(Date.now() - 1000) }], 'HOUSING_SOCIETY')).toBe('WARNING');
    expect(overallProgress([{ progressPct: 100, weight: 1 }, { progressPct: 0, weight: 3 }])).toBe(25);
  });

  it('buyer calculators', () => {
    const m = mortgagePayment(10_000_000, 12, 20);
    expect(m.monthly).toBeGreaterThan(110_000);
    expect(m.monthly).toBeLessThan(110_200);
    expect(mortgagePayment(1_200_000, 0, 1).monthly).toBe(100_000);
    expect(installmentPreview(10_000_000, 20, 10, 36, 3)).toEqual({ down: 2_000_000, possession: 1_000_000, installment: 583_333, count: 12 });
    const a = affordability(300_000, 20_000, 12, 20, 40);
    expect(a.maxInstallment).toBe(100_000);
    expect(a.maxLoan).toBeGreaterThan(9_000_000);
    expect(rentalYield(20_000_000, 100_000, 120_000)).toEqual({ grossPct: 6, netPct: 5.4, paybackYears: 18.5 });
  });
});

async function makeProject(owner: Session, extra: Record<string, unknown> = {}) {
  const p = (await request(app).post('/api/projects').set(auth(owner)).send({ name: 'Crescent Heights', type: 'HOUSING_SOCIETY', city: 'Lahore', holdHours: 24, partnerCommissionPct: 2, partnerSlabs: [{ minBookings: 2, pct: 3 }], ...extra }).expect(201)).body.data;
  const priced = (
    await request(app)
      .put(`/api/projects/${p._id}/price-list`)
      .set(auth(owner))
      .send({
        unitTypes: [{ name: '5 Marla', category: 'PLOT', size: 5, sizeUnit: 'MARLA', basePrice: 5_000_000 }],
        premiums: [{ name: 'Corner', kind: 'PERCENT', value: 10 }],
        paymentPlans: [{ name: '3-year quarterly', downPct: 20, possessionPct: 10, months: 36, everyMonths: 3 }],
      })
      .expect(200)
  ).body.data.project;
  const typeId = priced.unitTypes[0]._id;
  const gen = (await request(app).post(`/api/projects/${p._id}/units/generate`).set(auth(owner)).send({ block: 'A', from: 1, to: 20, unitTypeId: typeId }).expect(201)).body.data;
  expect(gen).toEqual({ created: 20, skipped: 0 });
  const again = (await request(app).post(`/api/projects/${p._id}/units/generate`).set(auth(owner)).send({ block: 'A', from: 15, to: 25, unitTypeId: typeId }).expect(201)).body.data;
  expect(again).toEqual({ created: 5, skipped: 6 });
  const units = (await request(app).get(`/api/projects/${p._id}/units`).set(auth(owner)).expect(200)).body.data;
  return { project: priced, typeId, cornerId: priced.premiums[0]._id, planId: priced.paymentPlans[0]._id, units };
}

describe('developer projects and unit inventory', () => {
  let owner: Session;
  beforeEach(async () => {
    owner = await registerOwner(app, { businessName: 'Crescent Developers' });
  });

  it('price list, premiums and re-pricing', async () => {
    const { project, units, cornerId, typeId } = await makeProject(owner);
    expect(units).toHaveLength(25);
    expect(units[0].totalPrice).toBe(5_000_000);
    const corner = (await request(app).patch(`/api/units/${units[0]._id}`).set(auth(owner)).send({ premiumIds: [cornerId] }).expect(200)).body.data;
    expect(corner.totalPrice).toBe(5_500_000);
    const repriced = (await request(app).put(`/api/projects/${project._id}/price-list`).set(auth(owner)).send({ unitTypes: [{ _id: typeId, name: '5 Marla', category: 'PLOT', size: 5, sizeUnit: 'MARLA', basePrice: 6_000_000 }], repriceAvailable: true }).expect(200)).body.data;
    expect(repriced.repriced).toBe(25);
    expect((await ProjectUnit.findById(units[0]._id).setOptions(raw).lean())!.totalPrice).toBe(6_600_000);
    // A unit type in use cannot be removed.
    await request(app).put(`/api/projects/${project._id}/price-list`).set(auth(owner)).send({ unitTypes: [] }).expect(400);
    const detail = (await request(app).get(`/api/projects/${project._id}`).set(auth(owner)).expect(200)).body.data;
    expect(detail.stats).toMatchObject({ total: 25, available: 25, sold: 0 });
    expect(detail.blocks).toEqual(['A']);
    expect(detail.standing).toBe('PENDING');
  });

  it('holds and bookings never double-sell a unit; bookings create the buyer’s instalment plan', async () => {
    const { project, units, planId } = await makeProject(owner, { name: 'Twin Towers Lahore' });
    const buyer = await createClient(app, owner, { fullName: 'Bilal Ahmed', mobileNumber: '03007770001' });
    const other = await createClient(app, owner, { fullName: 'Sana Malik', mobileNumber: '03007770002' });
    const u = units[0];
    await request(app).post(`/api/units/${u._id}/hold`).set(auth(owner)).send({ clientId: buyer._id }).expect(200);
    const second = await request(app).post(`/api/units/${u._id}/hold`).set(auth(owner)).send({ clientId: other._id });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('UNIT_NOT_AVAILABLE');

    const booked = (await request(app).post(`/api/units/${u._id}/book`).set(auth(owner)).send({ clientId: buyer._id, bookingAmount: 500_000, paymentPlanId: planId }).expect(200)).body.data;
    expect(booked.status).toBe('BOOKED');
    expect(booked.fileNo).toMatch(/^PR-\d{4}-\d{5}$/);
    const plan = await InstallmentPlan.findById(booked.booking.installmentPlanId).setOptions(raw).lean();
    expect(plan!.totalAmount).toBe(5_000_000);
    expect(String(plan!.projectUnitId)).toBe(u._id);
    // booking + down (20% − booking) + 12 quarterly + possession (10%)
    expect(plan!.items).toHaveLength(15);
    expect(plan!.items.find((i) => i.kind === 'POSSESSION')!.amount).toBe(500_000);

    // Two agents booking the same unit at the same moment: exactly one wins.
    const [a, b] = await Promise.all([
      request(app).post(`/api/units/${units[1]._id}/book`).set(auth(owner)).send({ clientId: buyer._id, bookingAmount: 100_000 }),
      request(app).post(`/api/units/${units[1]._id}/book`).set(auth(owner)).send({ clientId: other._id, bookingAmount: 100_000 }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const stats = (await request(app).get(`/api/projects/${project._id}`).set(auth(owner))).body.data.stats;
    expect(stats).toMatchObject({ sold: 2, available: 23 });

    // Cancel returns it to sale and cancels the plan.
    await request(app).post(`/api/units/${u._id}/cancel`).set(auth(owner)).send({ reason: 'Buyer withdrew' }).expect(200);
    expect((await InstallmentPlan.findById(booked.booking.installmentPlanId).setOptions(raw).lean())!.status).toBe('CANCELLED');
    expect((await ProjectUnit.findById(u._id).setOptions(raw).lean())!.status).toBe('AVAILABLE');
  });

  it('expired holds go back on sale', async () => {
    const { units } = await makeProject(owner, { name: 'Hold Expiry Project' });
    await request(app).post(`/api/units/${units[0]._id}/hold`).set(auth(owner)).send({}).expect(200);
    await ProjectUnit.updateOne({ _id: units[0]._id }, { $set: { 'hold.until': new Date(Date.now() - 1000) } }).setOptions(raw);
    expect(await projectService.releaseExpiredHolds()).toBeGreaterThanOrEqual(1);
    expect((await ProjectUnit.findById(units[0]._id).setOptions(raw).lean())!.status).toBe('AVAILABLE');
  });

  it('allotment, possession only without dues, and the file transfer checklist', async () => {
    const { project, units } = await makeProject(owner, { name: 'Transfer Town' });
    const seller = await createClient(app, owner, { fullName: 'Kamran Shah', mobileNumber: '03007770003' });
    const buyer2 = await createClient(app, owner, { fullName: 'Ayesha Noor', mobileNumber: '03007770004' });
    const u = units[0];
    const booked = (await request(app).post(`/api/units/${u._id}/book`).set(auth(owner)).send({ clientId: seller._id, bookingAmount: 5_000_000 }).expect(200)).body.data;
    const allotted = (await request(app).post(`/api/units/${u._id}/allot`).set(auth(owner)).send({}).expect(200)).body.data;
    expect(allotted.allotment.letterNo).toMatch(/^AL-/);

    const tr = (await request(app).post(`/api/units/${u._id}/transfers`).set(auth(owner)).send({ toClientId: buyer2._id, fee: 25_000, price: 6_000_000 }).expect(201)).body.data.transfers[0];
    await request(app).patch(`/api/units/${u._id}/transfers/${tr._id}`).set(auth(owner)).send({ status: 'APPROVED' }).expect(400);
    await request(app).patch(`/api/units/${u._id}/transfers/${tr._id}`).set(auth(owner)).send({ documentsChecked: { cnic: true, biometric: true, affidavit: true, originalFile: true }, ndcIssued: true, status: 'APPROVED' }).expect(200);
    await request(app).post(`/api/units/${u._id}/transfers/${tr._id}/complete`).set(auth(owner)).send({}).expect(200);
    const after = await ProjectUnit.findById(u._id).setOptions(raw).lean();
    expect(String(after!.holderId)).toBe(buyer2._id);
    expect(String((await InstallmentPlan.findById(booked.booking.installmentPlanId).setOptions(raw).lean())!.clientId)).toBe(buyer2._id);
    expect(await Transaction.countDocuments({ businessId: owner.businessId, reference: tr.transferNo, type: 'INCOME', amount: 25_000 })).toBe(1);
    const history = (await request(app).get(`/api/projects/${project._id}/files`).query({ fileNo: after!.fileNo }).set(auth(owner)).expect(200)).body.data;
    expect(history.transfers).toHaveLength(1);

    // Possession is refused while instalments are overdue (unless a manager overrides).
    const u2 = units[1];
    const b2 = (await request(app).post(`/api/units/${u2._id}/book`).set(auth(owner)).send({ clientId: seller._id, bookingAmount: 100_000 }).expect(200)).body.data;
    await InstallmentPlan.updateOne({ _id: b2.booking.installmentPlanId }, { $set: { overdueAmount: 4_900_000 } }).setOptions(raw);
    await request(app).post(`/api/units/${u2._id}/possession`).set(auth(owner)).send({}).expect(400);
    await request(app).post(`/api/units/${u2._id}/possession`).set(auth(owner)).send({ allowDues: true }).expect(200);
  });

  it('approvals summary for buyers', async () => {
    const p = (await request(app).post('/api/projects').set(auth(owner)).send({ name: 'Approved Enclave', type: 'HOUSING_SOCIETY' }).expect(201)).body.data;
    const r = (await request(app).post(`/api/projects/${p._id}/approvals`).set(auth(owner)).send({ authority: 'LDA', type: 'NOC', status: 'APPROVED', referenceNo: 'LDA/2026/123' }).expect(200)).body.data;
    expect(r.standing).toBe('APPROVED');
    const m = (await request(app).post(`/api/projects/${p._id}/milestones`).set(auth(owner)).send({ title: 'Roads', weight: 1 }).expect(200)).body.data.milestones[0];
    const prog = (await request(app).post(`/api/projects/${p._id}/milestones/${m._id}/progress`).set(auth(owner)).send({ note: 'Carpeting done in block A', progressPct: 60 }).expect(200)).body.data;
    expect(prog.progressPct).toBe(60);
  });

  it('plans and permissions', async () => {
    const agent = await addActiveMember(app, owner);
    // Members can see projects and book units, but not create projects.
    await request(app).get('/api/projects').set(auth(agent)).expect(200);
    await request(app).post('/api/projects').set(auth(agent)).send({ name: 'Nope', type: 'APARTMENTS' }).expect(403);
    const starter = await registerOwner(app, { businessName: 'Starter Realty' });
    await Business.updateOne({ _id: starter.businessId }, { $set: { 'subscription.plan': 'STARTER', 'subscription.status': 'ACTIVE' } });
    const r = await request(app).get('/api/projects').set(auth(starter));
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('MODULE_NOT_IN_PLAN');
  });
});

describe('channel partners', () => {
  let owner: Session;
  beforeEach(async () => {
    owner = await registerOwner(app, { businessName: 'Partner Developers' });
  });

  it('lead protection, attribution, commission slabs and payouts', async () => {
    const { project, units } = await makeProject(owner, { name: 'Partner City' });
    const pa = (await request(app).post('/api/partners').set(auth(owner)).send({ name: 'Ali Estate', mobileNumber: '03009990001' }).expect(201)).body.data;
    const pb = (await request(app).post('/api/partners').set(auth(owner)).send({ name: 'Bashir Property', mobileNumber: '03009990002' }).expect(201)).body.data;
    await request(app).post('/api/partners').set(auth(owner)).send({ name: 'Dup', mobileNumber: '03009990001' }).expect(409);

    await request(app).post(`/api/partners/${pa._id}/leads`).set(auth(owner)).send({ projectId: project._id, name: 'Zain', mobileNumber: '03008880001' }).expect(201);
    const clash = await request(app).post(`/api/partners/${pb._id}/leads`).set(auth(owner)).send({ projectId: project._id, name: 'Zain', mobileNumber: '0300-8880001' });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe('LEAD_PROTECTED');
    expect(clash.body.message).not.toContain('Ali');

    const zain = await createClient(app, owner, { fullName: 'Zain Abbas', mobileNumber: '03008880001' });
    // Booking through the wrong partner is refused; without a partner, the protected one gets it.
    const wrong = await request(app).post(`/api/units/${units[0]._id}/book`).set(auth(owner)).send({ clientId: zain._id, partnerId: pb._id, bookingAmount: 100_000 });
    expect(wrong.body.code).toBe('LEAD_PROTECTED');
    const first = (await request(app).post(`/api/units/${units[0]._id}/book`).set(auth(owner)).send({ clientId: zain._id, bookingAmount: 100_000 }).expect(200)).body.data;
    expect(String(first.booking.partnerId)).toBe(pa._id);
    expect(first.partnerCommission).toMatchObject({ pct: 2, amount: 100_000, status: 'DUE' });

    // Second booking reaches the 2-booking slab → 3%.
    const c2 = await createClient(app, owner, { fullName: 'Hina', mobileNumber: '03008880002' });
    const second = (await request(app).post(`/api/units/${units[1]._id}/book`).set(auth(owner)).send({ clientId: c2._id, partnerId: pa._id, bookingAmount: 100_000 }).expect(200)).body.data;
    expect(second.partnerCommission.pct).toBe(3);

    await request(app).post(`/api/units/${units[0]._id}/payout/pay`).set(auth(owner)).send({}).expect(400);
    await request(app).post(`/api/units/${units[0]._id}/payout/approve`).set(auth(owner)).expect(200);
    const [p1, p2] = await Promise.all([
      request(app).post(`/api/units/${units[0]._id}/payout/pay`).set(auth(owner)).send({}),
      request(app).post(`/api/units/${units[0]._id}/payout/pay`).set(auth(owner)).send({}),
    ]);
    expect([p1.status, p2.status].sort()).toEqual([200, 409]);
    expect(await Transaction.countDocuments({ businessId: owner.businessId, type: 'EXPENSE', amount: 100_000, description: /Channel partner commission/ })).toBe(1);

    const list = (await request(app).get('/api/partners').set(auth(owner)).expect(200)).body.data;
    expect(list.find((p: { _id: string }) => p._id === pa._id).stats).toMatchObject({ units: 2, paid: 100_000 });
    const report = (await request(app).get(`/api/projects/${project._id}/report`).set(auth(owner)).expect(200)).body.data;
    expect(report.byPartner[0]).toMatchObject({ units: 2 });
    expect(report.collections.total).toBe(10_000_000);
  });

  it('partner portal: sees available stock and registers buyers', async () => {
    const { project } = await makeProject(owner, { name: 'Portal Gardens', published: true });
    const p = (await request(app).post('/api/partners').set(auth(owner)).send({ name: 'Portal Partner', mobileNumber: '03009990003' }).expect(201)).body.data;
    const { token } = (await request(app).post(`/api/partners/${p._id}/portal`).set(auth(owner)).expect(201)).body.data;
    const view = (await request(app).get(`/api/public/partner/${token}`).expect(200)).body.data;
    const proj = view.projects.find((x: { _id: string }) => x._id === project._id);
    expect(proj.unitTypes[0]).toMatchObject({ available: 25, from: 5_000_000 });
    const reg = (await request(app).post(`/api/public/partner/${token}/leads`).send({ projectId: project._id, name: 'Walk-in Buyer', mobileNumber: '03008880009' }).expect(201)).body.data;
    expect(reg.duplicate).toBe(false);
    expect((await request(app).post(`/api/public/partner/${token}/leads`).send({ projectId: project._id, name: 'Walk-in Buyer', mobileNumber: '03008880009' }).expect(201)).body.data.duplicate).toBe(true);
    const again = (await request(app).get(`/api/public/partner/${token}`).expect(200)).body.data;
    expect(again.leads[0].mobile).toMatch(/•+0009$/);
    await request(app).delete(`/api/partners/${p._id}/portal`).set(auth(owner)).expect(200);
    await request(app).get(`/api/public/partner/${token}`).expect(404);
  });
});

describe('maintenance and vendors', () => {
  it('ticket life cycle, cost to the books, vendor rating and the tenant portal', async () => {
    const owner = await registerOwner(app, { businessName: 'Managed Homes' });
    const prop = await createProperty(app, owner, { listingPurpose: 'RENT' });
    const vendor = (await request(app).post('/api/vendors').set(auth(owner)).send({ name: 'Usman Plumber', mobileNumber: '03001230001', trades: ['PLUMBING'] }).expect(201)).body.data;
    const t = (await request(app).post('/api/maintenance').set(auth(owner)).send({ propertyId: prop._id, title: 'Kitchen tap leaking', category: 'PLUMBING', priority: 'HIGH', vendorId: vendor._id }).expect(201)).body.data;
    expect(t.status).toBe('ASSIGNED');
    expect(Math.abs(new Date(t.dueAt).getTime() - new Date(t.createdAt).getTime() - 72 * 3_600_000)).toBeLessThan(5_000);
    await request(app).patch(`/api/maintenance/${t._id}`).set(auth(owner)).send({ status: 'CLOSED' }).expect(400);
    await request(app).patch(`/api/maintenance/${t._id}`).set(auth(owner)).send({ status: 'IN_PROGRESS' }).expect(200);
    await request(app).post(`/api/maintenance/${t._id}/comments`).set(auth(owner)).send({ text: 'Plumber on the way', public: true }).expect(200);
    const closed = (await request(app).post(`/api/maintenance/${t._id}/close`).set(auth(owner)).send({ actualCost: 4_500, chargeTo: 'OWNER', vendorRating: 4 }).expect(200)).body.data;
    expect(closed.status).toBe('CLOSED');
    expect(await Transaction.countDocuments({ businessId: owner.businessId, type: 'EXPENSE', amount: 4_500, reference: t.ticketNo })).toBe(1);
    const v = await Vendor.findById(vendor._id).setOptions(raw).lean();
    expect(v).toMatchObject({ rating: 4, ratingCount: 1, jobsDone: 1 });
    const summary = (await request(app).get('/api/maintenance/summary').set(auth(owner)).expect(200)).body.data;
    expect(summary.closed90d).toBe(4_500);

    // Tenant reports through the portal (only for their own lease).
    const tenant = await createClient(app, owner, { fullName: 'Tenant Tariq', mobileNumber: '03001230002' });
    const lease = (await request(app).post('/api/leases').set(auth(owner)).send({ propertyId: prop._id, tenantId: tenant._id, startDate: new Date().toISOString().slice(0, 10), endDate: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10), monthlyRent: 80_000 }).expect(201)).body.data;
    const link = (await request(app).post('/api/portal-links').set(auth(owner)).send({ kind: 'CLIENT', partyId: tenant._id, days: 7 }).expect(201)).body.data;
    const token = link.url.split('/portal/')[1];
    await request(app).post(`/api/public/portal/${token}/maintenance`).send({ title: 'AC not cooling', leaseId: '0'.repeat(24) }).expect(404);
    const rep = (await request(app).post(`/api/public/portal/${token}/maintenance`).send({ title: 'AC not cooling', category: 'AIR_CONDITIONING', leaseId: lease._id }).expect(201)).body.data;
    expect(rep.ticketNo).toMatch(/^MT-/);
    const view = (await request(app).get(`/api/public/portal/${token}`).expect(200)).body.data;
    expect(view.tickets[0]).toMatchObject({ title: 'AC not cooling', status: 'OPEN' });
  });
});

describe('buyers on the website', () => {
  it('project pages, visit booking and listing alerts', async () => {
    const owner = await registerOwner(app, { businessName: 'Buyer Friendly Realty' });
    const slug = `bfr-${Date.now().toString(36)}`;
    await request(app).put('/api/website').set(auth(owner)).send({ enabled: true, slug }).expect(200);
    const { project } = await makeProject(owner, { name: 'Sky Residency', published: true, slug: 'sky-residency', escrow: { bankName: 'Meezan Bank', accountTitle: 'Sky Escrow', accountNumber: '0101234567890' } });
    const list = (await request(app).get(`/api/public/sites/${slug}/projects`).expect(200)).body.data;
    expect(list.map((p: { slug: string }) => p.slug)).toContain('sky-residency');
    const page = (await request(app).get(`/api/public/sites/${slug}/projects/sky-residency`).expect(200)).body.data;
    expect(page.escrow.accountNumber).toBe('•••••••••7890');
    expect(page.unitTypes[0].available).toBe(25);
    expect(page).not.toHaveProperty('partnerCommissionPct');

    const visitAt = new Date(Date.now() + 2 * 86_400_000);
    await request(app).post(`/api/public/sites/${slug}/requests`).send({ name: 'Visitor Vicky', phone: '03005550001', projectId: project._id, visitAt }).expect(201);
    const client = await Client.findOne({ businessId: owner.businessId, mobileNumber: '+923005550001' }).lean();
    expect(client).toBeTruthy();
    expect(await FollowUp.countDocuments({ businessId: owner.businessId, clientId: client!._id, type: 'PROPERTY_VISIT' })).toBe(1);

    await request(app).post(`/api/public/sites/${slug}/requests`).send({ name: 'Alert Ali', phone: '03005550002', alert: { purpose: 'PURCHASE', maxBudget: 30_000_000 } }).expect(400);
    const r = (await request(app).post(`/api/public/sites/${slug}/requests`).send({ name: 'Alert Ali', phone: '03005550002', email: 'ali.alerts@example.com', alert: { purpose: 'PURCHASE', maxBudget: 30_000_000, societies: ['DHA'] } }).expect(201)).body.data;
    expect(r.alerts).toBe(true);
    const sub = await Client.findOne({ businessId: owner.businessId, mobileNumber: '+923005550002' }).lean();
    expect(sub!.alerts).toMatchObject({ enabled: true, email: 'ali.alerts@example.com' });
    expect(sub!.requirements.some((q) => q.maxBudget === 30_000_000)).toBe(true);
    await request(app).get(`/api/public/alerts/off/${sub!.alerts!.token}`).expect(200);
    expect((await Client.findById(sub!._id).setOptions(raw).lean())!.alerts!.enabled).toBe(false);
  });

  it('a buyer sees their unit and construction progress in their portal', async () => {
    const owner = await registerOwner(app, { businessName: 'Progress Builders' });
    const { project, units } = await makeProject(owner, { name: 'Progress Park' });
    const m = (await request(app).post(`/api/projects/${project._id}/milestones`).set(auth(owner)).send({ title: 'Structure' }).expect(200)).body.data.milestones[0];
    await request(app).post(`/api/projects/${project._id}/milestones/${m._id}/progress`).set(auth(owner)).send({ note: 'Grey structure up to 5th floor', progressPct: 40 }).expect(200);
    const buyer = await createClient(app, owner, { fullName: 'Portal Buyer', mobileNumber: '03006660001' });
    await request(app).post(`/api/units/${units[0]._id}/book`).set(auth(owner)).send({ clientId: buyer._id, bookingAmount: 500_000 }).expect(200);
    const link = (await request(app).post('/api/portal-links').set(auth(owner)).send({ kind: 'CLIENT', partyId: buyer._id, days: 7 }).expect(201)).body.data;
    const view = (await request(app).get(`/api/public/portal/${link.url.split('/portal/')[1]}`).expect(200)).body.data;
    expect(view.units[0]).toMatchObject({ unit: 'A-1', status: 'BOOKED', project: { name: 'Progress Park', progressPct: 40 } });
    expect(view.units[0].milestones[0].latest.note).toContain('5th floor');
  });
});

describe('migration 009', () => {
  it('gives existing members the matching new permissions once', async () => {
    const owner = await registerOwner(app, { businessName: 'Old Agency' });
    const m = await addActiveMember(app, owner);
    await BusinessMember.updateOne({ _id: m.memberId }, { $set: { permissions: ['properties:read', 'properties:update', 'rentals:manage'] } }).setOptions(raw);
    const { migrateStakeholders } = await import('../src/migrations/009-stakeholders');
    const mongoose = (await import('mongoose')).default;
    await mongoose.connection.collection('migrations').deleteMany({ name: '009-stakeholders' });
    await migrateStakeholders();
    const after = await BusinessMember.findById(m.memberId).setOptions(raw).lean();
    expect(after!.permissions).toEqual(expect.arrayContaining(['projects:read', 'units:book', 'maintenance:read', 'maintenance:manage']));
    expect(after!.permissions).not.toContain('projects:manage');
  });
});
