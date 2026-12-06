/**
 * Development seed: a demo father-and-son agency in Karachi with realistic data.
 *
 *   npm run seed            (refuses if the demo account already exists)
 *   npm run seed -- --reset (deletes the demo business and recreates it)
 *
 * Everything is created through the real services, so property IDs, matches,
 * activities and audit entries are produced exactly as in normal use.
 * Demo data lives only in its own business (marked "DEMO") and the script
 * refuses to run with NODE_ENV=production unless --force is given.
 */
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { env } from '../config/env';
import { Business } from '../models/Business';
import { BusinessMember } from '../models/BusinessMember';
import { User } from '../models/User';
import { resolvePermissions, ROLE_PRESETS, type PropertyType, type Role, type SizeUnit } from '@recrm/shared';
import { authService } from '../services/authService';
import { categoryService } from '../services/categoryService';
import { clientService } from '../services/clientService';
import { followUpService } from '../services/followUpService';
import { memberService } from '../services/memberService';
import { noteService } from '../services/noteService';
import { ownerService } from '../services/ownerService';
import { propertyService } from '../services/propertyService';
import { Match } from '../models/Match';
import { Property } from '../models/Property';
import { mediaService } from '../services/mediaService';
import { branchService } from '../services/branchService';
import { dealService } from '../services/dealService';
import { transactionService } from '../services/transactionService';
import { agreementService } from '../services/agreementService';
import { leaseService } from '../services/leaseService';
import { installmentService } from '../services/installmentService';
import { websiteService } from '../services/websiteService';
import { campaignService } from '../services/campaignService';
import { Client } from '../models/Client';
import { demoDocumentPdf, demoPropertyImage } from './demoImages';
import type { AuthContext } from '../types/context';
import { approvalService, taskService, taskTemplateService } from '../modules/work/service';
import { constructionService } from '../modules/construction';
import { portfolioService } from '../modules/portfolio';
import { associationService } from '../modules/association';
import { normalizePhone } from '../utils/phone';
import { projectService } from '../services/projectService';
import { partnerService } from '../services/partnerService';
import { maintenanceService } from '../services/maintenanceService';

/**
 * Demo sign-ins. The password is for local/demo environments only: set
 * DEMO_PASSWORD to choose your own before seeding a shared demo server.
 * `.test` addresses are reserved and can never receive real mail.
 */
export const DEMO = {
  ownerEmail: 'owner@demo.recrm.test',
  sonEmail: 'son@demo.recrm.test',
  managerEmail: 'manager@demo.recrm.test',
  agentEmail: 'agent@demo.recrm.test',
  accountantEmail: 'accounts@demo.recrm.test',
  viewerEmail: 'viewer@demo.recrm.test',
  password: process.env.DEMO_PASSWORD || 'Demo1234!',
  businessName: 'DEMO — Yousuf Estate & Builders',
};
const DEMO_EMAILS = [DEMO.ownerEmail, DEMO.sonEmail, DEMO.managerEmail, DEMO.agentEmail, DEMO.accountantEmail, DEMO.viewerEmail];

