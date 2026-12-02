import { Router } from 'express';
import { Schema, model, type Types } from 'mongoose';
import { z } from 'zod';
import { ASSOCIATION_MEMBER_STATUSES, ASSOCIATION_MEMBER_TYPES, COMPLAINT_STATUSES, DUES_STATUSES, ERROR_CODES, PERMISSIONS, type AssociationMemberStatus, type AssociationMemberType, type ComplaintStatus, type DuesStatus } from '@recrm/shared';
import { authOf } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { inquiryLimiter } from '../../middleware/rateLimiters';
import { validate } from '../../middleware/validate';
import { Business, type BusinessDoc } from '../../models/Business';
import { nextSequence } from '../../models/Counter';
import { tenantFields, tenantGuardPlugin } from '../../models/plugins/tenant';
import { auditService } from '../../services/auditService';
import { notificationService } from '../../services/notificationService';
import type { AuthContext, TenantContext } from '../../types/context';
import { badRequest, conflict, notFound } from '../../utils/AppError';
import { asyncHandler as h, sendSuccess } from '../../utils/http';
import { idParams, objectId, pagination } from '../../validators/common';
import { escapeRegex, found, membersWith, oid, paged, q } from '../common';
import { webhookService } from '../integrations/webhooks';
import { subscriptionService } from '../../services/subscriptionService';

const YEAR = 365 * 86_400_000;

/* ═════════════ Models ═════════════ */

export interface AssocSettingsDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  /** Membership categories with their annual fee (business currency). */
  categories: { key: string; name: string; annualFee: number }[];
  memberNoPrefix: string;
  /** Accept applications from the public website. */
  publicApplications: boolean;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const settingsSchema = new Schema<AssocSettingsDoc>(
  {
    ...tenantFields,
    categories: { type: [new Schema({ key: { type: String, required: true, maxlength: 30 }, name: { type: String, required: true, maxlength: 80 }, annualFee: { type: Number, min: 0, default: 0 } }, { _id: false })], default: [] },
    memberNoPrefix: { type: String, maxlength: 10, default: 'M' },
    publicApplications: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);
settingsSchema.index({ businessId: 1 }, { unique: true });
settingsSchema.plugin(tenantGuardPlugin);
export const AssocSettings = model<AssocSettingsDoc>('AssocSettings', settingsSchema, 'associationSettings');

export interface AssocMemberDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  memberNo?: string | null;
  type: AssociationMemberType;
  name: string;
  firmName?: string | null;
  category: string;
  mobileNumber: string;
  email?: string | null;
  city?: string | null;
  officeAddress?: string | null;
  registrationNo?: string | null;
  status: AssociationMemberStatus;
  joinedAt?: Date | null;
  expiresAt?: Date | null;
  verifiedAt?: Date | null;
  verifiedBy?: Types.ObjectId | null;
  /** Shown in the public directory (member consent). */
  publicListing: boolean;
  source: 'STAFF' | 'WEBSITE';
  notes?: string | null;
  createdBy?: Types.ObjectId | null;
  updatedBy?: Types.ObjectId | null;
}
const memberSchema = new Schema<AssocMemberDoc>(
  {
    businessId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    createdBy: { type: Schema.Types.ObjectId, default: null },
    updatedBy: { type: Schema.Types.ObjectId, default: null },
    memberNo: { type: String, maxlength: 30, default: null },
    type: { type: String, enum: ASSOCIATION_MEMBER_TYPES, default: 'INDIVIDUAL' },
    name: { type: String, required: true, maxlength: 120 },
    firmName: { type: String, maxlength: 160, default: null },
    category: { type: String, required: true, maxlength: 30 },
    mobileNumber: { type: String, required: true, maxlength: 20 },
    email: { type: String, maxlength: 160, default: null },
    city: { type: String, maxlength: 80, default: null },
    officeAddress: { type: String, maxlength: 300, default: null },
    registrationNo: { type: String, maxlength: 60, default: null },
    status: { type: String, enum: ASSOCIATION_MEMBER_STATUSES, default: 'APPLIED' },
    joinedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    verifiedAt: { type: Date, default: null },
    verifiedBy: { type: Schema.Types.ObjectId, default: null },
    publicListing: { type: Boolean, default: false },
    source: { type: String, enum: ['STAFF', 'WEBSITE'], default: 'STAFF' },
    notes: { type: String, maxlength: 2000, default: null },
  },
  { timestamps: true, versionKey: false },
);
memberSchema.index({ businessId: 1, status: 1, name: 1 });
memberSchema.index({ businessId: 1, memberNo: 1 }, { unique: true, partialFilterExpression: { memberNo: { $type: 'string' } } });
memberSchema.index({ businessId: 1, mobileNumber: 1 });
memberSchema.index({ status: 1, expiresAt: 1 });
memberSchema.plugin(tenantGuardPlugin);
export const AssocMember = model<AssocMemberDoc>('AssocMember', memberSchema, 'associationMembers');

