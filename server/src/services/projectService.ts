import { licenseService } from '../platform/licenseService';
import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import {
  ERROR_CODES,
  PERMISSIONS,
  SOLD_UNIT_STATUSES,
  approvalStanding,
  overallProgress,
  partnerCommissionPct,
  unitPrice,
  type ApprovalAuthority,
  type ApprovalType,
  type InstallmentFrequency,
  type PaymentMethod,
  type PremiumKind,
  type ProjectApprovalStatus,
  type ProjectStatus,
  type ProjectType,
  type SizeUnit,
  type UnitCategory,
  type UnitStatus,
} from '@recrm/shared';
import { nextSequence } from '../models/Counter';
import { ChannelPartner, PartnerLead } from '../models/ChannelPartner';
import { Client } from '../models/Client';
import { InstallmentPlan } from '../models/InstallmentPlan';
import { Project, type ProjectDoc } from '../models/Project';
import { ProjectUnit, type ProjectUnitDoc } from '../models/ProjectUnit';
import { TransactionCategory } from '../models/TransactionCategory';
import { clientRepository } from '../repositories/entityRepositories';
import { createTenantRepository, type Filter } from '../repositories/tenantRepository';
import type { AuthContext, RequestMeta, TenantContext } from '../types/context';
import { badRequest, conflict, notFound } from '../utils/AppError';
import { normalizePhone } from '../utils/phone';
import { escapeRegex, formatPkr, searchBlob } from '../utils/text';
import { activityService, type ActivityRef } from './activityService';
import { auditService } from './auditService';
import { branchFilter } from './branchScope';
import { installmentService } from './installmentService';
import { transactionService } from './transactionService';

export const projectRepository = createTenantRepository<ProjectDoc>(Project, ERROR_CODES.NOT_FOUND);
export const unitRepository = createTenantRepository<ProjectUnitDoc>(ProjectUnit, ERROR_CODES.NOT_FOUND);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const oid = (v: unknown) => new Types.ObjectId(String(v));
const same = (a: unknown, b: unknown) => a != null && b != null && String(a) === String(b);
const has = (auth: AuthContext, p: string) => auth.permissions.includes(p as never);

export interface ProjectInput {
  branchId?: string;
  name: string;
  type: ProjectType;
  status?: ProjectStatus;
  developerName?: string | null;
  city?: string | null;
  address?: string | null;
  location?: { lat: number; lng: number } | null;
  description?: string | null;
  launchDate?: Date | null;
  possessionDate?: Date | null;
  totalLandSize?: number | null;
  totalLandUnit?: SizeUnit | null;
  coverUrl?: string | null;
  galleryUrls?: string[];
  amenities?: string[];
  escrow?: { bankName?: string | null; accountTitle?: string | null; accountNumber?: string | null } | null;
  holdHours?: number;
  partnerCommissionPct?: number;
  partnerSlabs?: { minBookings: number; pct: number }[];
  leadProtectionDays?: number;
  published?: boolean;
  slug?: string | null;
}

export interface PriceListInput {
  unitTypes?: { _id?: string; name: string; category: UnitCategory; size: number; sizeUnit: SizeUnit; bedrooms?: number | null; bathrooms?: number | null; basePrice: number }[];
  premiums?: { _id?: string; name: string; kind: PremiumKind; value: number }[];
  paymentPlans?: { _id?: string; name: string; downPct: number; possessionPct?: number; months: number; everyMonths?: number }[];
  /** Re-price units that are still available with the new list (sold units keep their price). */
  repriceAvailable?: boolean;
}

export interface UnitInput {
  unitNo: string;
  block?: string | null;
  floor?: string | null;
  unitTypeId?: string | null;
  size?: number | null;
  sizeUnit?: SizeUnit | null;
  premiumIds?: string[];
  basePrice?: number | null;
  priceOverride?: number | null;
  fileNo?: string | null;
  notes?: string | null;
}

export interface BookingInput {
  clientId: string;
  partnerId?: string | null;
  agreedPrice?: number;
  bookingAmount: number;
  paymentPlanId?: string | null;
  startDate?: Date;
  fileNo?: string | null;
  notes?: string | null;
}

const frequencyFor = (everyMonths: number): InstallmentFrequency => (everyMonths >= 12 ? 'YEARLY' : everyMonths >= 6 ? 'HALF_YEARLY' : everyMonths >= 3 ? 'QUARTERLY' : 'MONTHLY');
const projectRefs = (p: Pick<ProjectDoc, '_id' | 'name'>): ActivityRef[] => [{ entityType: 'project', entityId: p._id, label: p.name }];
const unitRefs = (p: Pick<ProjectDoc, '_id' | 'name'>, u: Pick<ProjectUnitDoc, '_id' | 'unitNo' | 'block'>, clientId?: unknown): ActivityRef[] => [
  ...projectRefs(p),
  { entityType: 'unit', entityId: u._id, label: unitLabel(u) },
  ...(clientId ? [{ entityType: 'client' as const, entityId: String(clientId) }] : []),
];
export const unitLabel = (u: Pick<ProjectUnitDoc, 'unitNo' | 'block'>) => (u.block ? `${u.block}-${u.unitNo}` : u.unitNo);

function slugify(v: string): string {
  return v.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'project';
}

/** Price of a unit from the project's price list (its type's base price plus the premiums it carries). */
function priceUnit(project: Pick<ProjectDoc, 'unitTypes' | 'premiums'>, u: { unitTypeId?: string | null; premiumIds?: string[]; basePrice?: number | null; priceOverride?: number | null }) {
  const type = u.unitTypeId ? project.unitTypes.find((t) => t._id === u.unitTypeId) : undefined;
  const base = u.basePrice != null && u.basePrice > 0 ? u.basePrice : (type?.basePrice ?? 0);
  const premiums = project.premiums.filter((p) => (u.premiumIds ?? []).includes(p._id));
  const p = unitPrice(base, premiums, u.priceOverride);
  return { basePrice: p.base, premiumAmount: p.premium, totalPrice: p.total, type };
}

async function categoryId(ctx: TenantContext, key: string): Promise<string> {
  const c = await TransactionCategory.findOne({ businessId: ctx.businessId, key, deletedAt: null }).select('_id').lean<{ _id: Types.ObjectId }>();
  if (!c) throw badRequest(ERROR_CODES.TRANSACTION_CATEGORY_NOT_FOUND, `The finance category ${key} is missing`);
  return String(c._id);
}