// Deterministic pseudo-random numbers so every seed run looks the same.
let state = 20261011;
const rand = () => ((state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
const between = (a: number, b: number) => Math.round(a + rand() * (b - a));
const roundTo = (n: number, step: number) => Math.round(n / step) * step;

const LOCATIONS = [
  { area: 'Gulshan', society: 'Gulshan-e-Iqbal', blocks: ['13-D', '10-A', '2', '7'], lat: 24.9204, lng: 67.0932, pricePerSqYd: 120_000 },
  { area: 'Defence', society: 'DHA Karachi', blocks: ['Phase 6', 'Phase 8', 'Phase 5'], lat: 24.8008, lng: 67.0645, pricePerSqYd: 420_000 },
  { area: 'Clifton', society: 'Clifton', blocks: ['Block 5', 'Block 9', 'Block 2'], lat: 24.8138, lng: 67.0300, pricePerSqYd: 380_000 },
  { area: 'North Nazimabad', society: 'North Nazimabad', blocks: ['Block H', 'Block L', 'Block A'], lat: 24.9420, lng: 67.0390, pricePerSqYd: 140_000 },
  { area: 'PECHS', society: 'PECHS', blocks: ['Block 2', 'Block 6'], lat: 24.8697, lng: 67.0627, pricePerSqYd: 260_000 },
  { area: 'Super Highway', society: 'Bahria Town Karachi', blocks: ['Precinct 10', 'Precinct 27', 'Precinct 1'], lat: 25.0560, lng: 67.3100, pricePerSqYd: 75_000 },
] as const;

const FIRST = ['Muhammad', 'Ahmed', 'Ali', 'Usman', 'Bilal', 'Faisal', 'Hassan', 'Imran', 'Kamran', 'Saad', 'Ayesha', 'Fatima', 'Sana', 'Hina', 'Zainab', 'Rabia'];
const LAST = ['Khan', 'Siddiqui', 'Qureshi', 'Sheikh', 'Malik', 'Butt', 'Raza', 'Hussain', 'Memon', 'Abbasi', 'Baig', 'Ansari'];
// Stored in E.164 like everything entered through the API (the seed bypasses request validation).
const phone = () => normalizePhone(`03${pick(['00', '01', '21', '33', '45', '12'])}${String(between(1_000_000, 9_999_999))}`)!;
const person = () => `${pick(FIRST)} ${pick(LAST)}`;

interface Spec {
  type: PropertyType;
  sizes: [number, SizeUnit][];
  rent?: boolean;
}
const PROPERTY_SPECS: Spec[] = [
  { type: 'RESIDENTIAL_PLOT', sizes: [[120, 'SQ_YARD'], [240, 'SQ_YARD'], [400, 'SQ_YARD'], [500, 'SQ_YARD']] },
  { type: 'HOUSE', sizes: [[120, 'SQ_YARD'], [200, 'SQ_YARD'], [300, 'SQ_YARD'], [500, 'SQ_YARD']] },
  { type: 'FLAT', sizes: [[1100, 'SQ_FT'], [1450, 'SQ_FT'], [1800, 'SQ_FT']] },
  { type: 'APARTMENT', sizes: [[1600, 'SQ_FT'], [2200, 'SQ_FT']] },
  { type: 'PORTION', sizes: [[240, 'SQ_YARD'], [400, 'SQ_YARD']] },
  { type: 'SHOP', sizes: [[200, 'SQ_FT'], [400, 'SQ_FT']] },
  { type: 'OFFICE', sizes: [[800, 'SQ_FT'], [1500, 'SQ_FT']] },
  { type: 'FLAT', sizes: [[1100, 'SQ_FT'], [1400, 'SQ_FT']], rent: true },
  { type: 'PORTION', sizes: [[240, 'SQ_YARD']], rent: true },
];

const sqyd = (size: number, unit: SizeUnit) => (unit === 'SQ_YARD' ? size : size / 9);

async function contextFor(email: string): Promise<AuthContext> {
  const user = await User.findOne({ email }).lean();
  const member = await BusinessMember.findOne({ businessId: user!.defaultBusinessId, userId: user!._id }).lean();
  return {
    userId: user!._id.toString(),
    businessId: member!.businessId.toString(),
    memberId: member!._id.toString(),
    sessionId: 'seed',
    role: member!.role as Role,
    permissions: resolvePermissions(member!.role as Role, member!.permissions),
    mustChangePassword: false,
  };
}

async function removeDemo(): Promise<void> {
  const owner = await User.findOne({ email: DEMO.ownerEmail }).lean();
  if (!owner?.defaultBusinessId) return;
  const businessId = owner.defaultBusinessId;
  const db = mongoose.connection.db!;
  for (const c of await db.collections()) await c.deleteMany({ businessId });
  await User.deleteMany({ email: { $in: DEMO_EMAILS } });
  await Business.deleteOne({ _id: businessId });
  await db.collection('counters').deleteMany({ _id: new RegExp(`^${businessId.toString()}:`) } as never);
}

export async function seed(opts: { reset?: boolean } = {}): Promise<Record<string, number>> {
  if (await User.exists({ email: DEMO.ownerEmail })) {
    if (!opts.reset) throw new Error('Demo data already exists. Run with --reset to recreate it.');
    await removeDemo();
  }
  const meta = { clientType: 'web' as const };
  await authService.register(
    { fullName: 'Muhammad Yousuf', email: DEMO.ownerEmail, password: DEMO.password, mobileNumber: '+923001234567', businessName: DEMO.businessName },
    meta,
  );
  const father = await contextFor(DEMO.ownerEmail);
  // The demo shows every module without a trial countdown.
  await Business.updateOne(
    { _id: father.businessId },
    { $set: { 'subscription.plan': 'ENTERPRISE', 'subscription.status': 'ACTIVE', 'subscription.cycle': 'ANNUAL', 'subscription.currentPeriodEnd': new Date(Date.now() + 365 * 86_400_000) } },
  );
  // One account per access level the manuals describe (all are MEMBERs with a permission template).
  const team = [
    { fullName: 'Ahmed Yousuf', email: DEMO.sonEmail, mobileNumber: '+923217654321', permissions: ROLE_PRESETS.MEMBER },
    { fullName: 'Sara Khan', email: DEMO.managerEmail, mobileNumber: '+923001234563', permissions: ROLE_PRESETS.MANAGER },
    { fullName: 'Bilal Ahmed', email: DEMO.agentEmail, mobileNumber: '+923331234560', permissions: ROLE_PRESETS.AGENT },
    { fullName: 'Nadia Shah', email: DEMO.accountantEmail, mobileNumber: '+923451234561', permissions: ROLE_PRESETS.ACCOUNTANT },
    { fullName: 'Junaid Iqbal', email: DEMO.viewerEmail, mobileNumber: '+923121234562', permissions: ROLE_PRESETS.VIEWER },
  ];
  for (const m of team) {
    await memberService.create(father, { fullName: m.fullName, email: m.email, mobileNumber: m.mobileNumber, temporaryPassword: DEMO.password, permissions: [...m.permissions] }, {});
  }
  await User.updateMany({ email: { $in: team.map((m) => m.email) } }, { $set: { mustChangePassword: false } });
  const son = await contextFor(DEMO.sonEmail);
  const agent = await contextFor(DEMO.agentEmail);
  const users = [father, son, agent];

  // Owners
  const owners = [];
  for (let i = 0; i < 10; i++) {
    const loc = pick(LOCATIONS);
    owners.push(await ownerService.create(pick(users), { fullName: person(), mobileNumber: phone(), address: `House ${between(1, 300)}, ${pick(loc.blocks)}, ${loc.society}, Karachi` }));
  }

  // Properties
  const properties = [];
  for (let i = 0; i < 30; i++) {
    const spec = PROPERTY_SPECS[i % PROPERTY_SPECS.length];
    const loc = spec.type === 'OFFICE' || spec.type === 'SHOP' ? pick([LOCATIONS[1], LOCATIONS[2], LOCATIONS[4]]) : pick(LOCATIONS);
    const [size, unit] = pick(spec.sizes);
    // Rough Karachi price-per-yard multipliers by type (built houses above land value; flats/portions below).
    const builtFactor = ({ RESIDENTIAL_PLOT: 1, HOUSE: 1.4, FLAT: 0.55, APARTMENT: 0.65, PORTION: 0.4, SHOP: 1.1, OFFICE: 0.8, COMMERCIAL: 1, OTHER: 1 } as Record<string, number>)[spec.type] ?? 1;
    const sale = roundTo(sqyd(size, unit) * loc.pricePerSqYd * builtFactor * (0.9 + rand() * 0.25), 100_000);
    const asking = spec.rent ? roundTo(sale * 0.004, 5_000) : sale;
    const residential = ['HOUSE', 'FLAT', 'APARTMENT', 'PORTION'].includes(spec.type);
    properties.push(
      await propertyService.create(pick(users), {
        propertyType: spec.type,
        listingPurpose: spec.rent ? 'RENT' : 'SALE',
        area: loc.area,
        society: loc.society,
        block: pick(loc.blocks),
        plotNumber: String(between(1, 450)),
        city: 'Karachi',
        size,
        sizeUnit: unit,
        askingPrice: asking,
        minimumPrice: rand() < 0.6 ? roundTo(asking * 0.95, spec.rent ? 1_000 : 50_000) : undefined,
        negotiable: rand() < 0.7,
        ownerId: pick(owners)._id.toString(),
        latitude: +(loc.lat + (rand() - 0.5) * 0.02).toFixed(6),
        longitude: +(loc.lng + (rand() - 0.5) * 0.02).toFixed(6),
        bedrooms: residential ? between(2, 5) : undefined,
        bathrooms: residential ? between(2, 5) : undefined,
        description: `${spec.type === 'RESIDENTIAL_PLOT' ? 'West-open plot' : 'Well-maintained property'} in ${loc.society}, close to main road, schools and markets.`,
      }),
    );
  }

  // Clients, built around existing stock so the matching engine has real work to do.
  const categories = await categoryService.list(father);
  const catByKey = new Map(categories.map((c) => [c.key, c._id.toString()]));
  const typeCategory: Partial<Record<PropertyType, string>> = {
    RESIDENTIAL_PLOT: 'PLOT_BUYER', HOUSE: 'HOUSE_BUYER', FLAT: 'FLAT_BUYER', APARTMENT: 'FLAT_BUYER', PORTION: 'PORTION_BUYER',
    SHOP: 'COMMERCIAL_CLIENT', OFFICE: 'COMMERCIAL_CLIENT',
  };
  const clients = [];
  for (let i = 0; i < 20; i++) {
    const target = properties[(i * 7) % properties.length];
    const rental = target.listingPurpose === 'RENT';
    const near = rand() < 0.75; // most clients want something close to an existing listing
    const budgetMid = target.askingPrice * (near ? 1 + (rand() - 0.3) * 0.2 : 0.5 + rand());
    const step = rental ? 5_000 : 100_000;
    clients.push(
      await clientService.create(pick(users), {
        fullName: person(),
        mobileNumber: phone(),
        email: rand() < 0.4 ? `client${i + 1}@example.com` : undefined,
        categoryId: catByKey.get(rental ? 'RENTAL_CLIENT' : i % 9 === 0 ? 'INVESTOR' : typeCategory[target.propertyType] ?? 'PLOT_BUYER') ?? undefined,
        priority: pick(['LOW', 'MEDIUM', 'MEDIUM', 'HIGH', 'URGENT'] as const),
        source: pick(['WALK_IN', 'PHONE', 'REFERRAL', 'WHATSAPP', 'WHATSAPP', 'PORTAL', 'SOCIAL_MEDIA'] as const),
        assignedTo: pick(users).userId,
        requirements: [
          {
            isPrimary: true,
            purpose: rental ? 'RENTAL' : 'PURCHASE',
            propertyTypes: [target.propertyType],
            societies: near ? [target.society!] : [pick(LOCATIONS).society],
            minSize: Math.round(target.size * 0.8),
            maxSize: Math.round(target.size * 1.2),
            sizeUnit: target.sizeUnit,
            minBudget: roundTo(budgetMid * 0.8, step),
            maxBudget: roundTo(budgetMid * 1.1, step),
          },
        ],
      }),
    );
  }

  // Follow-ups across yesterday, today and the coming week.
  const types = ['CALL', 'MEETING', 'WHATSAPP', 'PROPERTY_VISIT', 'GENERAL', 'CALL'] as const;
  for (let i = 0; i < 20; i++) {
    const client = clients[i % clients.length];
    const dayOffset = between(-2, 6);
    const due = new Date();
    due.setDate(due.getDate() + dayOffset);
    due.setHours(between(10, 19), pick([0, 15, 30, 45]), 0, 0);
    const f = await followUpService.create(pick(users), {
      clientId: client._id.toString(),
      propertyId: rand() < 0.6 ? pick(properties)._id.toString() : undefined,
      type: pick(types),
      dueAt: due,
      priority: pick(['LOW', 'MEDIUM', 'HIGH'] as const),
      notes: pick(['Discuss final price', 'Share location and photos', 'Arrange site visit with owner', 'Confirm token amount', 'Send documents list']),
      assignedTo: pick(users).userId,
      reminderAt: dayOffset < 0 ? null : undefined,
    });
    if (dayOffset < -1 && rand() < 0.5) await followUpService.complete(father, f._id.toString(), 'Client interested, visit planned');
  }
  // A few follow-ups already done today, so team performance has something to show.
  for (const [i, who] of [son, agent, agent].entries()) {
    const due = new Date(Date.now() - (i + 1) * 3_600_000);
    const f = await followUpService.create(who, { clientId: clients[10 + i]._id.toString(), type: pick(types), dueAt: due, priority: 'MEDIUM', assignedTo: who.userId, reminderAt: null });
    await followUpService.complete(who, f._id.toString(), pick(['Shared location, visit on Saturday', 'Client wants a lower price', 'Owner agreed to meet']));
  }

  // Lead outcomes for the conversion report: some won, some lost, one on hold.
  for (const [i, status] of (['CLOSED_WON', 'CLOSED_WON', 'CLOSED_WON', 'CLOSED_LOST', 'CLOSED_LOST', 'ON_HOLD'] as const).entries()) {
    await clientService.update(father, clients[14 + i]._id.toString(), { status });
  }

  // Listings nobody has re-confirmed with the owner for a while ("needs verification").
  for (const [i, p] of properties.filter((x) => x.status === 'AVAILABLE').slice(20, 27).entries()) {
    await Property.updateOne({ businessId: father.businessId, _id: p._id }, { $set: { lastVerifiedAt: new Date(Date.now() - (35 + i * 9) * 86_400_000) } });
  }

  // Labelled demo illustrations through the real upload pipeline (compression, thumbnails, cover).
  for (const [i, p] of properties.entries()) {
    const buffer = await demoPropertyImage(p.propertyType, p.propertyId, i);
    await mediaService.uploadPropertyMedia(pick(users), p._id.toString(), [{ originalname: `${p.propertyId}-demo.jpg`, buffer, size: buffer.length }]);
  }

  // A few clearly labelled sample documents so the document screens aren't empty in a demo.
  const docs: [string, string, 'property' | 'client' | 'owner', string, 'REGISTRATION' | 'OWNERSHIP' | 'AGREEMENT' | 'PROPERTY_DOCUMENT'][] = [
    ['Sale deed (copy)', 'Registration', 'property', properties[0]._id.toString(), 'REGISTRATION'],
    ['Site plan', 'Property document', 'property', properties[0]._id.toString(), 'PROPERTY_DOCUMENT'],
    ['Allotment letter', 'Ownership', 'property', properties[5]._id.toString(), 'OWNERSHIP'],
    ['Token receipt', 'Agreement', 'client', clients[0]._id.toString(), 'AGREEMENT'],
    ['Transfer documents checklist', 'Ownership', 'owner', owners[0]._id.toString(), 'OWNERSHIP'],
  ];
  for (const [title, subject, entityType, entityId, category] of docs) {
    const buffer = await demoDocumentPdf(title, subject);
    await mediaService.uploadDocument(father, { entityType, entityId, category, fileName: `${title}.pdf` }, { originalname: `${title}.pdf`, buffer, size: buffer.length });
  }

  for (const c of clients.slice(0, 6)) {
    await noteService.create(pick(users), { entityType: 'client', entityId: c._id.toString(), content: pick(['Prefers corner / west-open.', 'Needs bank financing.', 'Overseas, decision through brother.', 'Ready buyer, cash payment.']) });
  }
  // A couple of realistic status changes.
  await propertyService.changeStatus(father, properties[3]._id.toString(), 'RESERVED', 'Token received');
  await propertyService.changeStatus(son, properties[11]._id.toString(), 'SOLD');

  // A second office, so the branch switcher has something to show: a few listings and buyers move there.
  const clifton = await branchService.create(father, { name: 'Clifton Office', nameUr: 'کلفٹن آفس', code: 'CLF', address: 'Block 5, Clifton, Karachi' });
  for (const p of properties.filter((x) => x.society === 'Clifton' || x.society === 'DHA Karachi').slice(0, 6)) {
    await propertyService.update(father, p._id.toString(), { branchId: String(clifton._id) });
  }
  for (const c of clients.slice(16, 20)) await clientService.update(father, c._id.toString(), { branchId: String(clifton._id) });

  // Deals through the pipeline, with commission received and agent payouts (main branch).
  const mainProps = properties.filter((p) => !['Clifton', 'DHA Karachi'].includes(String(p.society)));
  const day = (n: number) => new Date(Date.now() - n * 86_400_000);
  const dealSpecs: { c: number; p: number; stage: 'INQUIRY' | 'SITE_VISIT' | 'OFFER' | 'TOKEN' | 'AGREEMENT' | 'CLOSED_WON'; split: [AuthContext, number][]; paid?: [ 'BUYER' | 'SELLER', number, number ][] }[] = [
    { c: 0, p: 0, stage: 'CLOSED_WON', split: [[father, 60], [son, 40]], paid: [['BUYER', 1, 40], ['SELLER', 1, 25]] },
    { c: 1, p: 1, stage: 'AGREEMENT', split: [[son, 100]], paid: [['BUYER', 0.5, 6]] },
    { c: 2, p: 2, stage: 'TOKEN', split: [[agent, 70], [father, 30]] },
    { c: 3, p: 3, stage: 'OFFER', split: [[agent, 100]] },
    { c: 4, p: 4, stage: 'SITE_VISIT', split: [[father, 100]] },
    { c: 5, p: 5, stage: 'INQUIRY', split: [[son, 100]] },
  ];
  for (const s of dealSpecs) {
    const p = mainProps[s.p];
    const price = Math.round((p.askingPrice * 0.97) / 100_000) * 100_000;
    const deal = await dealService.create(s.split[0][0], {
      clientId: clients[s.c]._id.toString(), propertyId: p._id.toString(), title: `${p.propertyId} · ${clients[s.c].fullName}`,
      agreedPrice: price, ...(s.stage === 'CLOSED_WON' ? { finalPrice: price } : {}),
      agents: s.split.map(([u, pct]) => ({ userId: u.userId, sharePct: pct })),
    });
    for (const st of ['SITE_VISIT', 'OFFER', 'TOKEN', 'AGREEMENT', 'TRANSFER', 'CLOSED_WON'] as const) {
      await dealService.changeStage(father, deal._id.toString(), st, {});
      if (st === s.stage) break;
    }
    for (const [side, pct, daysAgo] of s.paid ?? []) {
      await dealService.addPayment(father, deal._id.toString(), { side, amount: Math.round((price * pct) / 100), date: day(daysAgo), method: side === 'BUYER' ? 'BANK_TRANSFER' : 'CASH' });
    }
    if (s.stage === 'CLOSED_WON') await dealService.addPayout(father, deal._id.toString(), { userId: son.userId, amount: Math.round((price * 0.8) / 100), status: 'PAID', date: day(20) });
  }

  // Office expenses for the last three months (commission income above was created from the deal payments).
  const cats = new Map((await transactionService.categories(father)).map((c) => [c.key, String(c._id)]));
  const expenses: [string, number, number, string][] = [
    ['OFFICE_RENT', 85_000, 62, 'Office rent'], ['OFFICE_RENT', 85_000, 32, 'Office rent'], ['OFFICE_RENT', 85_000, 2, 'Office rent'],
    ['UTILITIES', 18_400, 55, 'K-Electric bill'], ['UTILITIES', 21_250, 25, 'K-Electric bill'],
    ['MARKETING', 35_000, 40, 'Zameen.com featured listings'], ['MARKETING', 12_000, 10, 'Facebook ads'],
    ['FUEL_TRAVEL', 9_500, 15, 'Site visits fuel'], ['SALARIES', 60_000, 30, 'Office assistant salary'],
  ];
  for (const [key, amount, daysAgo, description] of expenses) {
    await transactionService.create(father, { type: 'EXPENSE', categoryId: cats.get(key)!, amount, date: day(daysAgo), method: key === 'SALARIES' ? 'BANK_TRANSFER' : 'CASH', description });
  }
  await transactionService.create(father, { type: 'INCOME', categoryId: cats.get('CONSULTANCY')!, amount: 25_000, date: day(18), method: 'CASH', description: 'Valuation advice, DHA Phase 6 plot' });

  // Agreements: a sale agreement for the won deal (sent for signature), a signed English tenancy
  // ending in 45 days (renewal follow-ups at 30 and 7 days) and an Urdu token receipt draft.
  const won = (await dealService.list(father, { stage: 'CLOSED_WON', page: 1, limit: 1 })).items[0];
  const saleProp = mainProps[0];
  const sale = await agreementService.create(father, {
    kind: 'SALE', language: 'en', title: `Sale of ${saleProp.propertyId}`, dealId: won ? String(won._id) : null, clientId: clients[0]._id.toString(),
    propertyId: saleProp._id.toString(), ownerId: saleProp.ownerId ? String(saleProp.ownerId) : null, amount: won?.finalPrice ?? saleProp.askingPrice,
    tokenAmount: Math.round((won?.finalPrice ?? saleProp.askingPrice) * 0.1), endDate: day(-20), witness1: 'Bilal Ahmed', witness2: 'Usman Tariq',
  });
  await agreementService.changeStatus(father, String(sale._id), { status: 'SENT', note: 'Sent to both parties on WhatsApp' });
  const rentProp = properties.find((p) => p.listingPurpose === 'RENT') ?? mainProps[1];
  const tenant = clients.find((c) => c.purchaseOrRental === 'RENTAL') ?? clients[1];
  const rent = await agreementService.create(father, {
    kind: 'RENT', language: 'en', title: `Tenancy ${rentProp.propertyId}`, clientId: tenant._id.toString(), propertyId: rentProp._id.toString(),
    ownerId: rentProp.ownerId ? String(rentProp.ownerId) : null, monthlyRent: rentProp.askingPrice, securityDeposit: rentProp.askingPrice * 2,
    startDate: day(320), endDate: day(-45), witness1: 'Hamza Ali',
  });
  await agreementService.changeStatus(father, String(rent._id), { status: 'SIGNED', note: 'Signed at the office' });
  // Rentals: the signed tenancy as a managed lease with most rent collected, and a second lease with arrears.
  const lease = await leaseService.create(father, {
    propertyId: rentProp._id.toString(), tenantId: tenant._id.toString(), agreementId: String(rent._id), startDate: day(320), endDate: day(-45),
    monthlyRent: rentProp.askingPrice, dueDay: 5, escalationPct: 10, graceDays: 5, lateFeeType: 'FIXED', lateFeeValue: 2_000,
    securityDeposit: rentProp.askingPrice * 2, managementFeePct: 5,
  });
  for (let m = 9; m >= 1; m--) {
    await leaseService.recordPayment(father, String(lease._id), { date: day(m * 30 + 5), amount: rentProp.askingPrice, method: m % 2 ? 'BANK_TRANSFER' : 'CASH' });
  }
  const otherRent = properties.find((p) => p.listingPurpose === 'RENT' && String(p._id) !== String(rentProp._id) && p.status === 'AVAILABLE');
  const otherTenant = clients.find((c) => c.purchaseOrRental === 'RENTAL' && String(c._id) !== String(tenant._id));
  if (otherRent && otherTenant) {
    const l2 = await leaseService.create(son, {
      propertyId: otherRent._id.toString(), tenantId: otherTenant._id.toString(), startDate: day(100), endDate: day(-265),
      monthlyRent: otherRent.askingPrice, dueDay: 1, graceDays: 3, lateFeeType: 'PERCENT', lateFeeValue: 5, securityDeposit: otherRent.askingPrice * 2,
    });
    await leaseService.recordPayment(son, String(l2._id), { date: day(95), amount: otherRent.askingPrice, method: 'JAZZCASH' });
  }
  // Installments: a plot sold on a payment plan (booking and down payment received, two installments paid, one late).
  const plan = await installmentService.create(father, {
    clientId: clients[3]._id.toString(), propertyId: mainProps[3] ? mainProps[3]._id.toString() : null, title: 'Plot on 12 monthly installments',
    totalAmount: 12_000_000, bookingAmount: 1_000_000, downPayment: 2_000_000, frequency: 'MONTHLY', count: 12, startDate: day(100), graceDays: 5,
  });
  for (const [n, amount] of [[130, 1_000_000], [125, 2_000_000], [95, 750_000], [62, 750_000]] as const) {
    await installmentService.recordPayment(father, String(plan._id), { date: day(n), amount, method: n % 2 ? 'BANK_TRANSFER' : 'CHEQUE' });
  }
  await agreementService.create(son, {
    kind: 'TOKEN_RECEIPT', language: 'ur', clientId: clients[2]._id.toString(), propertyId: mainProps[2]._id.toString(),
    ownerId: mainProps[2].ownerId ? String(mainProps[2].ownerId) : null, amount: mainProps[2].askingPrice, tokenAmount: 500_000, endDate: day(-30),
  });

  // Marketing: the agency website with published listings, two campaigns and a website inquiry.
  await websiteService.updateSettings(father, {
    enabled: true, slug: 'yousuf-estate-demo', tagline: 'Plots, homes and rentals across Karachi since 1998',
    about: 'A family-run estate agency in Gulshan-e-Iqbal. Every listing is checked with the owner before it goes online.', whatsapp: '+923001234567', phone: '+923001234567', showAgents: true,
  });
  const live = properties.filter((p) => p.status === 'AVAILABLE').slice(0, 10);
  for (const p of live) await websiteService.publish(father, String(p._id), { published: true });
  // The demo agent handles half of the published listings (agent landing page on the site).
  await Property.updateMany({ businessId: father.businessId, _id: { $in: live.filter((_, i) => i % 2 === 0).map((p) => p._id) } }, { $addToSet: { agentIds: agent.userId } });
  const fb = await campaignService.create(father, { name: 'Facebook — Gulshan plots', channel: 'FACEBOOK', budget: 60_000, spend: 42_000, startDate: day(60) });
  await campaignService.create(father, { name: 'Zameen premium listing', channel: 'PORTAL', budget: 25_000, spend: 25_000, startDate: day(90) });
  await Client.updateMany({ businessId: father.businessId, _id: { $in: clients.slice(0, 5).map((c) => c._id) } }, { $set: { campaignId: fb._id, campaign: fb.name } });
  await websiteService.inquire('yousuf-estate-demo', { name: 'Faraz Siddiqui', phone: '03451239876', message: 'Is this plot still available? I can visit on Saturday.', propertyId: String(live[0]._id), campaign: fb.code });

  // ── Builders & developers: a project with inventory, bookings, a channel partner and progress ──
  const project = await projectService.create(father, {
    name: 'Yousuf Residencia', type: 'HOUSING_SOCIETY', status: 'UNDER_CONSTRUCTION', city: 'Karachi', address: 'Scheme 33, Gulzar-e-Hijri',
    description: 'Gated community with 120 and 240 sq yd plots, a park on every block and underground electricity.',
    launchDate: day(200), possessionDate: day(-540), amenities: ['Gated', 'Mosque', 'Park', 'Underground electricity', 'School'],
    published: true, slug: 'yousuf-residencia', holdHours: 48, partnerCommissionPct: 2, partnerSlabs: [{ minBookings: 5, pct: 2.5 }], leadProtectionDays: 60,
    escrow: { bankName: 'Meezan Bank', accountTitle: 'Yousuf Residencia Escrow', accountNumber: '01020304050607' },
  });
  const pid = String(project._id);
  const { project: priced } = await projectService.setPriceList(father, pid, {
    unitTypes: [
      { name: '120 sq yd plot', category: 'PLOT', size: 120, sizeUnit: 'SQ_YARD', basePrice: 6_500_000 },
      { name: '240 sq yd plot', category: 'PLOT', size: 240, sizeUnit: 'SQ_YARD', basePrice: 12_000_000 },
    ],
    premiums: [{ name: 'Corner', kind: 'PERCENT', value: 10 }, { name: 'Park facing', kind: 'PERCENT', value: 7.5 }],
    paymentPlans: [{ name: '3 years, quarterly', downPct: 25, possessionPct: 10, months: 36, everyMonths: 3 }, { name: '2 years, monthly', downPct: 30, possessionPct: 0, months: 24, everyMonths: 1 }],
  });
  await projectService.generateUnits(father, pid, { block: 'A', from: 1, to: 40, unitTypeId: priced.unitTypes[0]._id });
  await projectService.generateUnits(father, pid, { block: 'B', from: 1, to: 24, unitTypeId: priced.unitTypes[1]._id });
  await projectService.upsertApproval(father, pid, { authority: 'KDA', type: 'NOC', status: 'APPROVED', referenceNo: 'KDA/NOC/2025/1187', issuedAt: day(400) });
  await projectService.upsertApproval(father, pid, { authority: 'KDA', type: 'LAYOUT_PLAN', status: 'APPROVED', referenceNo: 'KDA/LP/2025/0412', issuedAt: day(380) });
  await projectService.upsertApproval(father, pid, { authority: 'EPA', type: 'ENVIRONMENT', status: 'APPLIED' });
  for (const [title, pct, note] of [['Land development', 100, 'Levelling and boundary wall completed'], ['Roads', 70, 'Main boulevard carpeted; block A streets in progress'], ['Electricity & water', 35, 'Grid station foundation laid']] as const) {
    const withM = await projectService.upsertMilestone(father, pid, { title });
    const m = withM.milestones[withM.milestones.length - 1];
    await projectService.addProgress(father, pid, m._id, { note, progressPct: pct });
  }
  const units = (await projectService.listUnits(father, pid, { page: 1, limit: 100 })).items;
  await projectService.updateUnit(father, String(units[0]._id), { premiumIds: [priced.premiums[0]._id] });
  const partner = await partnerService.create(father, { name: 'Imran Qureshi', firmName: 'Qureshi Estate', mobileNumber: '03331112244', city: 'Karachi' });
  const quarterly = priced.paymentPlans[0]._id;
  await projectService.book(father, String(units[0]._id), { clientId: clients[2]._id.toString(), bookingAmount: 500_000, paymentPlanId: quarterly, startDate: day(90) });
  await partnerService.registerLead(father, String(partner._id), { projectId: pid, name: clients[4].fullName, mobileNumber: clients[4].mobileNumber });
  await projectService.book(father, String(units[1]._id), { clientId: clients[4]._id.toString(), bookingAmount: 500_000, paymentPlanId: quarterly, startDate: day(60) });
  await projectService.book(father, String(units[41]._id), { clientId: clients[6]._id.toString(), bookingAmount: 1_000_000, paymentPlanId: priced.paymentPlans[1]._id, startDate: day(30) });
  await projectService.hold(father, String(units[2]._id), { clientId: clients[7]._id.toString(), note: 'Visiting with family on Sunday' });
  await projectService.allot(father, String(units[0]._id), {});
  await partnerService.registerLead(father, String(partner._id), { projectId: pid, name: 'Walk-in buyer (Qureshi)', mobileNumber: '03001239999' });

  // ── Property management: vendors and repair requests ──
  const plumber = await maintenanceService.createVendor(father, { name: 'Usman Plumbing Works', mobileNumber: '03211234455', trades: ['PLUMBING', 'GAS'], city: 'Karachi' });
  await maintenanceService.createVendor(father, { name: 'Bright Electric', mobileNumber: '03451234455', trades: ['ELECTRICAL', 'AIR_CONDITIONING'], city: 'Karachi' });
  const leak = await maintenanceService.create(father, { leaseId: String(lease._id), title: 'Bathroom tap leaking', category: 'PLUMBING', priority: 'HIGH', reportedBy: 'TENANT', reporterName: tenant.fullName, vendorId: String(plumber._id), chargeTo: 'OWNER' });
  await maintenanceService.close(father, String(leak._id), { actualCost: 3_500, chargeTo: 'OWNER', vendorRating: 5, note: 'Tap washer replaced' });
  await maintenanceService.create(father, { leaseId: String(lease._id), title: 'AC not cooling in bedroom', category: 'AIR_CONDITIONING', priority: 'NORMAL', reportedBy: 'TENANT', reporterName: tenant.fullName });

  // ── v3.1 operating modules: tasks, approvals, construction, portfolio, association ──
  const manager = await contextFor(DEMO.managerEmail);
  await taskService.create(father, { title: 'Call Bilal Ahmed about the DHA visit', priority: 'HIGH', dueAt: day(1), assigneeId: agent.userId, link: { type: 'client', id: clients[0]._id.toString(), label: clients[0].fullName } });
  await taskService.create(father, { title: 'Send the Clifton brochure', priority: 'MEDIUM', dueAt: day(-1), assigneeId: agent.userId });
  await taskService.create(father, { title: 'Collect token cheque for plot A-12', priority: 'URGENT', dueAt: day(0), assigneeId: father.userId });
  await taskService.create(father, { title: 'Prepare monthly commission statement', priority: 'MEDIUM', dueAt: day(-3), assigneeId: manager.userId });
  await taskService.create(father, { title: 'Renew lease with the tenant', priority: 'LOW', dueAt: day(-12), assigneeId: son.userId });
  await taskTemplateService.save(father, null, { name: 'New booking', description: 'Steps after a unit is booked', steps: [
    { title: 'Issue token receipt', offsetDays: 0, priority: 'HIGH' }, { title: 'Collect CNIC copies', offsetDays: 1, priority: 'MEDIUM' },
    { title: 'Send allotment letter', offsetDays: 7, priority: 'MEDIUM' }, { title: 'Welcome call', offsetDays: 2, priority: 'LOW' },
  ] });
  await approvalService.savePolicies(father, [
    { kind: 'DISCOUNT', minAmount: 1_000_000, requiredApprovals: 2 }, { kind: 'DISCOUNT', minAmount: 0, requiredApprovals: 1 },
    { kind: 'REFUND', minAmount: 0, requiredApprovals: 2 }, { kind: 'EXPENSE', minAmount: 200_000, requiredApprovals: 1 },
  ]);
  await approvalService.request(agent, { kind: 'DISCOUNT', title: '3% discount for ' + clients[0].fullName, amount: 1_350_000, description: 'Buyer pays in full within 30 days.' });
  await approvalService.request(agent, { kind: 'EXPENSE', title: 'Newspaper advertisement, Sunday edition', amount: 260_000 });
  const small = await approvalService.request(agent, { kind: 'DISCOUNT', title: 'Small discount on 120 yd plot', amount: 150_000 });
  await approvalService.decide(father, String(small._id), 'APPROVED', 'Fine for a cash buyer');

  const builder = await constructionService.saveContractor(father, null, { name: 'Ali Builders', companyName: 'Ali Builders & Co.', trades: ['CIVIL', 'STRUCTURE'], mobileNumber: '03001239876' } as never);
  const iso = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  for (const [n, work, labour, weather, pct, issues] of [
    [0, 'Road base and kerb stones on Street 4', 46, 'CLEAR', 38, 'Bitumen delivery delayed by one day'],
    [1, 'Underground electricity ducts laid on Street 3', 44, 'HEAT', 36, null],
    [2, 'Boundary wall section C plastered', 39, 'CLOUDY', 35, null],
  ] as [number, string, number, string, number, string | null][]) {
    await constructionService.createReport(father, { projectId: pid, date: new Date(iso(n)), workDone: work, labourCount: labour, weather, progressPct: pct, issues, contractorIds: [String(builder._id)] } as never);
  }
  const co = await constructionService.createChangeOrder(father, { projectId: pid, title: 'Wider main gate with guard room', reason: 'Residents asked for a guard room at the entrance', costImpact: 850_000, timeImpactDays: 6, contractorId: String(builder._id) });
  await constructionService.submitChangeOrder(father, String(co._id));
  await constructionService.createChangeOrder(father, { projectId: pid, title: 'Extra street lights on the park side', costImpact: 180_000, timeImpactDays: 2 });

  const shop = await portfolioService.save(father, null, { name: 'DHA Phase 6, shop 12', acquisitionDate: day(400), acquisitionCost: 54_000_000, capitalCosts: 1_500_000 } as never);
  await portfolioService.addValuation(father, String(shop._id), { date: day(10), value: 66_000_000, source: 'Agent estimate' });
  await portfolioService.addEntry(father, String(shop._id), { type: 'INCOME', category: 'Rent', amount: 5_500_000, date: day(30) });
  await portfolioService.addEntry(father, String(shop._id), { type: 'EXPENSE', category: 'Maintenance', amount: 450_000, date: day(20) });
  const flat = await portfolioService.save(father, null, { name: 'Clifton Block 5, 3-bed flat', acquisitionDate: day(900), acquisitionCost: 31_000_000, ownershipPct: 60, partners: [{ name: 'Kamran Sheikh', sharePct: 40 }] } as never);
  await portfolioService.addValuation(father, String(flat._id), { date: day(15), value: 42_000_000, source: 'Bank valuation' });
  await portfolioService.addEntry(father, String(flat._id), { type: 'INCOME', category: 'Rent', amount: 2_100_000, date: day(25) });

  await associationService.saveSettings(father, { categories: [{ key: 'DEALER', name: 'Dealer', annualFee: 12_000 }, { key: 'BUILDER', name: 'Builder', annualFee: 30_000 }], memberNoPrefix: 'KEAA', publicApplications: true });
  const members = [];
  for (const [name, firm, cat, mobile] of [['Tariq Aziz', 'Aziz Properties', 'DEALER', '03001110001'], ['Farah Rizvi', 'Rizvi Realty', 'DEALER', '03001110002'], ['Khurram Hussain', 'KH Builders', 'BUILDER', '03001110003'], ['Usman Qureshi', 'Qureshi Estate', 'DEALER', '03001110004']]) {
    members.push(await associationService.create(father, { name, firmName: firm, category: cat, mobileNumber: mobile, city: 'Karachi' } as never));
  }
  for (const m of members.slice(0, 3)) await associationService.activate(father, String(m._id));
  const paid = await associationService.get(father, String(members[0]._id));
  const due = (paid as { dues?: { _id: unknown }[] }).dues?.[0];
  if (due) await associationService.payDues(father, String(due._id), { reference: 'RCPT-1042' });
  await associationService.saveEvent(father, null, { title: 'General body meeting', startsAt: day(-8), venue: 'Karachi Gymkhana', capacity: 200 } as never);
  await associationService.createComplaint(father, { complainantName: 'Tariq Aziz', againstName: 'Unregistered dealer', subject: 'Fake listing using a member name', description: 'A plot was advertised with our firm name and an unknown phone number.' });

  return {
    users: 1 + team.length,
    owners: owners.length,
    properties: properties.length,
    clients: clients.length,
    followUps: 20,
    deals: 6,
    transactions: expenses.length + 1,
    agreements: 3,
    matches: await Match.countDocuments({ businessId: father.businessId }),
    projects: 1,
    projectUnits: units.length,
  };
}

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    if (env.NODE_ENV === 'production' && !args.includes('--force')) {
      throw new Error('Refusing to seed demo data with NODE_ENV=production (use --force if you really mean it).');
    }
    await connectDatabase();
    const counts = await seed({ reset: args.includes('--reset') });
    console.log('Demo data created:', counts);
    console.log(`Sign in as ${DEMO.ownerEmail} (owner), ${DEMO.sonEmail} (member), ${DEMO.managerEmail} (manager), ${DEMO.agentEmail} (agent), ${DEMO.accountantEmail} (accountant) or ${DEMO.viewerEmail} (read-only)`);
    console.log(process.env.DEMO_PASSWORD ? 'Password: the DEMO_PASSWORD you set.' : `Password: ${DEMO.password} (demo only — set DEMO_PASSWORD for shared demo servers)`);
    await disconnectDatabase();
  })().catch(async (err) => {
    console.error(err instanceof Error ? err.message : err);
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  });
}
