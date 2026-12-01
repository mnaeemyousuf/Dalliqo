import { FEATURE_FLAGS as FF } from '@recrm/shared';
import { flagService } from '../platform/flagService';
import { createHash, randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { DEFAULT_LEAD_PROTECTION_DAYS, ERROR_CODES, SOLD_UNIT_STATUSES, approvalStanding, type PartnerStatus } from '@recrm/shared';
import { env } from '../config/env';
import { Business, type BusinessDoc } from '../models/Business';
import { ChannelPartner, PartnerLead, type ChannelPartnerDoc } from '../models/ChannelPartner';
import { nextSequence } from '../models/Counter';
import { Project, type ProjectDoc } from '../models/Project';
import { ProjectUnit } from '../models/ProjectUnit';
import { createTenantRepository, type Filter } from '../repositories/tenantRepository';
import type { AuthContext, TenantContext } from '../types/context';
import { AppError, badRequest, conflict, notFound } from '../utils/AppError';
import { normalizePhone } from '../utils/phone';
import { escapeRegex, normalizeCurrency, searchBlob } from '../utils/text';
import { activityService } from './activityService';
import { auditService } from './auditService';
import { clientService } from './clientService';
import { systemAuth } from './leadIntakeService';
import { notificationService } from './notificationService';
import { tenantService } from './tenantService';

export const partnerRepository = createTenantRepository<ChannelPartnerDoc>(ChannelPartner, ERROR_CODES.NOT_FOUND);

const DAY = 86_400_000;
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const phoneOf = (v: string) => normalizePhone(v) ?? v.trim();

export interface PartnerInput {
  name: string;
  firmName?: string | null;
  mobileNumber: string;
  email?: string | null;
  city?: string | null;
  registrationNo?: string | null;
  status?: PartnerStatus;
  commissionPct?: number | null;
  projectIds?: string[];
  notes?: string | null;
}

export interface LeadRegistration {
  projectId: string;
  name: string;
  mobileNumber: string;
  notes?: string | null;
}

/** Registers a buyer for a partner. Refused while another partner's registration is protected. */
async function register(ctx: TenantContext, partner: ChannelPartnerDoc, input: LeadRegistration) {
  if (partner.status !== 'ACTIVE') throw badRequest(ERROR_CODES.FORBIDDEN, 'This partner is suspended');
  const project = await Project.findOne({ businessId: ctx.businessId, _id: input.projectId, deletedAt: null }).select('name leadProtectionDays').lean<ProjectDoc>();
  if (!project) throw notFound(ERROR_CODES.NOT_FOUND, 'Project not found');
  if (partner.projectIds.length && !partner.projectIds.some((p) => String(p) === String(project._id))) throw badRequest(ERROR_CODES.FORBIDDEN, 'This partner does not sell this project');
  const mobile = phoneOf(input.mobileNumber);
  const now = new Date();
  const existing = await PartnerLead.findOne({ businessId: ctx.businessId, projectId: project._id, mobileNumber: mobile, protectedUntil: { $gt: now }, status: { $in: ['REGISTERED', 'VISITED', 'BOOKED'] } }).lean();
  if (existing) {
    if (String(existing.partnerId) === String(partner._id)) return { lead: existing, duplicate: true };
    // Never reveal which partner holds the buyer — only that the buyer is taken and until when.
    throw conflict(ERROR_CODES.LEAD_PROTECTED, `This buyer is already registered for ${project.name} until ${existing.protectedUntil.toISOString().slice(0, 10)}`);
  }
  // A buyer who already bought in the project is not a new lead.
  const [client] = await clientService.findDuplicates(ctx, [mobile]);
  if (client && (await ProjectUnit.exists({ businessId: ctx.businessId, projectId: project._id, holderId: client._id, status: { $in: SOLD_UNIT_STATUSES } }))) {
    throw conflict(ERROR_CODES.LEAD_PROTECTED, 'This buyer already owns a unit in this project');
  }
  const days = project.leadProtectionDays || DEFAULT_LEAD_PROTECTION_DAYS;
  const lead = await PartnerLead.create({
    businessId: ctx.businessId,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
    partnerId: partner._id,
    projectId: project._id,
    clientId: client?._id ?? null,
    name: input.name.trim().slice(0, 120),
    mobileNumber: mobile,
    status: 'REGISTERED',
    protectedUntil: new Date(now.getTime() + days * DAY),
    notes: input.notes ?? null,
  });
  await activityService.record(ctx, 'PARTNER_LEAD_REGISTERED', `${partner.name} registered ${lead.name} for ${project.name} (protected ${days} days)`, [
    { entityType: 'partner', entityId: partner._id, label: partner.name },
    { entityType: 'project', entityId: project._id, label: project.name },
    ...(client ? [{ entityType: 'client' as const, entityId: client._id }] : []),
  ]);
  return { lead: lead.toObject(), duplicate: false };
}

async function resolvePortal(token: string): Promise<{ partner: ChannelPartnerDoc; business: BusinessDoc }> {
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) throw notFound(ERROR_CODES.NOT_FOUND, 'This link is not valid');
  const partner = await ChannelPartner.findOne({ portalTokenHash: sha(token), deletedAt: null }).setOptions({ skipTenantGuard: true } as never).lean<ChannelPartnerDoc>();
  if (!partner) throw notFound(ERROR_CODES.NOT_FOUND, 'This link is not valid');
  if (partner.status !== 'ACTIVE') throw new AppError(410, ERROR_CODES.LINK_EXPIRED, 'This partner account is suspended. Contact the developer.');
  const business = await Business.findOne({ _id: partner.businessId, status: 'ACTIVE' }).lean<BusinessDoc>();
  if (!business) throw notFound(ERROR_CODES.NOT_FOUND, 'This link is not valid');
  await flagService.assertEnabled(String(business._id), FF.PARTNER_PORTAL, 'Partner portals are switched off');
  await ChannelPartner.updateOne({ businessId: partner.businessId, _id: partner._id }, { $set: { portalLastOpenedAt: new Date() } });
  return { partner, business };
}