/** Recounts a project's units by status (kept on the project for lists and the website). */
export async function refreshProjectStats(ctx: TenantContext, projectId: unknown): Promise<void> {
  const rows = await ProjectUnit.aggregate<{ _id: UnitStatus; n: number; value: number }>([
    { $match: { businessId: oid(ctx.businessId), projectId: oid(projectId), deletedAt: null } },
    { $group: { _id: '$status', n: { $sum: 1 }, value: { $sum: { $ifNull: ['$booking.agreedPrice', '$totalPrice'] } } } },
  ]);
  const n = (s: UnitStatus) => rows.find((r) => r._id === s)?.n ?? 0;
  const sold = rows.filter((r) => SOLD_UNIT_STATUSES.includes(r._id));
  await Project.updateOne(
    { businessId: ctx.businessId, _id: projectId },
    {
      $set: {
        stats: {
          total: rows.reduce((s, r) => s + r.n, 0),
          available: n('AVAILABLE'),
          held: n('HELD'),
          sold: sold.reduce((s, r) => s + r.n, 0),
          blocked: n('BLOCKED'),
          bookedValue: sold.reduce((s, r) => s + r.value, 0),
        },
      },
    },
  );
}

async function loadUnit(ctx: TenantContext, unitId: string) {
  const unit = await unitRepository.getById(ctx, unitId, 'Unit not found');
  const project = await projectRepository.getById(ctx, String(unit.projectId), 'Project not found');
  return { unit, project };
}

/** Atomic status change: only succeeds if the unit is still in one of `from` (no double booking). */
async function transition(auth: AuthContext, unit: ProjectUnitDoc, from: readonly UnitStatus[], to: UnitStatus, set: Filter, note?: string | null, unset: string[] = []) {
  const updated = await ProjectUnit.findOneAndUpdate(
    { businessId: auth.businessId, _id: unit._id, deletedAt: null, status: { $in: from } },
    {
      $set: { ...set, status: to, updatedBy: auth.userId },
      ...(unset.length ? { $unset: Object.fromEntries(unset.map((k) => [k, 1])) } : {}),
      $inc: { version: 1 },
      $push: { history: { _id: randomUUID(), at: new Date(), from: unit.status, to, note: note ?? null, by: auth.userId } },
    },
    { new: true },
  ).lean<ProjectUnitDoc>();
  if (!updated) {
    const now = await ProjectUnit.findOne({ businessId: auth.businessId, _id: unit._id }).select('status').lean<{ status: UnitStatus }>();
    throw conflict(ERROR_CODES.UNIT_NOT_AVAILABLE, `This unit is ${String(now?.status ?? 'gone').toLowerCase()} — it cannot be ${to.toLowerCase()} now`);
  }
  await refreshProjectStats(auth, unit.projectId);
  return updated;
}

/** The partner whose protected registration covers this buyer for this project, if any. */
async function protectedPartnerFor(ctx: TenantContext, projectId: unknown, mobile: string) {
  const phone = normalizePhone(mobile) ?? mobile;
  return PartnerLead.findOne({ businessId: ctx.businessId, projectId, mobileNumber: phone, protectedUntil: { $gt: new Date() }, status: { $in: ['REGISTERED', 'VISITED', 'BOOKED'] } })
    .sort({ createdAt: 1 })
    .lean();
}