export interface DuesDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  memberId: Types.ObjectId;
  period: string;
  amount: number;
  dueDate: Date;
  status: DuesStatus;
  paidAt?: Date | null;
  reference?: string | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const duesSchema = new Schema<DuesDoc>(
  {
    ...tenantFields,
    memberId: { type: Schema.Types.ObjectId, required: true },
    period: { type: String, required: true, maxlength: 20 },
    amount: { type: Number, min: 0, required: true },
    dueDate: { type: Date, required: true },
    status: { type: String, enum: DUES_STATUSES, default: 'DUE' },
    paidAt: { type: Date, default: null },
    reference: { type: String, maxlength: 80, default: null },
  },
  { timestamps: true, versionKey: false },
);
duesSchema.index({ businessId: 1, memberId: 1, period: 1 }, { unique: true });
duesSchema.index({ businessId: 1, status: 1, dueDate: 1 });
duesSchema.plugin(tenantGuardPlugin);
export const Dues = model<DuesDoc>('Dues', duesSchema, 'associationDues');

export interface AssocEventDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  title: string;
  description?: string | null;
  startsAt: Date;
  venue?: string | null;
  capacity?: number | null;
  fee: number;
  registrations: { memberId: Types.ObjectId; at: Date; checkedIn: boolean }[];
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const eventSchema = new Schema<AssocEventDoc>(
  {
    ...tenantFields,
    title: { type: String, required: true, maxlength: 160 },
    description: { type: String, maxlength: 4000, default: null },
    startsAt: { type: Date, required: true },
    venue: { type: String, maxlength: 200, default: null },
    capacity: { type: Number, min: 1, default: null },
    fee: { type: Number, min: 0, default: 0 },
    registrations: { type: [new Schema({ memberId: { type: Schema.Types.ObjectId, required: true }, at: { type: Date, required: true }, checkedIn: { type: Boolean, default: false } }, { _id: false })], default: [] },
  },
  { timestamps: true, versionKey: false },
);
eventSchema.index({ businessId: 1, startsAt: -1 });
eventSchema.plugin(tenantGuardPlugin);
export const AssocEvent = model<AssocEventDoc>('AssocEvent', eventSchema, 'associationEvents');

export interface CommitteeDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  description?: string | null;
  members: { memberId: Types.ObjectId; role: string }[];
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const committeeSchema = new Schema<CommitteeDoc>(
  {
    ...tenantFields,
    name: { type: String, required: true, maxlength: 120 },
    description: { type: String, maxlength: 2000, default: null },
    members: { type: [new Schema({ memberId: { type: Schema.Types.ObjectId, required: true }, role: { type: String, maxlength: 60, default: 'Member' } }, { _id: false })], default: [] },
  },
  { timestamps: true, versionKey: false },
);
committeeSchema.index({ businessId: 1, name: 1 });
committeeSchema.plugin(tenantGuardPlugin);
export const Committee = model<CommitteeDoc>('Committee', committeeSchema, 'associationCommittees');

