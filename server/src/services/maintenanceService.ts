import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import {
  ERROR_CODES,
  OPEN_MAINTENANCE_STATUSES,
  maintenanceDueAt,
  type MaintenanceCategory,
  type MaintenanceChargeTo,
  type MaintenancePriority,
  type MaintenanceReporter,
  type MaintenanceStatus,
  type PaymentMethod,
} from '@recrm/shared';
import { nextSequence } from '../models/Counter';
import { Lease } from '../models/Lease';
import { MaintenanceTicket, Vendor, type TicketDoc, type VendorDoc } from '../models/Maintenance';
import { Property } from '../models/Property';
import { ProjectUnit } from '../models/ProjectUnit';
import { TransactionCategory } from '../models/TransactionCategory';
import { propertyRepository } from '../repositories/entityRepositories';
import { memberRepository } from '../repositories/memberRepository';
import { createTenantRepository, type Filter } from '../repositories/tenantRepository';
import type { AuthContext, RequestMeta, TenantContext } from '../types/context';
import { badRequest, notFound } from '../utils/AppError';
import { normalizePhone } from '../utils/phone';
import { escapeRegex, formatPkr, searchBlob } from '../utils/text';
import { activityService, type ActivityRef } from './activityService';
import { auditService } from './auditService';
import { branchFilter } from './branchScope';
import { notificationService } from './notificationService';
import { transactionService } from './transactionService';

export const vendorRepository = createTenantRepository<VendorDoc>(Vendor, ERROR_CODES.NOT_FOUND);
export const ticketRepository = createTenantRepository<TicketDoc>(MaintenanceTicket, ERROR_CODES.NOT_FOUND);

export interface VendorInput {
  name: string;
  companyName?: string | null;
  trades?: MaintenanceCategory[];
  mobileNumber: string;
  email?: string | null;
  city?: string | null;
  areas?: string[];
  active?: boolean;
  notes?: string | null;
}

export interface TicketInput {
  branchId?: string;
  propertyId?: string | null;
  projectUnitId?: string | null;
  leaseId?: string | null;
  title: string;
  description?: string | null;
  category?: MaintenanceCategory;
  priority?: MaintenancePriority;
  reportedBy?: MaintenanceReporter;
  reporterName?: string | null;
  reporterPhone?: string | null;
  reporterClientId?: string | null;
  assigneeId?: string | null;
  vendorId?: string | null;
  scheduledAt?: Date | null;
  estimatedCost?: number | null;
  chargeTo?: MaintenanceChargeTo;
  photoUrls?: string[];
}