const projectFilterFor = (p: ChannelPartnerDoc): Filter => (p.projectIds.length ? { _id: { $in: p.projectIds } } : { published: true });

export const partnerService = {
  async create(auth: AuthContext, input: PartnerInput) {
    const mobile = phoneOf(input.mobileNumber);
    if (await ChannelPartner.exists({ businessId: auth.businessId, mobileNumber: mobile, deletedAt: null })) throw conflict(ERROR_CODES.DUPLICATE_KEY, 'A channel partner with this mobile number already exists');
    const partnerNo = `CP-${String(await nextSequence(auth.businessId, 'partner')).padStart(4, '0')}`;
    const partner = await partnerRepository.create(auth, { ...input, mobileNumber: mobile, partnerNo, searchText: searchBlob(partnerNo, input.name, input.firmName, mobile, input.city) });
    await auditService.record(auth, { action: 'partner.created', entityType: 'partner', entityId: partner._id, entityLabel: partner.name });
    return partner;
  },

  async update(auth: AuthContext, id: string, input: Partial<PartnerInput>) {
    const current = await partnerRepository.getById(auth, id, 'Partner not found');
    const set: Filter = { ...input };
    if (input.mobileNumber) set.mobileNumber = phoneOf(input.mobileNumber);
    const next = { ...current, ...set } as ChannelPartnerDoc;
    set.searchText = searchBlob(current.partnerNo, next.name, next.firmName, next.mobileNumber, next.city);
    const partner = await partnerRepository.update(auth, id, set);
    if (input.status && input.status !== current.status) await auditService.record(auth, { action: `partner.${input.status.toLowerCase()}`, entityType: 'partner', entityId: partner._id, entityLabel: partner.name });
    return partner;
  },

  async remove(auth: AuthContext, id: string) {
    const p = await partnerRepository.getById(auth, id, 'Partner not found');
    const unpaid = await ProjectUnit.countDocuments({ businessId: auth.businessId, 'partnerCommission.partnerId': p._id, 'partnerCommission.status': { $in: ['DUE', 'APPROVED'] } });
    if (unpaid) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `${unpaid} commission(s) are still unpaid — settle them or suspend the partner instead`);
    await partnerRepository.softDelete(auth, id);
    await ChannelPartner.updateOne({ businessId: auth.businessId, _id: p._id }, { $set: { portalTokenHash: null } });
    return { deleted: true };
  },

  async list(ctx: TenantContext, q: { q?: string; status?: string; page: number; limit: number }) {
    const filter: Filter = {};
    if (q.q) filter.$and = searchBlob(q.q).split(' ').filter(Boolean).map((t) => ({ searchText: new RegExp(`(^|\\s)${escapeRegex(t)}`) }));
    if (q.status) filter.status = q.status;
    const page = await partnerRepository.list(ctx, filter, { page: q.page, limit: q.limit, sort: { name: 1, _id: 1 }, select: '-portalTokenHash -searchText' });
    const stats = await ProjectUnit.aggregate<{ _id: Types.ObjectId; units: number; value: number; due: number; paid: number }>([
      { $match: { businessId: new Types.ObjectId(ctx.businessId), deletedAt: null, 'booking.partnerId': { $in: page.items.map((p) => p._id) }, status: { $in: SOLD_UNIT_STATUSES } } },
      {
        $group: {
          _id: '$booking.partnerId',
          units: { $sum: 1 },
          value: { $sum: '$booking.agreedPrice' },
          due: { $sum: { $cond: [{ $in: ['$partnerCommission.status', ['DUE', 'APPROVED']] }, '$partnerCommission.amount', 0] } },
          paid: { $sum: { $cond: [{ $eq: ['$partnerCommission.status', 'PAID'] }, '$partnerCommission.amount', 0] } },
        },
      },
    ]);
    const leads = await PartnerLead.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { businessId: new Types.ObjectId(ctx.businessId), partnerId: { $in: page.items.map((p) => p._id) }, status: { $in: ['REGISTERED', 'VISITED'] } } },
      { $group: { _id: '$partnerId', n: { $sum: 1 } } },
    ]);
    return {
      ...page,
      items: page.items.map((p) => ({ ...p, hasPortal: !!(p as { portalCreatedAt?: Date }).portalCreatedAt, stats: stats.find((s) => String(s._id) === String(p._id)) ?? { units: 0, value: 0, due: 0, paid: 0 }, activeLeads: leads.find((l) => String(l._id) === String(p._id))?.n ?? 0 })),
    };
  },

  async get(ctx: TenantContext, id: string) {
    const p = await ChannelPartner.findOne({ businessId: ctx.businessId, _id: id, deletedAt: null }).select('-portalTokenHash -searchText').populate({ path: 'projectIds', select: 'name code', options: { skipTenantGuard: true } }).lean();
    if (!p) throw notFound(ERROR_CODES.NOT_FOUND, 'Partner not found');
    const [leads, units] = await Promise.all([
      PartnerLead.find({ businessId: ctx.businessId, partnerId: p._id }).populate({ path: 'projectId', select: 'name code', options: { skipTenantGuard: true } }).sort({ createdAt: -1 }).limit(200).lean(),
      ProjectUnit.find({ businessId: ctx.businessId, deletedAt: null, $or: [{ 'booking.partnerId': p._id }, { 'partnerCommission.partnerId': p._id }] })
        .select('projectId unitNo block status fileNo booking.bookedAt booking.agreedPrice partnerCommission holderId')
        .populate({ path: 'projectId', select: 'name code', options: { skipTenantGuard: true } })
        .populate({ path: 'holderId', select: 'fullName', options: { skipTenantGuard: true } })
        .sort({ 'booking.bookedAt': -1 })
        .limit(200)
        .lean(),
    ]);
    return { ...p, hasPortal: !!p.portalCreatedAt, leads, units };
  },

  async registerLead(auth: AuthContext, partnerId: string, input: LeadRegistration) {
    const partner = await partnerRepository.getById(auth, partnerId, 'Partner not found');
    return register(auth, partner, input);
  },

  async updateLead(auth: AuthContext, leadId: string, input: { status?: 'VISITED' | 'REJECTED'; notes?: string | null }) {
    const lead = await PartnerLead.findOne({ businessId: auth.businessId, _id: leadId });
    if (!lead) throw notFound(ERROR_CODES.NOT_FOUND, 'Registration not found');
    if (input.status === 'VISITED') lead.visitedAt = new Date();
    if (input.status) lead.status = input.status;
    if (input.notes !== undefined) lead.notes = input.notes;
    lead.updatedBy = new Types.ObjectId(auth.userId);
    await lead.save();
    return lead.toObject();
  },

  /** Creates (or replaces) the partner's portal link. The token is returned once. */
  async createPortal(auth: AuthContext, id: string) {
    await flagService.assertEnabled(auth.businessId, FF.PARTNER_PORTAL, 'Partner portals are switched off');
    const p = await partnerRepository.getById(auth, id, 'Partner not found');
    const token = randomBytes(32).toString('base64url');
    await ChannelPartner.updateOne({ businessId: auth.businessId, _id: p._id }, { $set: { portalTokenHash: sha(token), portalCreatedAt: new Date() }, $inc: { version: 1 } });
    await auditService.record(auth, { action: 'partner.portal_created', entityType: 'partner', entityId: p._id, entityLabel: p.name });
    const home = await tenantService.urlForBusiness(auth.businessId).catch(() => env.APP_WEB_URL);
    return { url: `${home.replace(/\/$/, '')}/partner/${token}`, token };
  },

  async revokePortal(auth: AuthContext, id: string) {
    const p = await partnerRepository.getById(auth, id, 'Partner not found');
    await ChannelPartner.updateOne({ businessId: auth.businessId, _id: p._id }, { $set: { portalTokenHash: null, portalCreatedAt: null }, $inc: { version: 1 } });
    return { revoked: true };
  },

  /* ───────────── Partner portal (no sign-in, private link) ───────────── */

  async portal(token: string) {
    const { partner, business } = await resolvePortal(token);
    const bid = business._id;
    const projects = await Project.find({ businessId: bid, deletedAt: null, status: { $ne: 'ON_HOLD' }, ...projectFilterFor(partner) })
      .select('name code type status city address possessionDate progressPct stats unitTypes paymentPlans approvals coverUrl partnerCommissionPct leadProtectionDays')
      .lean<ProjectDoc[]>();
    const availability = await ProjectUnit.aggregate<{ _id: { projectId: Types.ObjectId; unitTypeId: string | null }; available: number; from: number }>([
      { $match: { businessId: bid, deletedAt: null, status: 'AVAILABLE', projectId: { $in: projects.map((p) => p._id) } } },
      { $group: { _id: { projectId: '$projectId', unitTypeId: '$unitTypeId' }, available: { $sum: 1 }, from: { $min: '$totalPrice' } } },
    ]);
    const [leads, units] = await Promise.all([
      PartnerLead.find({ businessId: bid, partnerId: partner._id }).select('name mobileNumber status protectedUntil projectId createdAt').sort({ createdAt: -1 }).limit(200).lean(),
      ProjectUnit.find({ businessId: bid, deletedAt: null, 'booking.partnerId': partner._id }).select('projectId unitNo block status booking.bookedAt booking.agreedPrice partnerCommission.amount partnerCommission.status partnerCommission.pct').sort({ 'booking.bookedAt': -1 }).limit(200).lean(),
    ]);
    const name = (id: unknown) => projects.find((p) => String(p._id) === String(id))?.name ?? '—';
    const mask = (m: string) => (m.length > 4 ? `${'•'.repeat(m.length - 4)}${m.slice(-4)}` : m);
    return {
      business: { name: business.name, phone: business.website?.phone ?? business.phone ?? null, currency: normalizeCurrency(business.currency) },
      partner: { name: partner.name, firmName: partner.firmName, partnerNo: partner.partnerNo, commissionPct: partner.commissionPct ?? null },
      projects: projects.map((p) => ({
        _id: p._id,
        name: p.name,
        code: p.code,
        type: p.type,
        status: p.status,
        location: [p.address, p.city].filter(Boolean).join(', '),
        possessionDate: p.possessionDate ?? null,
        progressPct: p.progressPct,
        standing: approvalStanding(p.approvals, p.type),
        coverUrl: p.coverUrl ?? null,
        commissionPct: partner.commissionPct ?? p.partnerCommissionPct,
        leadProtectionDays: p.leadProtectionDays,
        available: p.stats?.available ?? 0,
        unitTypes: p.unitTypes.map((t) => {
          const a = availability.find((x) => String(x._id.projectId) === String(p._id) && x._id.unitTypeId === t._id);
          return { _id: t._id, name: t.name, category: t.category, size: t.size, sizeUnit: t.sizeUnit, basePrice: t.basePrice, available: a?.available ?? 0, from: a?.from ?? null };
        }),
        paymentPlans: p.paymentPlans,
      })),
      leads: leads.map((l) => ({ _id: l._id, name: l.name, mobile: mask(l.mobileNumber), status: l.status, protectedUntil: l.protectedUntil, project: name(l.projectId), createdAt: l.createdAt })),
      bookings: units.map((u) => ({ _id: u._id, project: name(u.projectId), unit: u.block ? `${u.block}-${u.unitNo}` : u.unitNo, status: u.status, bookedAt: u.booking?.bookedAt ?? null, price: u.booking?.agreedPrice ?? 0, commission: u.partnerCommission ? { pct: u.partnerCommission.pct, amount: u.partnerCommission.amount, status: u.partnerCommission.status } : null })),
    };
  },

  async portalRegister(token: string, input: LeadRegistration) {
    const { partner, business } = await resolvePortal(token);
    const ctx = systemAuth(business);
    const r = await register(ctx, partner, input);
    if (!r.duplicate) {
      await notificationService.notify(ctx, {
        userIds: [String(business.ownerUserId)],
        category: 'PROJECT',
        title: `New buyer from ${partner.name}`,
        body: `${r.lead.name} registered for a project by channel partner ${partner.name}`,
        deepLink: `/partners/${partner._id}`,
      });
    }
    return { registered: true, duplicate: r.duplicate, protectedUntil: r.lead.protectedUntil };
  },
};