export interface ComplaintDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  complaintNo: string;
  complainantMemberId?: Types.ObjectId | null;
  complainantName: string;
  againstMemberId?: Types.ObjectId | null;
  againstName?: string | null;
  subject: string;
  description: string;
  status: ComplaintStatus;
  resolution?: string | null;
  assignedTo?: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
}
const complaintSchema = new Schema<ComplaintDoc>(
  {
    ...tenantFields,
    complaintNo: { type: String, required: true },
    complainantMemberId: { type: Schema.Types.ObjectId, default: null },
    complainantName: { type: String, required: true, maxlength: 120 },
    againstMemberId: { type: Schema.Types.ObjectId, default: null },
    againstName: { type: String, maxlength: 160, default: null },
    subject: { type: String, required: true, maxlength: 200 },
    description: { type: String, required: true, maxlength: 5000 },
    status: { type: String, enum: COMPLAINT_STATUSES, default: 'OPEN' },
    resolution: { type: String, maxlength: 4000, default: null },
    assignedTo: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: true, versionKey: false },
);
complaintSchema.index({ businessId: 1, status: 1, createdAt: -1 });
complaintSchema.plugin(tenantGuardPlugin);
export const Complaint = model<ComplaintDoc>('Complaint', complaintSchema, 'associationComplaints');

/* ═════════════ Service ═════════════ */

async function settingsOf(ctx: TenantContext) {
  return (await AssocSettings.findOne({ businessId: ctx.businessId }).lean()) ?? { categories: [], memberNoPrefix: 'M', publicApplications: false };
}
async function memberOf(ctx: TenantContext, id: string) {
  return found(await AssocMember.findOne({ businessId: ctx.businessId, _id: id }).lean<AssocMemberDoc>(), 'Member');
}
const periodLabel = (from: Date) => `${from.getUTCFullYear()}-${String(from.getUTCFullYear() + 1).slice(2)}`;