export const projectService = {
  async create(auth: AuthContext, input: ProjectInput, meta: RequestMeta = {}) {
    await licenseService.assertQuota(auth, 'projects');
    const n = await nextSequence(auth.businessId, 'project');
    const code = `PR-${String(n).padStart(4, '0')}`;
    const slug = input.slug ? slugify(input.slug) : slugify(input.name);
    const taken = await Project.exists({ businessId: auth.businessId, slug });
    const project = await projectRepository.create(auth, {
      ...input,
      code,
      slug: taken ? `${slug}-${n}` : slug,
      searchText: searchBlob(code, input.name, input.developerName, input.city, input.address),
    });
    await activityService.record(auth, 'PROJECT_CREATED', `Project ${project.name} (${code}) created`, projectRefs(project));
    await auditService.record(auth, { action: 'project.created', entityType: 'project', entityId: project._id, entityLabel: project.name, ip: meta.ip });
    return project;
  },

  async update(auth: AuthContext, id: string, input: Partial<ProjectInput>, meta: RequestMeta = {}) {
    const current = await projectRepository.getById(auth, id, 'Project not found');
    const set: Filter = { ...input };
    if (input.slug !== undefined && input.slug) {
      const slug = slugify(input.slug);
      if (await Project.exists({ businessId: auth.businessId, slug, _id: { $ne: current._id } })) throw conflict(ERROR_CODES.DUPLICATE_KEY, 'Another project already uses this web address');
      set.slug = slug;
    }
    const next = { ...current, ...input };
    set.searchText = searchBlob(current.code, next.name, next.developerName, next.city, next.address);
    const project = await projectRepository.update(auth, id, set);
    await activityService.record(auth, 'PROJECT_UPDATED', `Project ${project.name} updated`, projectRefs(project));
    await auditService.record(auth, { action: 'project.updated', entityType: 'project', entityId: project._id, entityLabel: project.name, ip: meta.ip, changes: { fields: Object.keys(input) } } as never);
    return project;
  },

  async list(ctx: TenantContext, q: { q?: string; status?: string; type?: string; page: number; limit: number }) {
    const filter: Filter = {};
    if (q.q) filter.$and = searchBlob(q.q).split(' ').filter(Boolean).map((t) => ({ searchText: new RegExp(`(^|\\s)${escapeRegex(t)}`) }));
    if (q.status) filter.status = q.status;
    if (q.type) filter.type = q.type;
    return projectRepository.list(ctx, filter, { page: q.page, limit: q.limit, sort: { updatedAt: -1, _id: -1 }, select: '-milestones.updates -searchText' });
  },

  async get(ctx: TenantContext, id: string) {
    const p = await projectRepository.getById(ctx, id, 'Project not found');
    const blocks = await ProjectUnit.distinct('block', { businessId: ctx.businessId, projectId: p._id, deletedAt: null });
    return { ...p, standing: approvalStanding(p.approvals, p.type), blocks: blocks.filter(Boolean).sort() };
  },

  async remove(auth: AuthContext, id: string, meta: RequestMeta = {}) {
    const p = await projectRepository.getById(auth, id, 'Project not found');
    const sold = await ProjectUnit.countDocuments({ businessId: auth.businessId, projectId: p._id, deletedAt: null, status: { $in: [...SOLD_UNIT_STATUSES, 'HELD'] } });
    if (sold) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `${sold} unit(s) are held or sold — cancel them before deleting the project`);
    await ProjectUnit.updateMany({ businessId: auth.businessId, projectId: p._id, deletedAt: null }, { $set: { deletedAt: new Date(), updatedBy: auth.userId }, $inc: { version: 1 } });
    await projectRepository.softDelete(auth, id);
    await auditService.record(auth, { action: 'project.deleted', entityType: 'project', entityId: p._id, entityLabel: p.name, ip: meta.ip });
    return { deleted: true };
  },

  /** Replaces the price list (unit types, premiums, payment plans). Ids are kept so units stay linked. */
  async setPriceList(auth: AuthContext, id: string, input: PriceListInput) {
    const p = await projectRepository.getById(auth, id, 'Project not found');
    const withId = <T extends { _id?: string }>(rows: T[]) => rows.map((r) => ({ ...r, _id: r._id || randomUUID() }));
    const set: Filter = {};
    if (input.unitTypes) set.unitTypes = withId(input.unitTypes);
    if (input.premiums) set.premiums = withId(input.premiums);
    if (input.paymentPlans) set.paymentPlans = withId(input.paymentPlans).map((pl) => ({ possessionPct: 0, everyMonths: 1, ...pl }));
    if (input.unitTypes) {
      const kept = new Set((set.unitTypes as { _id: string }[]).map((t) => t._id));
      const used = await ProjectUnit.distinct('unitTypeId', { businessId: auth.businessId, projectId: p._id, deletedAt: null, unitTypeId: { $ne: null } });
      const missing = used.filter((u) => u && !kept.has(String(u)));
      if (missing.length) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'A unit type that units still use cannot be removed — change those units first');
    }
    const project = await projectRepository.update(auth, id, set);
    let repriced = 0;
    if (input.repriceAvailable) {
      const units = await ProjectUnit.find({ businessId: auth.businessId, projectId: p._id, deletedAt: null, status: { $in: ['AVAILABLE', 'BLOCKED'] } }).lean<ProjectUnitDoc[]>();
      for (const u of units) {
        const priced = priceUnit(project, { unitTypeId: u.unitTypeId, premiumIds: u.premiumIds, priceOverride: u.priceOverride });
        if (priced.totalPrice !== u.totalPrice || priced.basePrice !== u.basePrice) {
          await ProjectUnit.updateOne({ _id: u._id, businessId: auth.businessId }, { $set: { basePrice: priced.basePrice, premiumAmount: priced.premiumAmount, totalPrice: priced.totalPrice }, $inc: { version: 1 } });
          repriced++;
        }
      }
      await refreshProjectStats(auth, p._id);
    }
    return { project, repriced };
  },

  async upsertApproval(auth: AuthContext, id: string, a: { _id?: string; authority: ApprovalAuthority; type: ApprovalType; status: ProjectApprovalStatus; referenceNo?: string | null; issuedAt?: Date | null; expiresAt?: Date | null; notes?: string | null; documentId?: string | null }) {
    const p = await projectRepository.getById(auth, id, 'Project not found');
    const row = { ...a, _id: a._id || randomUUID() };
    const approvals = a._id ? p.approvals.map((x) => (x._id === a._id ? { ...x, ...row } : x)) : [...p.approvals, row];
    if (a._id && !p.approvals.some((x) => x._id === a._id)) throw notFound(ERROR_CODES.NOT_FOUND, 'Approval not found');
    const project = await projectRepository.update(auth, id, { approvals });
    await auditService.record(auth, { action: 'project.approval_saved', entityType: 'project', entityId: p._id, entityLabel: `${p.name}: ${a.authority} ${a.type} ${a.status}` });
    return { ...project, standing: approvalStanding(project.approvals, project.type) };
  },

  async removeApproval(auth: AuthContext, id: string, approvalId: string) {
    const p = await projectRepository.getById(auth, id, 'Project not found');
    const project = await projectRepository.update(auth, id, { approvals: p.approvals.filter((x) => x._id !== approvalId) });
    return { ...project, standing: approvalStanding(project.approvals, project.type) };
  },

  async upsertMilestone(auth: AuthContext, id: string, m: { _id?: string; title: string; plannedDate?: Date | null; weight?: number; shared?: boolean }) {
    const p = await projectRepository.getById(auth, id, 'Project not found');
    let milestones;
    if (m._id) {
      if (!p.milestones.some((x) => x._id === m._id)) throw notFound(ERROR_CODES.NOT_FOUND, 'Milestone not found');
      milestones = p.milestones.map((x) => (x._id === m._id ? { ...x, ...m } : x));
    } else {
      milestones = [...p.milestones, { _id: randomUUID(), title: m.title, plannedDate: m.plannedDate ?? null, completedAt: null, progressPct: 0, weight: m.weight ?? 1, shared: m.shared ?? true, updates: [] }];
    }
    return projectRepository.update(auth, id, { milestones, progressPct: overallProgress(milestones) });
  },

  async removeMilestone(auth: AuthContext, id: string, milestoneId: string) {
    const p = await projectRepository.getById(auth, id, 'Project not found');
    const milestones = p.milestones.filter((x) => x._id !== milestoneId);
    return projectRepository.update(auth, id, { milestones, progressPct: overallProgress(milestones) });
  },

  /** A construction update on a milestone (note, new %, photos). Buyers see shared milestones. */
  async addProgress(auth: AuthContext, id: string, milestoneId: string, input: { note: string; progressPct: number; photoUrls?: string[]; date?: Date }) {
    const p = await projectRepository.getById(auth, id, 'Project not found');
    const m = p.milestones.find((x) => x._id === milestoneId);
    if (!m) throw notFound(ERROR_CODES.NOT_FOUND, 'Milestone not found');
    const update = { _id: randomUUID(), date: input.date ?? new Date(), note: input.note, progressPct: input.progressPct, photoUrls: input.photoUrls ?? [], by: oid(auth.userId) };
    const milestones = p.milestones.map((x) =>
      x._id === milestoneId ? { ...x, progressPct: input.progressPct, completedAt: input.progressPct >= 100 ? (x.completedAt ?? new Date()) : null, updates: [update, ...x.updates].slice(0, 200) } : x,
    );
    const project = await projectRepository.update(auth, id, { milestones, progressPct: overallProgress(milestones) });
    await activityService.record(auth, 'PROJECT_PROGRESS', `${p.name} — ${m.title}: ${input.progressPct}% (${input.note.slice(0, 120)})`, projectRefs(p));
    return project;
  },

  /* ───────────── Units ───────────── */

  async createUnit(auth: AuthContext, projectId: string, input: UnitInput) {
    const project = await projectRepository.getById(auth, projectId, 'Project not found');
    const priced = priceUnit(project, input);
    try {
      const unit = await unitRepository.create(auth, {
        ...input,
        projectId: project._id,
        branchId: project.branchId,
        size: input.size ?? priced.type?.size ?? null,
        sizeUnit: input.sizeUnit ?? priced.type?.sizeUnit ?? null,
        basePrice: priced.basePrice,
        premiumAmount: priced.premiumAmount,
        totalPrice: priced.totalPrice,
        status: 'AVAILABLE',
        history: [{ _id: randomUUID(), at: new Date(), from: null, to: 'AVAILABLE', note: 'Added', by: auth.userId }],
        searchText: searchBlob(input.unitNo, input.block, input.fileNo),
      });
      await refreshProjectStats(auth, project._id);
      return unit;
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw conflict(ERROR_CODES.UNIT_DUPLICATE, 'A unit with this number (or file number) already exists in this block');
      throw err;
    }
  },

  /** Adds a run of units at once, e.g. block A plots 1–120 of one unit type. Existing numbers are skipped. */
  async generateUnits(auth: AuthContext, projectId: string, input: { block?: string | null; floor?: string | null; prefix?: string; from: number; to: number; unitTypeId?: string | null; premiumIds?: string[] }) {
    const project = await projectRepository.getById(auth, projectId, 'Project not found');
    if (input.to < input.from) throw badRequest(ERROR_CODES.VALIDATION_ERROR, '"To" must be at least "from"');
    if (input.to - input.from + 1 > 2000) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'At most 2,000 units at a time');
    if (input.unitTypeId && !project.unitTypes.some((t) => t._id === input.unitTypeId)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Unknown unit type');
    const priced = priceUnit(project, { unitTypeId: input.unitTypeId, premiumIds: input.premiumIds });
    const existing = new Set(
      (await ProjectUnit.find({ businessId: auth.businessId, projectId: project._id, block: input.block ?? null, deletedAt: null }).select('unitNo').lean()).map((u) => u.unitNo),
    );
    const now = new Date();
    const docs = [];
    for (let n = input.from; n <= input.to; n++) {
      const unitNo = `${input.prefix ?? ''}${n}`;
      if (existing.has(unitNo)) continue;
      docs.push({
        businessId: oid(auth.businessId),
        branchId: project.branchId,
        createdBy: oid(auth.userId),
        updatedBy: oid(auth.userId),
        uuid: randomUUID(),
        version: 1,
        deletedAt: null,
        projectId: project._id,
        unitNo,
        block: input.block ?? null,
        floor: input.floor ?? null,
        unitTypeId: input.unitTypeId ?? null,
        size: priced.type?.size ?? null,
        sizeUnit: priced.type?.sizeUnit ?? null,
        premiumIds: input.premiumIds ?? [],
        basePrice: priced.basePrice,
        premiumAmount: priced.premiumAmount,
        totalPrice: priced.totalPrice,
        status: 'AVAILABLE',
        transfers: [],
        history: [{ _id: randomUUID(), at: now, from: null, to: 'AVAILABLE', note: 'Added', by: oid(auth.userId) }],
        searchText: searchBlob(unitNo, input.block),
      });
    }
    if (docs.length) await ProjectUnit.insertMany(docs, { ordered: false });
    await refreshProjectStats(auth, project._id);
    await auditService.record(auth, { action: 'project.units_generated', entityType: 'project', entityId: project._id, entityLabel: `${project.name}: ${docs.length} units` });
    return { created: docs.length, skipped: input.to - input.from + 1 - docs.length };
  },

  async updateUnit(auth: AuthContext, unitId: string, input: Partial<UnitInput> & { blocked?: boolean }) {
    const { unit, project } = await loadUnit(auth, unitId);
    const { blocked, ...fields } = input;
    const sold = SOLD_UNIT_STATUSES.includes(unit.status);
    if (sold && (fields.unitTypeId !== undefined || fields.premiumIds !== undefined || fields.basePrice !== undefined || fields.priceOverride !== undefined)) {
      throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'A sold unit keeps its agreed price — cancel the booking to re-price it');
    }
    const next = { ...unit, ...fields };
    const priced = sold ? null : priceUnit(project, next);
    const set: Filter = { ...fields, searchText: searchBlob(next.unitNo, next.block, next.fileNo) };
    if (priced) Object.assign(set, { basePrice: priced.basePrice, premiumAmount: priced.premiumAmount, totalPrice: priced.totalPrice });
    try {
      let updated = await unitRepository.update(auth, unitId, set);
      if (blocked === true && unit.status === 'AVAILABLE') updated = await transition(auth, updated, ['AVAILABLE'], 'BLOCKED', {}, 'Held back by management');
      if (blocked === false && unit.status === 'BLOCKED') updated = await transition(auth, updated, ['BLOCKED'], 'AVAILABLE', {}, 'Released for sale');
      await refreshProjectStats(auth, project._id);
      return updated;
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw conflict(ERROR_CODES.UNIT_DUPLICATE, 'A unit with this number (or file number) already exists in this block');
      throw err;
    }
  },

  async removeUnit(auth: AuthContext, unitId: string) {
    const { unit } = await loadUnit(auth, unitId);
    if (unit.status !== 'AVAILABLE' && unit.status !== 'BLOCKED') throw badRequest(ERROR_CODES.UNIT_NOT_AVAILABLE, 'Only available or blocked units can be deleted');
    await unitRepository.softDelete(auth, unitId);
    await refreshProjectStats(auth, unit.projectId);
    return { deleted: true };
  },

  async listUnits(ctx: TenantContext, projectId: string, q: { q?: string; status?: string; block?: string; unitTypeId?: string; holderId?: string; page: number; limit: number }) {
    await projectRepository.getById(ctx, projectId, 'Project not found');
    const filter: Filter = { projectId };
    if (q.q) filter.$and = searchBlob(q.q).split(' ').filter(Boolean).map((t) => ({ searchText: new RegExp(`(^|\\s)${escapeRegex(t)}`) }));
    if (q.status) filter.status = { $in: q.status.split(',') };
    if (q.block) filter.block = q.block;
    if (q.unitTypeId) filter.unitTypeId = q.unitTypeId;
    if (q.holderId) filter.holderId = q.holderId;
    return unitRepository.list(ctx, filter, {
      page: q.page,
      limit: q.limit,
      sort: { block: 1, unitNo: 1, _id: 1 },
      select: '-history -searchText',
      populate: [
        { path: 'holderId', select: 'fullName mobileNumber' },
        { path: 'hold.clientId', select: 'fullName' },
      ],
    });
  },

  async getUnit(ctx: TenantContext, unitId: string) {
    const u = await ProjectUnit.findOne({ businessId: ctx.businessId, _id: unitId, deletedAt: null, ...branchFilter(ctx) })
      .populate({ path: 'holderId', select: 'fullName mobileNumber cnicNumber', options: { skipTenantGuard: true } })
      .populate({ path: 'booking.clientId', select: 'fullName mobileNumber', options: { skipTenantGuard: true } })
      .populate({ path: 'booking.partnerId', select: 'name firmName mobileNumber', options: { skipTenantGuard: true } })
      .populate({ path: 'hold.clientId', select: 'fullName mobileNumber', options: { skipTenantGuard: true } })
      .populate({ path: 'transfers.fromClientId', select: 'fullName mobileNumber', options: { skipTenantGuard: true } })
      .populate({ path: 'transfers.toClientId', select: 'fullName mobileNumber', options: { skipTenantGuard: true } })
      .lean<ProjectUnitDoc>();
    if (!u) throw notFound(ERROR_CODES.NOT_FOUND, 'Unit not found');
    const project = await Project.findOne({ businessId: ctx.businessId, _id: u.projectId }).select('name code unitTypes premiums paymentPlans holdHours').lean<ProjectDoc>();
    const plan = u.booking?.installmentPlanId
      ? await InstallmentPlan.findOne({ businessId: ctx.businessId, _id: u.booking.installmentPlanId }).select('planNo totalAmount paidTotal outstanding overdueAmount nextDueDate status').lean()
      : null;
    return { ...u, project, plan };
  },

  /* ───────────── Selling ───────────── */

  async hold(auth: AuthContext, unitId: string, input: { clientId?: string | null; partnerId?: string | null; hours?: number; note?: string | null }) {
    const { unit, project } = await loadUnit(auth, unitId);
    if (input.clientId) await clientRepository.getById(auth, input.clientId, 'Client not found');
    if (input.partnerId && !(await ChannelPartner.exists({ businessId: auth.businessId, _id: input.partnerId, status: 'ACTIVE', deletedAt: null }))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Channel partner not found or suspended');
    const hours = Math.min(input.hours ?? project.holdHours, has(auth, PERMISSIONS.PROJECTS_MANAGE) ? 720 : project.holdHours);
    const until = new Date(Date.now() + hours * HOUR);
    const updated = await transition(auth, unit, ['AVAILABLE'], 'HELD', { hold: { clientId: input.clientId ?? null, partnerId: input.partnerId ?? null, until, note: input.note ?? null, by: auth.userId } }, `Held until ${until.toISOString().slice(0, 16).replace('T', ' ')}`);
    await activityService.record(auth, 'UNIT_HELD', `${project.name} unit ${unitLabel(unit)} held for ${hours} h`, unitRefs(project, unit, input.clientId));
    return updated;
  },

  async release(auth: AuthContext, unitId: string, note?: string | null) {
    const { unit, project } = await loadUnit(auth, unitId);
    if (unit.status === 'HELD' && unit.hold && !same(unit.hold.by, auth.userId) && !has(auth, PERMISSIONS.PROJECTS_MANAGE)) {
      throw badRequest(ERROR_CODES.FORBIDDEN, 'Only the person who placed the hold or a project manager can release it');
    }
    const updated = await transition(auth, unit, ['HELD'], 'AVAILABLE', { hold: null }, note ?? 'Hold released');
    await activityService.record(auth, 'UNIT_RELEASED', `${project.name} unit ${unitLabel(unit)} released`, unitRefs(project, unit));
    return updated;
  },

  async book(auth: AuthContext, unitId: string, input: BookingInput, meta: RequestMeta = {}) {
    const { unit, project } = await loadUnit(auth, unitId);
    const client = await clientRepository.getById(auth, input.clientId, 'Client not found');
    if (unit.status === 'HELD' && unit.hold?.clientId && !same(unit.hold.clientId, client._id) && !has(auth, PERMISSIONS.PROJECTS_MANAGE)) {
      throw conflict(ERROR_CODES.UNIT_NOT_AVAILABLE, 'This unit is held for another buyer');
    }
    const agreedPrice = Math.round(input.agreedPrice ?? unit.totalPrice);
    if (agreedPrice <= 0) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'The unit has no price — set the price list first');
    if (input.bookingAmount > agreedPrice) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'The booking amount is more than the price');
    if (agreedPrice < unit.totalPrice && !has(auth, PERMISSIONS.PROJECTS_MANAGE)) throw badRequest(ERROR_CODES.FORBIDDEN, 'Only a project manager can book below the list price');

    // Channel partner attribution: a protected registration by another partner wins.
    const lead = await protectedPartnerFor(auth, project._id, client.mobileNumber);
    let partnerId = input.partnerId ?? (unit.hold?.partnerId ? String(unit.hold.partnerId) : null);
    if (lead && partnerId && !same(lead.partnerId, partnerId)) {
      throw conflict(ERROR_CODES.LEAD_PROTECTED, `This buyer was registered by another channel partner on ${lead.createdAt.toISOString().slice(0, 10)}; protection runs until ${lead.protectedUntil.toISOString().slice(0, 10)}`);
    }
    if (lead && !partnerId) partnerId = String(lead.partnerId);
    const partner = partnerId ? await ChannelPartner.findOne({ businessId: auth.businessId, _id: partnerId, deletedAt: null }).lean() : null;
    if (partnerId && !partner) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Channel partner not found');

    if (input.fileNo && (await ProjectUnit.exists({ businessId: auth.businessId, projectId: project._id, fileNo: input.fileNo, _id: { $ne: unit._id } }))) {
      throw conflict(ERROR_CODES.UNIT_DUPLICATE, 'This file number is already used in the project');
    }
    const fileNo = input.fileNo || unit.fileNo || `${project.code}-${String(await nextSequence(auth.businessId, `file:${project._id}`)).padStart(5, '0')}`;

    let commission = null;
    if (partner) {
      const prior = await ProjectUnit.countDocuments({ businessId: auth.businessId, projectId: project._id, 'booking.partnerId': partner._id, status: { $in: SOLD_UNIT_STATUSES } });
      const pct = partner.commissionPct ?? partnerCommissionPct(project.partnerCommissionPct, project.partnerSlabs, prior);
      commission = { partnerId: partner._id, pct, amount: Math.round((agreedPrice * pct) / 100), status: 'DUE', approvedAt: null, paidAt: null, transactionId: null };
    }

    const booked = await transition(
      auth,
      unit,
      ['AVAILABLE', 'HELD'],
      'BOOKED',
      {
        hold: null,
        fileNo,
        holderId: client._id,
        booking: { clientId: client._id, partnerId: partner?._id ?? null, bookedAt: new Date(), bookingAmount: Math.round(input.bookingAmount), agreedPrice, installmentPlanId: null, by: auth.userId },
        partnerCommission: commission,
        ...(input.notes ? { notes: input.notes } : {}),
        searchText: searchBlob(unit.unitNo, unit.block, fileNo, client.fullName, client.mobileNumber),
      },
      `Booked for ${client.fullName} at ${formatPkr(agreedPrice)}`,
    );

    // Payment plan from the project's templates → an installment plan for the buyer.
    let planId: Types.ObjectId | null = null;
    const template = input.paymentPlanId ? project.paymentPlans.find((p) => p._id === input.paymentPlanId) : null;
    if (input.paymentPlanId && !template) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Unknown payment plan');
    try {
      if (template) {
        const down = Math.max(0, Math.round((agreedPrice * template.downPct) / 100) - Math.round(input.bookingAmount));
        const possession = Math.round((agreedPrice * template.possessionPct) / 100);
        const plan = await installmentService.create(auth, {
          clientId: String(client._id),
          branchId: String(project.branchId),
          title: `${project.name} — ${unitLabel(unit)} (${template.name})`,
          totalAmount: agreedPrice,
          bookingAmount: Math.round(input.bookingAmount),
          downPayment: down,
          possessionAmount: possession,
          frequency: frequencyFor(template.everyMonths),
          count: Math.max(1, Math.floor(template.months / Math.max(1, template.everyMonths))),
          startDate: input.startDate ?? new Date(),
          notes: `File ${fileNo}`,
        }, meta);
        planId = plan._id as Types.ObjectId;
      } else {
        // No template: one booking item and the balance as a single payment due in 30 days.
        const plan = await installmentService.create(auth, {
          clientId: String(client._id),
          branchId: String(project.branchId),
          title: `${project.name} — ${unitLabel(unit)}`,
          totalAmount: agreedPrice,
          frequency: 'CUSTOM',
          startDate: input.startDate ?? new Date(),
          items: [
            { kind: 'BOOKING', label: 'Booking', dueDate: input.startDate ?? new Date(), amount: Math.round(input.bookingAmount) },
            ...(agreedPrice > input.bookingAmount ? [{ kind: 'INSTALLMENT' as const, label: 'Balance', dueDate: new Date((input.startDate ?? new Date()).getTime() + 30 * DAY), amount: agreedPrice - Math.round(input.bookingAmount) }] : []),
          ].filter((i) => i.amount > 0),
          notes: `File ${fileNo}`,
        } as never, meta);
        planId = plan._id as Types.ObjectId;
      }
    } catch (err) {
      // The plan could not be made: undo the booking so nothing is half-done.
      await ProjectUnit.updateOne({ businessId: auth.businessId, _id: unit._id }, { $set: { status: unit.status === 'HELD' ? 'HELD' : 'AVAILABLE', booking: null, holderId: null, partnerCommission: null, hold: unit.hold ?? null }, $inc: { version: 1 } });
      await refreshProjectStats(auth, project._id);
      throw err;
    }
    await InstallmentPlan.updateOne({ businessId: auth.businessId, _id: planId }, { $set: { projectUnitId: unit._id } });
    await ProjectUnit.updateOne({ businessId: auth.businessId, _id: unit._id }, { $set: { 'booking.installmentPlanId': planId } });
    if (partner) {
      await PartnerLead.updateMany(
        { businessId: auth.businessId, projectId: project._id, partnerId: partner._id, mobileNumber: normalizePhone(client.mobileNumber) ?? client.mobileNumber },
        { $set: { status: 'BOOKED', unitId: unit._id, clientId: client._id } },
      );
    }
    await Client.updateOne({ businessId: auth.businessId, _id: client._id, status: { $nin: ['CLOSED_WON'] } }, { $set: { status: 'CLOSED_WON' } }).catch(() => undefined);
    await activityService.record(auth, 'UNIT_BOOKED', `${project.name} unit ${unitLabel(unit)} booked for ${client.fullName} at ${formatPkr(agreedPrice)} (file ${fileNo})${partner ? ` via ${partner.name}` : ''}`, unitRefs(project, unit, client._id));
    await auditService.record(auth, { action: 'unit.booked', entityType: 'unit', entityId: unit._id, entityLabel: `${project.code} ${unitLabel(unit)}`, ip: meta.ip });
    return { ...booked, booking: { ...booked.booking!, installmentPlanId: planId } };
  },

  async cancelBooking(auth: AuthContext, unitId: string, reason: string, meta: RequestMeta = {}) {
    const { unit, project } = await loadUnit(auth, unitId);
    if (unit.partnerCommission?.status === 'PAID') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'The partner commission was already paid — recover it before cancelling');
    const updated = await transition(
      auth,
      unit,
      ['BOOKED', 'ALLOTTED'],
      'AVAILABLE',
      { booking: null, holderId: null, allotment: null, partnerCommission: unit.partnerCommission ? { ...unit.partnerCommission, status: 'CANCELLED' } : null },
      `Booking cancelled: ${reason}`,
    );
    if (unit.booking?.installmentPlanId) await installmentService.cancel(auth, String(unit.booking.installmentPlanId), `Unit booking cancelled: ${reason}`).catch(() => undefined);
    await activityService.record(auth, 'UNIT_CANCELLED', `${project.name} unit ${unitLabel(unit)}: booking cancelled (${reason})`, unitRefs(project, unit, unit.booking?.clientId));
    await auditService.record(auth, { action: 'unit.booking_cancelled', entityType: 'unit', entityId: unit._id, entityLabel: `${project.code} ${unitLabel(unit)}`, ip: meta.ip });
    return updated;
  },

  async allot(auth: AuthContext, unitId: string, input: { letterNo?: string | null; date?: Date }) {
    const { unit, project } = await loadUnit(auth, unitId);
    const letterNo = input.letterNo || `AL-${project.code}-${String(await nextSequence(auth.businessId, `allot:${project._id}`)).padStart(5, '0')}`;
    const updated = await transition(auth, unit, ['BOOKED'], 'ALLOTTED', { allotment: { letterNo, date: input.date ?? new Date(), by: auth.userId } }, `Allotment letter ${letterNo}`);
    await activityService.record(auth, 'UNIT_ALLOTTED', `${project.name} unit ${unitLabel(unit)} allotted (${letterNo})`, unitRefs(project, unit, unit.holderId));
    return updated;
  },

  async handOver(auth: AuthContext, unitId: string, input: { date?: Date; note?: string | null; allowDues?: boolean }) {
    const { unit, project } = await loadUnit(auth, unitId);
    if (unit.booking?.installmentPlanId && !input.allowDues) {
      const plan = await InstallmentPlan.findOne({ businessId: auth.businessId, _id: unit.booking.installmentPlanId }).select('overdueAmount').lean();
      if ((plan?.overdueAmount ?? 0) > 0) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `${formatPkr(plan!.overdueAmount)} is overdue — collect it first, or hand over anyway as a manager`);
    }
    if (input.allowDues && !has(auth, PERMISSIONS.PROJECTS_MANAGE)) throw badRequest(ERROR_CODES.FORBIDDEN, 'Only a project manager can hand over with dues outstanding');
    const updated = await transition(auth, unit, ['BOOKED', 'ALLOTTED'], 'POSSESSION', { possession: { date: input.date ?? new Date(), note: input.note ?? null, by: auth.userId } }, input.note ?? 'Possession handed over');
    await activityService.record(auth, 'UNIT_POSSESSION', `${project.name} unit ${unitLabel(unit)}: possession handed over`, unitRefs(project, unit, unit.holderId));
    return updated;
  },

  /* ───────────── File transfers ───────────── */

  async requestTransfer(auth: AuthContext, unitId: string, input: { toClientId: string; fee?: number; price?: number | null; notes?: string | null }) {
    const { unit, project } = await loadUnit(auth, unitId);
    if (!SOLD_UNIT_STATUSES.includes(unit.status) || !unit.holderId) throw badRequest(ERROR_CODES.UNIT_NOT_AVAILABLE, 'Only a booked unit (a file with a holder) can be transferred');
    if (unit.transfers.some((t) => !['COMPLETED', 'REJECTED'].includes(t.status))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'A transfer of this unit is already in progress');
    const to = await clientRepository.getById(auth, input.toClientId, 'Buyer not found');
    if (same(to._id, unit.holderId)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'The unit already belongs to this person');
    const transferNo = `TR-${project.code}-${String(await nextSequence(auth.businessId, `transfer:${project._id}`)).padStart(5, '0')}`;
    const transfer = {
      _id: randomUUID(),
      transferNo,
      fromClientId: unit.holderId,
      toClientId: to._id,
      status: 'DOCUMENTS_PENDING',
      requestedAt: new Date(),
      completedAt: null,
      fee: Math.round(input.fee ?? 0),
      price: input.price ?? null,
      ndcIssued: false,
      documentsChecked: { cnic: false, biometric: false, affidavit: false, originalFile: false },
      notes: input.notes ?? null,
      by: oid(auth.userId),
    };
    return unitRepository.update(auth, unitId, {}, { push: { transfers: transfer } });
  },

  /** Ticks the transfer checklist, issues the NDC (only when nothing is overdue), approves or rejects. */
  async updateTransfer(auth: AuthContext, unitId: string, transferId: string, input: { documentsChecked?: Partial<{ cnic: boolean; biometric: boolean; affidavit: boolean; originalFile: boolean }>; ndcIssued?: boolean; status?: 'APPROVED' | 'REJECTED'; notes?: string | null }) {
    const { unit } = await loadUnit(auth, unitId);
    const t = unit.transfers.find((x) => x._id === transferId);
    if (!t) throw notFound(ERROR_CODES.NOT_FOUND, 'Transfer not found');
    if (['COMPLETED', 'REJECTED'].includes(t.status)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'This transfer is closed');
    if (input.ndcIssued && unit.booking?.installmentPlanId) {
      const plan = await InstallmentPlan.findOne({ businessId: auth.businessId, _id: unit.booking.installmentPlanId }).select('overdueAmount').lean();
      if ((plan?.overdueAmount ?? 0) > 0) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `No-dues certificate refused: ${formatPkr(plan!.overdueAmount)} is overdue`);
    }
    const docs = { ...t.documentsChecked, ...(input.documentsChecked ?? {}) };
    const ndc = input.ndcIssued ?? t.ndcIssued;
    if (input.status === 'APPROVED' && (!ndc || !Object.values(docs).every(Boolean))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Tick every document and issue the no-dues certificate before approving');
    const transfers = unit.transfers.map((x) => (x._id === transferId ? { ...x, documentsChecked: docs, ndcIssued: ndc, status: input.status ?? x.status, notes: input.notes ?? x.notes } : x));
    return unitRepository.update(auth, unitId, { transfers });
  },

  /** Completes an approved transfer: the new holder takes over the file and what is still owed on it. */
  async completeTransfer(auth: AuthContext, unitId: string, transferId: string, input: { method?: PaymentMethod; date?: Date } = {}, meta: RequestMeta = {}) {
    const { unit, project } = await loadUnit(auth, unitId);
    const t = unit.transfers.find((x) => x._id === transferId);
    if (!t) throw notFound(ERROR_CODES.NOT_FOUND, 'Transfer not found');
    if (t.status !== 'APPROVED') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Approve the transfer first');
    const transfers = unit.transfers.map((x) => (x._id === transferId ? { ...x, status: 'COMPLETED', completedAt: input.date ?? new Date() } : x));
    const to = await clientRepository.getById(auth, String(t.toClientId), 'Buyer not found');
    const updated = await unitRepository.update(auth, unitId, { transfers, holderId: t.toClientId, searchText: searchBlob(unit.unitNo, unit.block, unit.fileNo, to.fullName, to.mobileNumber) });
    if (unit.booking?.installmentPlanId) await InstallmentPlan.updateOne({ businessId: auth.businessId, _id: unit.booking.installmentPlanId }, { $set: { clientId: t.toClientId }, $inc: { version: 1 } });
    if (t.fee > 0) {
      await transactionService.create(auth, {
        type: 'INCOME',
        categoryId: await categoryId(auth, 'TRANSFER_FEE'),
        amount: t.fee,
        date: input.date ?? new Date(),
        method: input.method ?? 'CASH',
        clientId: String(t.fromClientId),
        description: `Transfer fee ${t.transferNo} — ${project.name} ${unitLabel(unit)}`,
        reference: t.transferNo,
        branchId: String(project.branchId),
      }, meta);
    }
    await activityService.record(auth, 'UNIT_TRANSFERRED', `${project.name} unit ${unitLabel(unit)} (file ${unit.fileNo ?? '—'}) transferred to ${to.fullName} (${t.transferNo})`, [...unitRefs(project, unit, t.fromClientId), { entityType: 'client', entityId: t.toClientId }]);
    await auditService.record(auth, { action: 'unit.transferred', entityType: 'unit', entityId: unit._id, entityLabel: `${project.code} ${unitLabel(unit)} ${t.transferNo}`, ip: meta.ip });
    return updated;
  },

  /** The file register: every holder of a file, newest first (for buyers checking a file before buying it). */
  async fileHistory(ctx: TenantContext, projectId: string, fileNo: string) {
    const u = await ProjectUnit.findOne({ businessId: ctx.businessId, projectId, fileNo, deletedAt: null })
      .populate({ path: 'holderId', select: 'fullName', options: { skipTenantGuard: true } })
      .populate({ path: 'transfers.fromClientId', select: 'fullName', options: { skipTenantGuard: true } })
      .populate({ path: 'transfers.toClientId', select: 'fullName', options: { skipTenantGuard: true } })
      .lean<ProjectUnitDoc>();
    if (!u) throw notFound(ERROR_CODES.NOT_FOUND, 'No file with this number in the project');
    return { unitId: u._id, unitNo: unitLabel(u), status: u.status, holder: u.holderId, bookedAt: u.booking?.bookedAt ?? null, transfers: u.transfers };
  },

  /* ───────────── Partner payouts ───────────── */

  async approvePayout(auth: AuthContext, unitId: string) {
    const { unit, project } = await loadUnit(auth, unitId);
    if (!unit.partnerCommission || unit.partnerCommission.status !== 'DUE') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'There is no partner commission waiting for approval');
    if (!SOLD_UNIT_STATUSES.includes(unit.status)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'The booking is no longer active');
    const updated = await unitRepository.update(auth, unitId, { 'partnerCommission.status': 'APPROVED', 'partnerCommission.approvedAt': new Date() });
    await activityService.record(auth, 'PARTNER_PAYOUT', `Partner commission approved for ${project.name} ${unitLabel(unit)}: ${formatPkr(unit.partnerCommission.amount)}`, [...unitRefs(project, unit), { entityType: 'partner', entityId: unit.partnerCommission.partnerId }]);
    return updated;
  },

  async payPayout(auth: AuthContext, unitId: string, input: { date?: Date; method?: PaymentMethod; reference?: string }, meta: RequestMeta = {}) {
    const { unit, project } = await loadUnit(auth, unitId);
    const pc = unit.partnerCommission;
    if (!pc || pc.status !== 'APPROVED') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Approve the partner commission before paying it');
    const partner = await ChannelPartner.findOne({ businessId: auth.businessId, _id: pc.partnerId }).select('name').lean();
    // Claim the payout first so two clicks cannot pay twice.
    const claimed = await ProjectUnit.findOneAndUpdate({ businessId: auth.businessId, _id: unit._id, 'partnerCommission.status': 'APPROVED' }, { $set: { 'partnerCommission.status': 'PAID', 'partnerCommission.paidAt': input.date ?? new Date() }, $inc: { version: 1 } }, { new: true }).lean();
    if (!claimed) throw conflict(ERROR_CODES.VERSION_CONFLICT, 'This commission was just paid');
    try {
      const tx = await transactionService.create(auth, {
        type: 'EXPENSE',
        categoryId: await categoryId(auth, 'PARTNER_COMMISSION'),
        amount: pc.amount,
        date: input.date ?? new Date(),
        method: input.method ?? 'BANK_TRANSFER',
        description: `Channel partner commission — ${partner?.name ?? ''} — ${project.name} ${unitLabel(unit)}`,
        reference: input.reference,
        branchId: String(project.branchId),
      }, meta);
      await ProjectUnit.updateOne({ businessId: auth.businessId, _id: unit._id }, { $set: { 'partnerCommission.transactionId': tx._id } });
    } catch (err) {
      await ProjectUnit.updateOne({ businessId: auth.businessId, _id: unit._id }, { $set: { 'partnerCommission.status': 'APPROVED', 'partnerCommission.paidAt': null } });
      throw err;
    }
    await activityService.record(auth, 'PARTNER_PAYOUT', `Partner commission paid to ${partner?.name ?? 'partner'}: ${formatPkr(pc.amount)} (${project.name} ${unitLabel(unit)})`, [...unitRefs(project, unit), { entityType: 'partner', entityId: pc.partnerId }]);
    return this.getUnit(auth, unitId);
  },

  /* ───────────── Reports & jobs ───────────── */

  async report(ctx: TenantContext, projectId: string) {
    const p = await projectRepository.getById(ctx, projectId, 'Project not found');
    const match = { businessId: oid(ctx.businessId), projectId: p._id, deletedAt: null };
    const [byType, byMonth, byPartner, plans] = await Promise.all([
      ProjectUnit.aggregate<{ _id: string | null; total: number; sold: number; available: number; listValue: number; soldValue: number }>([
        { $match: match },
        {
          $group: {
            _id: '$unitTypeId',
            total: { $sum: 1 },
            sold: { $sum: { $cond: [{ $in: ['$status', SOLD_UNIT_STATUSES] }, 1, 0] } },
            available: { $sum: { $cond: [{ $eq: ['$status', 'AVAILABLE'] }, 1, 0] } },
            listValue: { $sum: '$totalPrice' },
            soldValue: { $sum: { $cond: [{ $in: ['$status', SOLD_UNIT_STATUSES] }, '$booking.agreedPrice', 0] } },
          },
        },
      ]),
      ProjectUnit.aggregate<{ _id: string; units: number; value: number }>([
        { $match: { ...match, status: { $in: SOLD_UNIT_STATUSES } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$booking.bookedAt' } }, units: { $sum: 1 }, value: { $sum: '$booking.agreedPrice' } } },
        { $sort: { _id: 1 } },
      ]),
      ProjectUnit.aggregate<{ _id: Types.ObjectId; units: number; value: number; commission: number; paid: number }>([
        { $match: { ...match, status: { $in: SOLD_UNIT_STATUSES }, 'booking.partnerId': { $ne: null } } },
        {
          $group: {
            _id: '$booking.partnerId',
            units: { $sum: 1 },
            value: { $sum: '$booking.agreedPrice' },
            commission: { $sum: '$partnerCommission.amount' },
            paid: { $sum: { $cond: [{ $eq: ['$partnerCommission.status', 'PAID'] }, '$partnerCommission.amount', 0] } },
          },
        },
        { $sort: { units: -1 } },
      ]),
      InstallmentPlan.aggregate<{ _id: null; total: number; paid: number; outstanding: number; overdue: number }>([
        { $match: { businessId: oid(ctx.businessId), projectUnitId: { $ne: null }, status: { $ne: 'CANCELLED' }, deletedAt: null } },
        { $lookup: { from: 'projectUnits', localField: 'projectUnitId', foreignField: '_id', as: 'u' } },
        { $match: { 'u.projectId': p._id } },
        { $group: { _id: null, total: { $sum: '$totalAmount' }, paid: { $sum: '$paidTotal' }, outstanding: { $sum: '$outstanding' }, overdue: { $sum: '$overdueAmount' } } },
      ]),
    ]);
    const partners = await ChannelPartner.find({ businessId: ctx.businessId, _id: { $in: byPartner.map((x) => x._id) } }).select('name firmName').lean();
    return {
      project: { _id: p._id, name: p.name, code: p.code, progressPct: p.progressPct, stats: p.stats, standing: approvalStanding(p.approvals, p.type) },
      byType: byType.map((r) => ({ ...r, name: p.unitTypes.find((t) => t._id === r._id)?.name ?? '—' })),
      byMonth,
      byPartner: byPartner.map((r) => ({ ...r, partner: partners.find((x) => same(x._id, r._id)) ?? null })),
      collections: plans[0] ?? { total: 0, paid: 0, outstanding: 0, overdue: 0 },
    };
  },

  /** Job: holds past their time go back on sale. */
  async releaseExpiredHolds(now = new Date()): Promise<number> {
    const expired = await ProjectUnit.find({ status: 'HELD', 'hold.until': { $lt: now }, deletedAt: null }).select('businessId projectId status').setOptions({ skipTenantGuard: true }).lean();
    let n = 0;
    for (const u of expired) {
      const r = await ProjectUnit.updateOne(
        { businessId: u.businessId, _id: u._id, status: 'HELD', 'hold.until': { $lt: now } },
        { $set: { status: 'AVAILABLE', hold: null }, $inc: { version: 1 }, $push: { history: { _id: randomUUID(), at: now, from: 'HELD', to: 'AVAILABLE', note: 'Hold expired' } } },
      );
      if (r.modifiedCount) {
        n++;
        await refreshProjectStats({ businessId: String(u.businessId) } as TenantContext, u.projectId);
      }
    }
    await PartnerLead.updateMany({ status: { $in: ['REGISTERED', 'VISITED'] }, protectedUntil: { $lt: now } }, { $set: { status: 'EXPIRED' } }).setOptions({ skipTenantGuard: true });
    return n;
  },
};