/** Allowed moves; CLOSED and CANCELLED are final. */
const NEXT: Record<MaintenanceStatus, MaintenanceStatus[]> = {
  OPEN: ['ASSIGNED', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CANCELLED'],
  ASSIGNED: ['IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CANCELLED', 'OPEN'],
  IN_PROGRESS: ['ON_HOLD', 'RESOLVED', 'CANCELLED'],
  ON_HOLD: ['ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: [],
  CANCELLED: [],
};

const refs = (t: Pick<TicketDoc, '_id' | 'ticketNo' | 'propertyId' | 'leaseId'>): ActivityRef[] => [
  { entityType: 'ticket', entityId: t._id, label: t.ticketNo },
  ...(t.propertyId ? [{ entityType: 'property' as const, entityId: t.propertyId }] : []),
  ...(t.leaseId ? [{ entityType: 'lease' as const, entityId: t.leaseId }] : []),
];

async function notifyAssignee(ctx: TenantContext, t: TicketDoc, title: string) {
  if (!t.assigneeId) return;
  await notificationService.notify(ctx, { userIds: [String(t.assigneeId)], category: 'MAINTENANCE', title, body: `${t.ticketNo}: ${t.title} (${t.priority.toLowerCase()})`, deepLink: `/maintenance?ticket=${t._id}` });
}

export const maintenanceService = {
  /* ───────────── Vendors ───────────── */
  async createVendor(auth: AuthContext, input: VendorInput) {
    const mobile = normalizePhone(input.mobileNumber) ?? input.mobileNumber;
    return vendorRepository.create(auth, { ...input, mobileNumber: mobile, searchText: searchBlob(input.name, input.companyName, mobile, input.city, ...(input.trades ?? []), ...(input.areas ?? [])) });
  },
  async updateVendor(auth: AuthContext, id: string, input: Partial<VendorInput>) {
    const v = await vendorRepository.getById(auth, id, 'Vendor not found');
    const next = { ...v, ...input };
    return vendorRepository.update(auth, id, { ...input, ...(input.mobileNumber ? { mobileNumber: normalizePhone(input.mobileNumber) ?? input.mobileNumber } : {}), searchText: searchBlob(next.name, next.companyName, next.mobileNumber, next.city, ...(next.trades ?? []), ...(next.areas ?? [])) });
  },
  async removeVendor(auth: AuthContext, id: string) {
    await vendorRepository.getById(auth, id, 'Vendor not found');
    const open = await MaintenanceTicket.countDocuments({ businessId: auth.businessId, vendorId: id, deletedAt: null, status: { $in: OPEN_MAINTENANCE_STATUSES } });
    if (open) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `${open} open job(s) are with this vendor — reassign them first`);
    await vendorRepository.softDelete(auth, id);
    return { deleted: true };
  },
  listVendors(ctx: TenantContext, q: { q?: string; trade?: string; active?: boolean; page: number; limit: number }) {
    const filter: Filter = {};
    if (q.q) filter.$and = searchBlob(q.q).split(' ').filter(Boolean).map((t) => ({ searchText: new RegExp(`(^|\\s)${escapeRegex(t)}`) }));
    if (q.trade) filter.trades = q.trade;
    if (q.active !== undefined) filter.active = q.active;
    return vendorRepository.list(ctx, filter, { page: q.page, limit: q.limit, sort: { active: -1, rating: -1, name: 1, _id: 1 }, select: '-searchText' });
  },

  /* ───────────── Tickets ───────────── */
  async create(auth: AuthContext, input: TicketInput, meta: RequestMeta = {}) {
    let branchId = input.branchId;
    let label = '';
    let propertyId = input.propertyId ?? null;
    if (input.leaseId) {
      const lease = await Lease.findOne({ businessId: auth.businessId, _id: input.leaseId, deletedAt: null }).select('propertyId branchId leaseNo').lean();
      if (!lease) throw notFound(ERROR_CODES.NOT_FOUND, 'Lease not found');
      propertyId = propertyId ?? String(lease.propertyId);
      branchId = branchId ?? String(lease.branchId);
    }
    if (propertyId) {
      const p = await propertyRepository.getById(auth, propertyId, 'Property not found');
      branchId = branchId ?? String(p.branchId);
      label = p.propertyId;
    }
    if (input.projectUnitId) {
      const u = await ProjectUnit.findOne({ businessId: auth.businessId, _id: input.projectUnitId, deletedAt: null }).select('branchId unitNo block').lean();
      if (!u) throw notFound(ERROR_CODES.NOT_FOUND, 'Unit not found');
      branchId = branchId ?? String(u.branchId);
      label = label || (u.block ? `${u.block}-${u.unitNo}` : u.unitNo);
    }
    if (input.assigneeId && !(await memberRepository.isActiveMemberUser(auth, input.assigneeId))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Assignee is not an active member');
    if (input.vendorId) await vendorRepository.getById(auth, input.vendorId, 'Vendor not found');
    const priority = input.priority ?? 'NORMAL';
    const ticketNo = `MT-${String(await nextSequence(auth.businessId, 'ticket')).padStart(6, '0')}`;
    const status: MaintenanceStatus = input.assigneeId || input.vendorId ? 'ASSIGNED' : 'OPEN';
    const t = await ticketRepository.create(auth, {
      ...input,
      propertyId,
      ...(branchId ? { branchId } : {}),
      ticketNo,
      priority,
      status,
      dueAt: maintenanceDueAt(priority),
      history: [{ _id: randomUUID(), at: new Date(), from: null, to: status, by: auth.userId }],
      comments: [],
      searchText: searchBlob(ticketNo, input.title, label, input.reporterName, input.reporterPhone),
    });
    await activityService.record(auth, 'MAINTENANCE_REPORTED', `Maintenance ${ticketNo}: ${input.title}${label ? ` (${label})` : ''}`, refs(t));
    await auditService.record(auth, { action: 'maintenance.created', entityType: 'ticket', entityId: t._id, entityLabel: ticketNo, ip: meta.ip });
    await notifyAssignee(auth, t, 'Maintenance job assigned to you');
    return t;
  },

  async list(ctx: TenantContext, q: { q?: string; status?: string; priority?: string; vendorId?: string; propertyId?: string; leaseId?: string; assigneeId?: string; overdue?: boolean; open?: boolean; page: number; limit: number }) {
    const filter: Filter = {};
    if (q.q) filter.$and = searchBlob(q.q).split(' ').filter(Boolean).map((t) => ({ searchText: new RegExp(`(^|\\s)${escapeRegex(t)}`) }));
    if (q.status) filter.status = { $in: q.status.split(',') };
    else if (q.open) filter.status = { $in: OPEN_MAINTENANCE_STATUSES };
    if (q.priority) filter.priority = q.priority;
    if (q.vendorId) filter.vendorId = q.vendorId;
    if (q.propertyId) filter.propertyId = q.propertyId;
    if (q.leaseId) filter.leaseId = q.leaseId;
    if (q.assigneeId) filter.assigneeId = q.assigneeId;
    if (q.overdue) Object.assign(filter, { status: { $in: OPEN_MAINTENANCE_STATUSES }, dueAt: { $lt: new Date() } });
    return ticketRepository.list(ctx, filter, {
      page: q.page,
      limit: q.limit,
      sort: { dueAt: 1, _id: 1 },
      select: '-searchText -history',
      populate: [
        { path: 'propertyId', select: 'propertyId society block' },
        { path: 'vendorId', select: 'name mobileNumber' },
        { path: 'assigneeId', select: 'fullName' },
      ],
    });
  },

  async get(ctx: TenantContext, id: string) {
    const t = await MaintenanceTicket.findOne({ businessId: ctx.businessId, _id: id, deletedAt: null, ...branchFilter(ctx) })
      .populate({ path: 'propertyId', select: 'propertyId society block ownerId', options: { skipTenantGuard: true } })
      .populate({ path: 'vendorId', select: 'name mobileNumber companyName rating', options: { skipTenantGuard: true } })
      .populate({ path: 'assigneeId', select: 'fullName', options: { skipTenantGuard: true } })
      .populate({ path: 'leaseId', select: 'leaseNo tenantId', options: { skipTenantGuard: true } })
      .populate({ path: 'reporterClientId', select: 'fullName mobileNumber', options: { skipTenantGuard: true } })
      .lean<TicketDoc>();
    if (!t) throw notFound(ERROR_CODES.NOT_FOUND, 'Ticket not found');
    return t;
  },

  async summary(ctx: TenantContext) {
    const now = new Date();
    const base = { businessId: new Types.ObjectId(ctx.businessId), deletedAt: null, ...branchFilter(ctx) };
    const [byStatus, overdue, cost] = await Promise.all([
      MaintenanceTicket.aggregate<{ _id: MaintenanceStatus; n: number }>([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
      MaintenanceTicket.countDocuments({ ...base, status: { $in: OPEN_MAINTENANCE_STATUSES }, dueAt: { $lt: now } }),
      MaintenanceTicket.aggregate<{ _id: null; total: number; avgHours: number }>([
        { $match: { ...base, status: 'CLOSED', closedAt: { $gte: new Date(now.getTime() - 90 * 86_400_000) } } },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$actualCost', 0] } }, avgHours: { $avg: { $divide: [{ $subtract: [{ $ifNull: ['$resolvedAt', '$closedAt'] }, '$createdAt'] }, 3_600_000] } } } },
      ]),
    ]);
    const n = (s: MaintenanceStatus) => byStatus.find((x) => x._id === s)?.n ?? 0;
    return { open: OPEN_MAINTENANCE_STATUSES.reduce((s, x) => s + n(x), 0), overdue, resolved: n('RESOLVED'), closed90d: cost[0] ? Math.round(cost[0].total) : 0, avgResolutionHours: cost[0] ? Math.round(cost[0].avgHours) : null };
  },

  async update(auth: AuthContext, id: string, input: { title?: string; description?: string | null; category?: MaintenanceCategory; priority?: MaintenancePriority; assigneeId?: string | null; vendorId?: string | null; scheduledAt?: Date | null; estimatedCost?: number | null; chargeTo?: MaintenanceChargeTo; status?: MaintenanceStatus }) {
    const t = await ticketRepository.getById(auth, id, 'Ticket not found');
    if (t.status === 'CLOSED' || t.status === 'CANCELLED') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'This ticket is closed');
    if (input.assigneeId && !(await memberRepository.isActiveMemberUser(auth, input.assigneeId))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Assignee is not an active member');
    if (input.vendorId) await vendorRepository.getById(auth, input.vendorId, 'Vendor not found');
    const { status, ...fields } = input;
    const set: Filter = { ...fields };
    if (input.priority && input.priority !== t.priority) set.dueAt = maintenanceDueAt(input.priority, new Date(t.createdAt));
    let next = status;
    if (!next && t.status === 'OPEN' && (input.assigneeId || input.vendorId)) next = 'ASSIGNED';
    if (status === 'CLOSED') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Use "Close job" to close a ticket (it records the cost)');
    const push: Record<string, unknown> = {};
    if (next && next !== t.status) {
      if (!NEXT[t.status].includes(next)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `A ${t.status.toLowerCase()} ticket cannot become ${next.toLowerCase()}`);
      set.status = next;
      if (next === 'RESOLVED') set.resolvedAt = new Date();
      push.history = { _id: randomUUID(), at: new Date(), from: t.status, to: next, by: auth.userId };
    }
    const updated = await ticketRepository.update(auth, id, set, Object.keys(push).length ? { push } : {});
    if (input.assigneeId && input.assigneeId !== String(t.assigneeId ?? '')) await notifyAssignee(auth, updated, 'Maintenance job assigned to you');
    if (next && next !== t.status) await activityService.record(auth, 'MAINTENANCE_UPDATED', `Maintenance ${t.ticketNo}: ${t.status.toLowerCase()} → ${next.toLowerCase()}`, refs(t));
    return updated;
  },

  async comment(auth: AuthContext, id: string, input: { text: string; public?: boolean }) {
    await ticketRepository.getById(auth, id, 'Ticket not found');
    return ticketRepository.update(auth, id, {}, { push: { comments: { _id: randomUUID(), at: new Date(), text: input.text, by: auth.userId, byName: null, public: !!input.public } } });
  },

  /** Closes the job: records the actual cost as a maintenance expense and the vendor's rating. */
  async close(auth: AuthContext, id: string, input: { actualCost?: number; chargeTo?: MaintenanceChargeTo; vendorRating?: number | null; method?: PaymentMethod; date?: Date; note?: string | null }, meta: RequestMeta = {}) {
    const t = await ticketRepository.getById(auth, id, 'Ticket not found');
    if (t.status === 'CLOSED' || t.status === 'CANCELLED') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'This ticket is already closed');
    const cost = Math.round(input.actualCost ?? 0);
    const chargeTo = input.chargeTo ?? t.chargeTo;
    let expenseTransactionId: Types.ObjectId | null = null;
    if (cost > 0 && chargeTo !== 'NONE') {
      const cat = await TransactionCategory.findOne({ businessId: auth.businessId, key: 'MAINTENANCE', deletedAt: null }).select('_id').lean<{ _id: Types.ObjectId }>();
      if (cat) {
        const tx = await transactionService.create(auth, {
          type: 'EXPENSE',
          categoryId: String(cat._id),
          amount: cost,
          date: input.date ?? new Date(),
          method: input.method ?? 'CASH',
          propertyId: t.propertyId ? String(t.propertyId) : null,
          leaseId: t.leaseId ? String(t.leaseId) : null,
          description: `Maintenance ${t.ticketNo}: ${t.title} (charged to ${chargeTo.toLowerCase()})`,
          reference: t.ticketNo,
          branchId: String(t.branchId),
        }, meta);
        expenseTransactionId = tx._id as Types.ObjectId;
      }
    }
    const now = new Date();
    const updated = await ticketRepository.update(
      auth,
      id,
      { status: 'CLOSED', closedAt: now, resolvedAt: t.resolvedAt ?? now, actualCost: cost || null, chargeTo, vendorRating: input.vendorRating ?? null, expenseTransactionId },
      { push: { history: { _id: randomUUID(), at: now, from: t.status, to: 'CLOSED', by: auth.userId }, ...(input.note ? { comments: { _id: randomUUID(), at: now, text: input.note, by: auth.userId, public: true } } : {}) } },
    );
    if (t.vendorId) {
      const v = await Vendor.findOne({ businessId: auth.businessId, _id: t.vendorId }).select('rating ratingCount jobsDone').lean();
      if (v) {
        const set: Filter = { jobsDone: (v.jobsDone ?? 0) + 1 };
        if (input.vendorRating) {
          const count = (v.ratingCount ?? 0) + 1;
          set.ratingCount = count;
          set.rating = Math.round(((((v.rating ?? 0) * (count - 1)) + input.vendorRating) / count) * 10) / 10;
        }
        await Vendor.updateOne({ businessId: auth.businessId, _id: t.vendorId }, { $set: set, $inc: { version: 1 } });
      }
    }
    await activityService.record(auth, 'MAINTENANCE_UPDATED', `Maintenance ${t.ticketNo} closed${cost ? ` — cost ${formatPkr(cost)} charged to ${chargeTo.toLowerCase()}` : ''}`, refs(t));
    return updated;
  },

  /** Owner statement for maintenance on their properties (portal and owner page). */
  async forProperties(ctx: TenantContext, propertyIds: unknown[]) {
    return MaintenanceTicket.find({ businessId: ctx.businessId, deletedAt: null, propertyId: { $in: propertyIds } })
      .select('ticketNo title category priority status createdAt closedAt actualCost chargeTo propertyId')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  },

  /** Job: alerts assignees (or the owner) about tickets past their service level, once per ticket. */
  async alertOverdue(now = new Date()): Promise<number> {
    const late = await MaintenanceTicket.find({ deletedAt: null, status: { $in: OPEN_MAINTENANCE_STATUSES }, dueAt: { $lt: now } })
      .select('businessId ticketNo title priority assigneeId createdBy')
      .setOptions({ skipTenantGuard: true })
      .limit(500)
      .lean();
    for (const t of late) {
      const ctx = { businessId: String(t.businessId), userId: String(t.createdBy) } as TenantContext;
      await notificationService.notify(ctx, {
        userIds: [String(t.assigneeId ?? t.createdBy)],
        category: 'MAINTENANCE',
        title: 'Maintenance job is overdue',
        body: `${t.ticketNo}: ${t.title} (${t.priority.toLowerCase()}) is past its due time`,
        deepLink: `/maintenance?ticket=${t._id}`,
        dedupeKey: `maintenance-overdue:${t._id}`,
      });
    }
    return late.length;
  },

  /** Report from a portal (tenant / owner / buyer). */
  async fromPortal(ctx: TenantContext, input: { reporter: MaintenanceReporter; clientId?: string | null; name: string; phone?: string | null; propertyId?: string | null; leaseId?: string | null; projectUnitId?: string | null; title: string; description?: string | null; category?: MaintenanceCategory; priority?: MaintenancePriority; assigneeId?: string | null }) {
    const property = input.propertyId ? await Property.findOne({ businessId: ctx.businessId, _id: input.propertyId }).select('agentIds').lean() : null;
    const assignee = input.assigneeId ?? (property?.agentIds?.[0] ? String(property.agentIds[0]) : null);
    const auth = { ...ctx, permissions: [] } as unknown as AuthContext;
    const t = await this.create(auth, {
      propertyId: input.propertyId ?? null,
      leaseId: input.leaseId ?? null,
      projectUnitId: input.projectUnitId ?? null,
      title: input.title,
      description: input.description ?? null,
      category: input.category ?? 'GENERAL',
      priority: input.priority === 'URGENT' ? 'URGENT' : (input.priority ?? 'NORMAL'),
      reportedBy: input.reporter,
      reporterName: input.name,
      reporterPhone: input.phone ?? null,
      reporterClientId: input.clientId ?? null,
      assigneeId: assignee && (await memberRepository.isActiveMemberUser(auth, assignee)) ? assignee : null,
    });
    if (!t.assigneeId) await notificationService.notify(ctx, { userIds: [ctx.userId], category: 'MAINTENANCE', title: 'New maintenance request', body: `${t.ticketNo}: ${t.title} — from ${input.name}`, deepLink: `/maintenance?ticket=${t._id}` });
    return t;
  },
};