export const associationService = {
  settings: settingsOf,
  async saveSettings(auth: AuthContext, input: { categories: AssocSettingsDoc['categories']; memberNoPrefix?: string; publicApplications?: boolean }) {
    const keys = input.categories.map((c) => c.key);
    if (new Set(keys).size !== keys.length) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Category keys must be unique');
    await AssocSettings.updateOne({ businessId: auth.businessId }, { $set: { ...input, updatedBy: oid(auth.userId) }, $setOnInsert: { createdBy: oid(auth.userId) } }, { upsert: true });
    return settingsOf(auth);
  },

  async list(auth: AuthContext, x: { page: number; limit: number; status?: AssociationMemberStatus; q?: string; category?: string }) {
    const f: Record<string, unknown> = { businessId: auth.businessId };
    if (x.status) f.status = x.status;
    if (x.category) f.category = x.category;
    if (x.q) {
      const re = new RegExp(escapeRegex(x.q), 'i');
      f.$or = [{ name: re }, { firmName: re }, { memberNo: re }, { mobileNumber: re }];
    }
    const [items, total] = await Promise.all([AssocMember.find(f).sort({ status: 1, name: 1 }).skip((x.page - 1) * x.limit).limit(x.limit).lean(), AssocMember.countDocuments(f)]);
    return { items, total };
  },

  async summary(auth: AuthContext) {
    const [byStatus, duesOpen, upcoming] = await Promise.all([
      AssocMember.aggregate<{ _id: string; n: number }>([{ $match: { businessId: oid(auth.businessId) } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
      Dues.aggregate<{ n: number; amount: number }>([{ $match: { businessId: oid(auth.businessId), status: 'DUE' } }, { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: '$amount' } } }]),
      AssocEvent.countDocuments({ businessId: auth.businessId, startsAt: { $gte: new Date() } }),
    ]);
    return { members: Object.fromEntries(byStatus.map((s) => [s._id, s.n])), duesOutstanding: { count: duesOpen[0]?.n ?? 0, amount: duesOpen[0]?.amount ?? 0 }, upcomingEvents: upcoming };
  },

  async get(auth: AuthContext, id: string) {
    const m = await memberOf(auth, id);
    const dues = await Dues.find({ businessId: auth.businessId, memberId: m._id }).sort({ dueDate: -1 }).lean();
    return { ...m, dues };
  },

  async create(ctx: TenantContext, input: Partial<AssocMemberDoc>, source: 'STAFF' | 'WEBSITE' = 'STAFF') {
    const s = await settingsOf(ctx);
    if (s.categories.length && !s.categories.some((c) => c.key === input.category)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Choose a membership category');
    if (await AssocMember.exists({ businessId: ctx.businessId, mobileNumber: input.mobileNumber, status: { $in: ['APPLIED', 'ACTIVE', 'LAPSED'] } })) throw conflict(ERROR_CODES.DUPLICATE_KEY, 'A member or application with this mobile number already exists');
    const doc = await AssocMember.create({ ...input, status: 'APPLIED', source, businessId: ctx.businessId, createdBy: source === 'STAFF' ? ctx.userId : null, updatedBy: source === 'STAFF' ? ctx.userId : null });
    const staff = await membersWith(ctx, PERMISSIONS.ASSOCIATION_MANAGE);
    await notificationService.notify(ctx, { userIds: staff, category: 'SYSTEM', title: 'New membership application', body: `${doc.name}${doc.firmName ? ` (${doc.firmName})` : ''}`, deepLink: `/association?member=${doc._id}` }).catch(() => undefined);
    return doc.toObject();
  },

  async update(auth: AuthContext, id: string, input: Partial<AssocMemberDoc>) {
    await memberOf(auth, id);
    const { status: _s, memberNo: _n, ...rest } = input;
    return found(await AssocMember.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { ...rest, updatedBy: oid(auth.userId) } }, { new: true, runValidators: true }).lean(), 'Member');
  },

  /** Verify + activate: member number, one-year term, first dues invoice. */
  async activate(auth: AuthContext, id: string) {
    const m = await memberOf(auth, id);
    if (m.status === 'ACTIVE') return this.get(auth, id);
    if (m.status === 'REJECTED') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Rejected applications cannot be activated; create a new application');
    const s = await settingsOf(auth);
    const now = new Date();
    const memberNo = m.memberNo ?? `${s.memberNoPrefix}-${String(await nextSequence(auth.businessId, 'associationMember')).padStart(5, '0')}`;
    const fee = s.categories.find((c) => c.key === m.category)?.annualFee ?? 0;
    await AssocMember.updateOne({ businessId: auth.businessId, _id: m._id }, { $set: { status: 'ACTIVE', memberNo, joinedAt: m.joinedAt ?? now, verifiedAt: now, verifiedBy: oid(auth.userId), expiresAt: new Date(now.getTime() + YEAR), updatedBy: oid(auth.userId) } });
    if (fee > 0) await Dues.updateOne({ businessId: auth.businessId, memberId: m._id, period: periodLabel(now) }, { $setOnInsert: { amount: fee, dueDate: new Date(now.getTime() + 14 * 86_400_000), status: 'DUE', createdBy: oid(auth.userId), updatedBy: oid(auth.userId) } }, { upsert: true });
    await auditService.record(auth, { action: 'association.member_activated', entityType: 'associationMember', entityId: m._id, entityLabel: `${memberNo} ${m.name}` });
    void webhookService.emit(auth.businessId, 'association.member.activated', { id: String(m._id), memberNo, category: m.category }).catch(() => undefined);
    return this.get(auth, id);
  },

  async setStatus(auth: AuthContext, id: string, status: 'SUSPENDED' | 'REJECTED' | 'LAPSED', note?: string | null) {
    const m = await memberOf(auth, id);
    await AssocMember.updateOne({ businessId: auth.businessId, _id: m._id }, { $set: { status, updatedBy: oid(auth.userId), ...(note ? { notes: `${m.notes ? `${m.notes}\n` : ''}${new Date().toISOString().slice(0, 10)} ${status}: ${note}` } : {}) } });
    await auditService.record(auth, { action: `association.member_${status.toLowerCase()}`, entityType: 'associationMember', entityId: m._id, entityLabel: m.name });
    return this.get(auth, id);
  },

  /** Renewal: next year's dues invoice; payment extends the term. */
  async renew(auth: AuthContext, id: string) {
    const m = await memberOf(auth, id);
    if (!['ACTIVE', 'LAPSED'].includes(m.status)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Only active or lapsed members can renew');
    const s = await settingsOf(auth);
    const from = m.expiresAt && m.expiresAt > new Date() ? m.expiresAt : new Date();
    const fee = s.categories.find((c) => c.key === m.category)?.annualFee ?? 0;
    await Dues.updateOne({ businessId: auth.businessId, memberId: m._id, period: periodLabel(from) }, { $setOnInsert: { amount: fee, dueDate: from, status: fee > 0 ? 'DUE' : 'WAIVED', createdBy: oid(auth.userId), updatedBy: oid(auth.userId) } }, { upsert: true });
    if (fee === 0) await this.extend(auth, m, from);
    return this.get(auth, id);
  },

  async extend(auth: AuthContext, m: AssocMemberDoc, from: Date) {
    await AssocMember.updateOne({ businessId: auth.businessId, _id: m._id }, { $set: { status: 'ACTIVE', expiresAt: new Date(from.getTime() + YEAR), updatedBy: oid(auth.userId) } });
  },

  async payDues(auth: AuthContext, duesId: string, input: { reference?: string | null; waive?: boolean }) {
    const d = found(await Dues.findOne({ businessId: auth.businessId, _id: duesId }).lean(), 'Dues');
    if (d.status !== 'DUE') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'These dues are already settled');
    await Dues.updateOne({ businessId: auth.businessId, _id: d._id }, { $set: { status: input.waive ? 'WAIVED' : 'PAID', paidAt: new Date(), reference: input.reference ?? null, updatedBy: oid(auth.userId) } });
    const m = await memberOf(auth, String(d.memberId));
    // Paying a renewal invoice (period starting at/after the current expiry) extends the term.
    if (m.expiresAt && d.dueDate >= new Date(m.expiresAt.getTime() - 86_400_000)) await this.extend(auth, m, m.expiresAt);
    else if (m.status === 'LAPSED') await this.extend(auth, m, new Date());
    await auditService.record(auth, { action: input.waive ? 'association.dues_waived' : 'association.dues_paid', entityType: 'associationMember', entityId: m._id, entityLabel: `${m.memberNo ?? m.name} ${d.period}` });
    return this.get(auth, String(m._id));
  },

  /** Job: memberships past their term lapse. */
  async lapseExpired(now = new Date()) {
    const r = await AssocMember.updateMany({ status: 'ACTIVE', expiresAt: { $lt: now } }, { $set: { status: 'LAPSED' } }).setOptions({ skipTenantGuard: true } as never);
    return r.modifiedCount;
  },

  /* Events */
  listEvents(auth: AuthContext) {
    return AssocEvent.find({ businessId: auth.businessId }).sort({ startsAt: -1 }).limit(200).lean();
  },
  async saveEvent(auth: AuthContext, id: string | null, input: Partial<AssocEventDoc>) {
    const { registrations: _r, ...rest } = input;
    if (id) return found(await AssocEvent.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { ...rest, updatedBy: oid(auth.userId) } }, { new: true, runValidators: true }).lean(), 'Event');
    return (await AssocEvent.create({ ...rest, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId })).toObject();
  },
  async register(auth: AuthContext, eventId: string, memberId: string) {
    const ev = found(await AssocEvent.findOne({ businessId: auth.businessId, _id: eventId }).lean(), 'Event');
    const m = await memberOf(auth, memberId);
    if (m.status !== 'ACTIVE') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Only active members can register');
    if (ev.registrations.some((r) => String(r.memberId) === memberId)) return ev;
    const updated = await AssocEvent.findOneAndUpdate(
      { businessId: auth.businessId, _id: ev._id, 'registrations.memberId': { $ne: m._id }, ...(ev.capacity ? { [`registrations.${ev.capacity - 1}`]: { $exists: false } } : {}) },
      { $push: { registrations: { memberId: m._id, at: new Date(), checkedIn: false } } },
      { new: true },
    ).lean();
    if (!updated) throw conflict(ERROR_CODES.VALIDATION_ERROR, 'This event is full');
    return updated;
  },
  async checkIn(auth: AuthContext, eventId: string, memberId: string) {
    return found(await AssocEvent.findOneAndUpdate({ businessId: auth.businessId, _id: eventId, 'registrations.memberId': oid(memberId) }, { $set: { 'registrations.$.checkedIn': true } }, { new: true }).lean(), 'Registration');
  },

  /* Committees */
  listCommittees(auth: AuthContext) {
    return Committee.find({ businessId: auth.businessId }).sort({ name: 1 }).lean();
  },
  async saveCommittee(auth: AuthContext, id: string | null, input: { name: string; description?: string | null; members: { memberId: string; role: string }[] }) {
    const ids = input.members.map((x) => x.memberId);
    if (ids.length && (await AssocMember.countDocuments({ businessId: auth.businessId, _id: { $in: ids.map(oid) }, status: 'ACTIVE' })) !== new Set(ids).size) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Committee members must be active members');
    const data = { ...input, members: input.members.map((x) => ({ memberId: oid(x.memberId), role: x.role })) };
    if (id) return found(await Committee.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { ...data, updatedBy: oid(auth.userId) } }, { new: true }).lean(), 'Committee');
    return (await Committee.create({ ...data, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId })).toObject();
  },

  /* Complaints */
  listComplaints(auth: AuthContext, status?: ComplaintStatus) {
    return Complaint.find({ businessId: auth.businessId, ...(status ? { status } : {}) }).sort({ createdAt: -1 }).limit(300).lean();
  },
  async createComplaint(auth: AuthContext, input: { complainantMemberId?: string | null; complainantName: string; againstMemberId?: string | null; againstName?: string | null; subject: string; description: string }) {
    for (const mid of [input.complainantMemberId, input.againstMemberId]) if (mid) await memberOf(auth, mid);
    const complaintNo = `CMP-${String(await nextSequence(auth.businessId, 'associationComplaint')).padStart(4, '0')}`;
    const doc = await Complaint.create({ ...input, complainantMemberId: input.complainantMemberId ? oid(input.complainantMemberId) : null, againstMemberId: input.againstMemberId ? oid(input.againstMemberId) : null, complaintNo, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId });
    return doc.toObject();
  },
  async updateComplaint(auth: AuthContext, id: string, input: { status?: ComplaintStatus; resolution?: string | null; assignedTo?: string | null }) {
    if ((input.status === 'RESOLVED' || input.status === 'DISMISSED') && !input.resolution) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Record the resolution or the reason for dismissal');
    const doc = found(await Complaint.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { ...input, assignedTo: input.assignedTo ? oid(input.assignedTo) : null, updatedBy: oid(auth.userId) } }, { new: true }).lean(), 'Complaint');
    await auditService.record(auth, { action: 'association.complaint_updated', entityType: 'associationComplaint', entityId: doc._id, entityLabel: doc.complaintNo });
    return doc;
  },

  /* Public (by website slug) */
  async siteBusiness(slug: string): Promise<BusinessDoc> {
    const b = await Business.findOne({ 'website.slug': slug.toLowerCase(), 'website.enabled': true, status: 'ACTIVE' }).lean<BusinessDoc>();
    if (!b) throw notFound(ERROR_CODES.NOT_FOUND, 'Not found');
    if (!(await subscriptionService.hasModule(String(b._id), 'association'))) throw notFound(ERROR_CODES.NOT_FOUND, 'Not found');
    return b;
  },
  async publicDirectory(slug: string, query?: string) {
    const b = await this.siteBusiness(slug);
    const f: Record<string, unknown> = { businessId: b._id, status: 'ACTIVE', publicListing: true };
    if (query) {
      const re = new RegExp(escapeRegex(query), 'i');
      f.$or = [{ name: re }, { firmName: re }, { city: re }, { memberNo: re }];
    }
    // Only directory fields: no phone numbers, e-mails or addresses unless the member listed publicly (firm details only).
    return AssocMember.find(f).select('memberNo name firmName city category expiresAt').sort({ name: 1 }).limit(500).lean();
  },
  async publicApply(slug: string, input: Partial<AssocMemberDoc>) {
    const b = await this.siteBusiness(slug);
    const s = await AssocSettings.findOne({ businessId: b._id }).lean();
    if (!s?.publicApplications) throw notFound(ERROR_CODES.NOT_FOUND, 'Applications are not open');
    const owner = String(b.ownerUserId);
    const m = await this.create({ businessId: String(b._id), userId: owner } as TenantContext, input, 'WEBSITE');
    return { received: true, reference: String(m._id).slice(-6).toUpperCase() };
  },
};

/* ═════════════ Routes ═════════════ */

const text = (max: number) => z.string().trim().max(max);
const phone = z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number');
const memberBody = z
  .object({
    type: z.enum(ASSOCIATION_MEMBER_TYPES).optional(),
    name: text(120).min(2),
    firmName: text(160).nullable().optional(),
    category: text(30).min(1),
    mobileNumber: phone,
    email: z.string().trim().email().nullable().optional(),
    city: text(80).nullable().optional(),
    officeAddress: text(300).nullable().optional(),
    registrationNo: text(60).nullable().optional(),
    publicListing: z.boolean().optional(),
    notes: text(2000).nullable().optional(),
  })
  .strict();

export const associationRoutes = Router();
const r = associationRoutes;
const read = requirePermission(PERMISSIONS.ASSOCIATION_READ);
const manage = requirePermission(PERMISSIONS.ASSOCIATION_MANAGE);
const list = pagination.extend({ status: z.enum(ASSOCIATION_MEMBER_STATUSES).optional(), q: text(100).optional(), category: text(30).optional() });

r.get('/association/settings', read, h(async (req, res) => sendSuccess(res, await associationService.settings(authOf(req)))));
r.put('/association/settings', manage, validate({ body: z.object({ categories: z.array(z.object({ key: z.string().trim().regex(/^[A-Z0-9_]{1,30}$/), name: text(80).min(1), annualFee: z.number().min(0).max(1e9) }).strict()).max(30), memberNoPrefix: z.string().trim().regex(/^[A-Z0-9]{1,10}$/).optional(), publicApplications: z.boolean().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await associationService.saveSettings(authOf(req), req.body))));
r.get('/association/summary', read, h(async (req, res) => sendSuccess(res, await associationService.summary(authOf(req)))));
r.get('/association/members', read, validate({ query: list }), h(async (req, res) => {
  const x = q<z.infer<typeof list>>(req);
  paged(res, x.page, x.limit, await associationService.list(authOf(req), x));
}));
r.post('/association/members', manage, validate({ body: memberBody }), h(async (req, res) => sendSuccess(res, await associationService.create(authOf(req), req.body as never), { status: 201 })));
r.get('/association/members/:id', read, validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await associationService.get(authOf(req), req.params.id))));
r.patch('/association/members/:id', manage, validate({ params: idParams, body: memberBody.partial() }), h(async (req, res) => sendSuccess(res, await associationService.update(authOf(req), req.params.id, req.body as never))));
r.post('/association/members/:id/activate', manage, validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await associationService.activate(authOf(req), req.params.id), { message: 'Member activated' })));
r.post('/association/members/:id/status', manage, validate({ params: idParams, body: z.object({ status: z.enum(['SUSPENDED', 'REJECTED', 'LAPSED']), note: text(500).nullable().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await associationService.setStatus(authOf(req), req.params.id, req.body.status, req.body.note))));
r.post('/association/members/:id/renew', manage, validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await associationService.renew(authOf(req), req.params.id))));
r.post('/association/dues/:id/pay', manage, validate({ params: idParams, body: z.object({ reference: text(80).nullable().optional(), waive: z.boolean().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await associationService.payDues(authOf(req), req.params.id, req.body))));

const eventBody = z.object({ title: text(160).min(2), description: text(4000).nullable().optional(), startsAt: z.coerce.date(), venue: text(200).nullable().optional(), capacity: z.number().int().min(1).max(100_000).nullable().optional(), fee: z.number().min(0).max(1e9).optional() }).strict();
r.get('/association/events', read, h(async (req, res) => sendSuccess(res, await associationService.listEvents(authOf(req)))));
r.post('/association/events', manage, validate({ body: eventBody }), h(async (req, res) => sendSuccess(res, await associationService.saveEvent(authOf(req), null, req.body as never), { status: 201 })));
r.patch('/association/events/:id', manage, validate({ params: idParams, body: eventBody.partial() }), h(async (req, res) => sendSuccess(res, await associationService.saveEvent(authOf(req), req.params.id, req.body as never))));
r.post('/association/events/:id/registrations', manage, validate({ params: idParams, body: z.object({ memberId: objectId }).strict() }), h(async (req, res) => sendSuccess(res, await associationService.register(authOf(req), req.params.id, req.body.memberId))));
r.post('/association/events/:id/check-in', manage, validate({ params: idParams, body: z.object({ memberId: objectId }).strict() }), h(async (req, res) => sendSuccess(res, await associationService.checkIn(authOf(req), req.params.id, req.body.memberId))));

const committeeBody = z.object({ name: text(120).min(2), description: text(2000).nullable().optional(), members: z.array(z.object({ memberId: objectId, role: text(60).min(1) }).strict()).max(100) }).strict();
r.get('/association/committees', read, h(async (req, res) => sendSuccess(res, await associationService.listCommittees(authOf(req)))));
r.post('/association/committees', manage, validate({ body: committeeBody }), h(async (req, res) => sendSuccess(res, await associationService.saveCommittee(authOf(req), null, req.body), { status: 201 })));
r.put('/association/committees/:id', manage, validate({ params: idParams, body: committeeBody }), h(async (req, res) => sendSuccess(res, await associationService.saveCommittee(authOf(req), req.params.id, req.body))));

r.get('/association/complaints', read, validate({ query: z.object({ status: z.enum(COMPLAINT_STATUSES).optional() }) }), h(async (req, res) => sendSuccess(res, await associationService.listComplaints(authOf(req), (req.query as { status?: ComplaintStatus }).status))));
r.post('/association/complaints', manage, validate({ body: z.object({ complainantMemberId: objectId.nullable().optional(), complainantName: text(120).min(2), againstMemberId: objectId.nullable().optional(), againstName: text(160).nullable().optional(), subject: text(200).min(3), description: text(5000).min(5) }).strict() }), h(async (req, res) => sendSuccess(res, await associationService.createComplaint(authOf(req), req.body), { status: 201 })));
r.patch('/association/complaints/:id', manage, validate({ params: idParams, body: z.object({ status: z.enum(COMPLAINT_STATUSES).optional(), resolution: text(4000).nullable().optional(), assignedTo: objectId.nullable().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await associationService.updateComplaint(authOf(req), req.params.id, req.body))));

/** Public: member directory and online applications on the association's website (rate limited). */
export const associationPublicRoutes = Router();
const slugParams = z.object({ slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/) });
associationPublicRoutes.get('/sites/:slug/members', validate({ params: slugParams, query: z.object({ q: text(100).optional() }) }), h(async (req, res) => sendSuccess(res, await associationService.publicDirectory(req.params.slug, (req.query as { q?: string }).q))));
associationPublicRoutes.post('/sites/:slug/membership-applications', inquiryLimiter, validate({ params: slugParams, body: memberBody.omit({ notes: true }) }), h(async (req, res) => sendSuccess(res, await associationService.publicApply(req.params.slug, req.body as never), { status: 201, message: 'Application received' })));

export type { DuesStatus };
