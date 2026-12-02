import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { env } from '../../config/env';
import { storage } from '../../services/storage/storage';
import { sniffFileType } from '../../utils/fileSniff';
import { Schema, model, type Types } from 'mongoose';
import { z } from 'zod';
import { CHANGE_ORDER_STATUSES, CONTRACTOR_TRADES, ERROR_CODES, PERMISSIONS, WEATHER_CONDITIONS, type ChangeOrderStatus, type ContractorTrade, type WeatherCondition } from '@recrm/shared';
import { authOf } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { Project } from '../../models/Project';
import { nextSequence } from '../../models/Counter';
import { tenantFields, tenantGuardPlugin } from '../../models/plugins/tenant';
import { auditService } from '../../services/auditService';
import type { AuthContext } from '../../types/context';
import { badRequest, conflict } from '../../utils/AppError';
import { asyncHandler as h, sendSuccess } from '../../utils/http';
import { idParams, objectId, pagination } from '../../validators/common';
import { escapeRegex, found, oid, paged, q } from '../common';
import { webhookService } from '../integrations/webhooks';
import { approvalService, registerApprovalHandler } from '../work/service';

/* ═════════════ Models ═════════════ */

export interface ContractorDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  companyName?: string | null;
  trades: ContractorTrade[];
  mobileNumber?: string | null;
  email?: string | null;
  licenseNo?: string | null;
  active: boolean;
  notes?: string | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const contractorSchema = new Schema<ContractorDoc>(
  {
    ...tenantFields,
    name: { type: String, required: true, maxlength: 120 },
    companyName: { type: String, maxlength: 160, default: null },
    trades: { type: [{ type: String, enum: CONTRACTOR_TRADES }], default: [] },
    mobileNumber: { type: String, maxlength: 20, default: null },
    email: { type: String, maxlength: 160, default: null },
    licenseNo: { type: String, maxlength: 60, default: null },
    active: { type: Boolean, default: true },
    notes: { type: String, maxlength: 2000, default: null },
  },
  { timestamps: true, versionKey: false },
);
contractorSchema.index({ businessId: 1, active: 1, name: 1 });
contractorSchema.plugin(tenantGuardPlugin);
export const Contractor = model<ContractorDoc>('Contractor', contractorSchema, 'contractors');

export interface SiteReportDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  projectId: Types.ObjectId;
  /** Calendar day of the report (UTC midnight). One report per project per day. */
  date: Date;
  weather: WeatherCondition;
  workDone: string;
  labourCount: number;
  contractorIds: Types.ObjectId[];
  equipment?: string | null;
  materials?: string | null;
  issues?: string | null;
  safetyIncidents: number;
  /** Optional overall progress reading for the project on this day (0–100). */
  progressPct?: number | null;
  photoUrls: string[];
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
}
const reportSchema = new Schema<SiteReportDoc>(
  {
    ...tenantFields,
    projectId: { type: Schema.Types.ObjectId, required: true },
    date: { type: Date, required: true },
    weather: { type: String, enum: WEATHER_CONDITIONS, default: 'CLEAR' },
    workDone: { type: String, required: true, maxlength: 4000 },
    labourCount: { type: Number, min: 0, max: 100_000, default: 0 },
    contractorIds: { type: [Schema.Types.ObjectId], default: [] },
    equipment: { type: String, maxlength: 1000, default: null },
    materials: { type: String, maxlength: 1000, default: null },
    issues: { type: String, maxlength: 2000, default: null },
    safetyIncidents: { type: Number, min: 0, default: 0 },
    progressPct: { type: Number, min: 0, max: 100, default: null },
    photoUrls: { type: [String], default: [] },
  },
  { timestamps: true, versionKey: false },
);
reportSchema.index({ businessId: 1, projectId: 1, date: -1 }, { unique: true });
reportSchema.plugin(tenantGuardPlugin);
export const SiteReport = model<SiteReportDoc>('SiteReport', reportSchema, 'siteReports');

export interface ChangeOrderDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  projectId: Types.ObjectId;
  changeNo: string;
  title: string;
  description?: string | null;
  reason?: string | null;
  contractorId?: Types.ObjectId | null;
  /** Positive = extra cost, negative = saving (business currency). */
  costImpact: number;
  /** Days added (or removed) to the schedule. */
  timeImpactDays: number;
  status: ChangeOrderStatus;
  approvalId?: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
}
const changeSchema = new Schema<ChangeOrderDoc>(
  {
    ...tenantFields,
    projectId: { type: Schema.Types.ObjectId, required: true },
    changeNo: { type: String, required: true },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, maxlength: 4000, default: null },
    reason: { type: String, maxlength: 1000, default: null },
    contractorId: { type: Schema.Types.ObjectId, default: null },
    costImpact: { type: Number, default: 0 },
    timeImpactDays: { type: Number, default: 0 },
    status: { type: String, enum: CHANGE_ORDER_STATUSES, default: 'DRAFT' },
    approvalId: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: true, versionKey: false },
);
changeSchema.index({ businessId: 1, projectId: 1, createdAt: -1 });
changeSchema.index({ businessId: 1, changeNo: 1 }, { unique: true });
changeSchema.plugin(tenantGuardPlugin);
export const ChangeOrder = model<ChangeOrderDoc>('ChangeOrder', changeSchema, 'changeOrders');

/* ═════════════ Service ═════════════ */

const dayOf = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

async function assertProject(auth: AuthContext, projectId: string) {
  return found(await Project.findOne({ businessId: auth.businessId, _id: projectId }).select('name').lean<{ _id: Types.ObjectId; name: string }>(), 'Project');
}
async function assertContractors(auth: AuthContext, ids: string[]) {
  if (!ids.length) return;
  const n = await Contractor.countDocuments({ businessId: auth.businessId, _id: { $in: ids.map(oid) } });
  if (n !== new Set(ids).size) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Unknown contractor');
}

export const constructionService = {
  /* Contractors */
  listContractors(auth: AuthContext, x: { q?: string; active?: boolean }) {
    const f: Record<string, unknown> = { businessId: auth.businessId };
    if (x.q) f.$or = [{ name: new RegExp(escapeRegex(x.q), 'i') }, { companyName: new RegExp(escapeRegex(x.q), 'i') }];
    if (x.active !== undefined) f.active = x.active;
    return Contractor.find(f).sort({ active: -1, name: 1 }).limit(500).lean();
  },
  async saveContractor(auth: AuthContext, id: string | null, input: Partial<ContractorDoc>) {
    if (id) return found(await Contractor.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { ...input, updatedBy: oid(auth.userId) } }, { new: true, runValidators: true }).lean(), 'Contractor');
    return (await Contractor.create({ ...input, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId })).toObject();
  },

  /* Daily site reports */
  async listReports(auth: AuthContext, x: { projectId?: string; page: number; limit: number }) {
    const f: Record<string, unknown> = { businessId: auth.businessId };
    if (x.projectId) f.projectId = oid(x.projectId);
    const [items, total] = await Promise.all([SiteReport.find(f).sort({ date: -1 }).skip((x.page - 1) * x.limit).limit(x.limit).lean(), SiteReport.countDocuments(f)]);
    return { items, total };
  },
  async createReport(auth: AuthContext, input: Omit<SiteReportDoc, '_id' | 'businessId' | 'createdBy' | 'updatedBy' | 'createdAt' | 'projectId' | 'contractorIds'> & { projectId: string; contractorIds?: string[] }) {
    const project = await assertProject(auth, input.projectId);
    await assertContractors(auth, input.contractorIds ?? []);
    const date = dayOf(new Date(input.date));
    if (date.getTime() > Date.now() + 86_400_000) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'A site report cannot be dated in the future');
    if (input.photoUrls?.some((u) => !/^https:\/\//.test(u) && !u.startsWith('/api/files/'))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Photos must be uploaded files or https links');
    try {
      const doc = await SiteReport.create({ ...input, date, projectId: project._id, contractorIds: (input.contractorIds ?? []).map(oid), businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId });
      void webhookService.emit(auth.businessId, 'construction.report.submitted', { id: String(doc._id), projectId: String(project._id), date: date.toISOString().slice(0, 10), progressPct: input.progressPct ?? null }).catch(() => undefined);
      return doc.toObject();
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw conflict(ERROR_CODES.DUPLICATE_KEY, 'This project already has a report for that day — edit it instead');
      throw err;
    }
  },
  /** Site photos straight from the phone camera: images only (sniffed), stored under the tenant's key. */
  async addPhotos(auth: AuthContext, id: string, files: { buffer: Buffer; originalname: string }[]) {
    const r = found(await SiteReport.findOne({ businessId: auth.businessId, _id: id }).lean(), 'Report');
    if (!files.length) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Choose at least one photo');
    if (r.photoUrls.length + files.length > 30) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'A site report can hold up to 30 photos');
    const urls: string[] = [];
    for (const file of files) {
      const t = sniffFileType(file.buffer);
      if (!t || !t.mime.startsWith('image/')) throw badRequest(ERROR_CODES.INVALID_FILE, `Not a photo: ${file.originalname}`);
      const stored = await storage().put(`${auth.businessId}/site/${randomUUID()}.${t.ext}`, file.buffer, { mimeType: t.mime, isPrivate: false, resourceType: 'image' });
      if (stored.url) urls.push(stored.url);
    }
    return found(await SiteReport.findOneAndUpdate({ businessId: auth.businessId, _id: r._id }, { $push: { photoUrls: { $each: urls } }, $set: { updatedBy: oid(auth.userId) } }, { new: true }).lean(), 'Report');
  },

  async updateReport(auth: AuthContext, id: string, input: Partial<SiteReportDoc> & { contractorIds?: string[] }) {
    if (input.contractorIds) await assertContractors(auth, input.contractorIds);
    const { contractorIds, date: _d, projectId: _p, ...rest } = input as Record<string, unknown>;
    return found(await SiteReport.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { ...rest, ...(contractorIds ? { contractorIds: (contractorIds as string[]).map(oid) } : {}), updatedBy: oid(auth.userId) } }, { new: true, runValidators: true }).lean(), 'Report');
  },

  /* Change orders */
  async listChangeOrders(auth: AuthContext, x: { projectId?: string; status?: ChangeOrderStatus }) {
    const f: Record<string, unknown> = { businessId: auth.businessId };
    if (x.projectId) f.projectId = oid(x.projectId);
    if (x.status) f.status = x.status;
    return ChangeOrder.find(f).sort({ createdAt: -1 }).limit(500).lean();
  },
  async createChangeOrder(auth: AuthContext, input: { projectId: string; title: string; description?: string | null; reason?: string | null; contractorId?: string | null; costImpact: number; timeImpactDays: number }) {
    await assertProject(auth, input.projectId);
    if (input.contractorId) await assertContractors(auth, [input.contractorId]);
    const changeNo = `CO-${String(await nextSequence(auth.businessId, 'changeOrder')).padStart(4, '0')}`;
    const doc = await ChangeOrder.create({ ...input, projectId: oid(input.projectId), contractorId: input.contractorId ? oid(input.contractorId) : null, changeNo, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId });
    await auditService.record(auth, { action: 'change_order.created', entityType: 'changeOrder', entityId: doc._id, entityLabel: changeNo });
    return doc.toObject();
  },
  /** Sends a draft change order for approval (approval policy decides how many approvers). */
  async submitChangeOrder(auth: AuthContext, id: string) {
    const co = found(await ChangeOrder.findOne({ businessId: auth.businessId, _id: id }).lean(), 'Change order');
    if (co.status !== 'DRAFT' && co.status !== 'REJECTED') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Only draft or rejected change orders can be submitted');
    const project = await assertProject(auth, String(co.projectId));
    const approval = await approvalService.request(auth, {
      kind: 'CHANGE_ORDER',
      title: `${co.changeNo} · ${project.name}: ${co.title}`,
      description: co.description ?? null,
      amount: Math.abs(co.costImpact),
      subjectType: 'change_order',
      subjectId: String(co._id),
      details: { costImpact: co.costImpact, timeImpactDays: co.timeImpactDays, reason: co.reason ?? null },
    });
    return found(await ChangeOrder.findOneAndUpdate({ businessId: auth.businessId, _id: co._id }, { $set: { status: 'PENDING_APPROVAL', approvalId: approval._id, updatedBy: oid(auth.userId) } }, { new: true }).lean(), 'Change order');
  },
  async completeChangeOrder(auth: AuthContext, id: string) {
    const co = found(await ChangeOrder.findOne({ businessId: auth.businessId, _id: id }).lean(), 'Change order');
    if (co.status !== 'APPROVED') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Only approved change orders can be marked done');
    return ChangeOrder.findOneAndUpdate({ businessId: auth.businessId, _id: co._id }, { $set: { status: 'DONE', updatedBy: oid(auth.userId) } }, { new: true }).lean();
  },

  /** Per project: last report, labour trend, change orders and approved cost/time impact. */
  async summary(auth: AuthContext, projectId: string) {
    const project = await assertProject(auth, projectId);
    const [last, reports30, cos] = await Promise.all([
      SiteReport.findOne({ businessId: auth.businessId, projectId: project._id }).sort({ date: -1 }).lean(),
      SiteReport.find({ businessId: auth.businessId, projectId: project._id, date: { $gte: new Date(Date.now() - 30 * 86_400_000) } }).select('date labourCount safetyIncidents').lean(),
      ChangeOrder.find({ businessId: auth.businessId, projectId: project._id }).select('status costImpact timeImpactDays').lean(),
    ]);
    const approved = cos.filter((c) => c.status === 'APPROVED' || c.status === 'DONE');
    return {
      project: { _id: project._id, name: project.name },
      lastReport: last,
      reportsLast30Days: reports30.length,
      avgLabourLast30Days: reports30.length ? Math.round(reports30.reduce((s, r) => s + r.labourCount, 0) / reports30.length) : 0,
      safetyIncidentsLast30Days: reports30.reduce((s, r) => s + r.safetyIncidents, 0),
      changeOrders: { total: cos.length, pending: cos.filter((c) => c.status === 'PENDING_APPROVAL').length, approvedCostImpact: approved.reduce((s, c) => s + c.costImpact, 0), approvedTimeImpactDays: approved.reduce((s, c) => s + c.timeImpactDays, 0) },
    };
  },
};

registerApprovalHandler('change_order', {
  async onApproved(ctx, a) {
    await ChangeOrder.updateOne({ businessId: ctx.businessId, _id: a.subjectId }, { $set: { status: 'APPROVED' } });
  },
  async onRejected(ctx, a) {
    await ChangeOrder.updateOne({ businessId: ctx.businessId, _id: a.subjectId, status: 'PENDING_APPROVAL' }, { $set: { status: 'REJECTED' } });
  },
});

/* ═════════════ Routes (projects module) ═════════════ */

const text = (max: number) => z.string().trim().max(max);
const contractorBody = z.object({ name: text(120).min(2), companyName: text(160).nullable().optional(), trades: z.array(z.enum(CONTRACTOR_TRADES)).max(11).optional(), mobileNumber: text(20).nullable().optional(), email: z.string().trim().email().nullable().optional(), licenseNo: text(60).nullable().optional(), active: z.boolean().optional(), notes: text(2000).nullable().optional() }).strict();
const reportBody = z
  .object({
    projectId: objectId,
    date: z.coerce.date(),
    weather: z.enum(WEATHER_CONDITIONS).optional(),
    workDone: text(4000).min(3),
    labourCount: z.number().int().min(0).max(100_000).optional(),
    contractorIds: z.array(objectId).max(50).optional(),
    equipment: text(1000).nullable().optional(),
    materials: text(1000).nullable().optional(),
    issues: text(2000).nullable().optional(),
    safetyIncidents: z.number().int().min(0).max(1000).optional(),
    progressPct: z.number().min(0).max(100).nullable().optional(),
    photoUrls: z.array(text(1000)).max(30).optional(),
  })
  .strict();
const coBody = z.object({ projectId: objectId, title: text(200).min(3), description: text(4000).nullable().optional(), reason: text(1000).nullable().optional(), contractorId: objectId.nullable().optional(), costImpact: z.number().min(-1e12).max(1e12), timeImpactDays: z.number().int().min(-3650).max(3650) }).strict();

export const constructionRoutes = Router();
const r = constructionRoutes;
const read = requirePermission(PERMISSIONS.CONSTRUCTION_READ);
const manage = requirePermission(PERMISSIONS.CONSTRUCTION_MANAGE);

r.get('/contractors', read, validate({ query: z.object({ q: text(100).optional(), active: z.coerce.boolean().optional() }) }), h(async (req, res) => sendSuccess(res, await constructionService.listContractors(authOf(req), req.query as never))));
r.post('/contractors', manage, validate({ body: contractorBody }), h(async (req, res) => sendSuccess(res, await constructionService.saveContractor(authOf(req), null, req.body as never), { status: 201 })));
r.patch('/contractors/:id', manage, validate({ params: idParams, body: contractorBody.partial() }), h(async (req, res) => sendSuccess(res, await constructionService.saveContractor(authOf(req), req.params.id, req.body as never))));

const reportList = pagination.extend({ projectId: objectId.optional() });
r.get('/site-reports', read, validate({ query: reportList }), h(async (req, res) => {
  const x = q<z.infer<typeof reportList>>(req);
  paged(res, x.page, x.limit, await constructionService.listReports(authOf(req), x));
}));
r.post('/site-reports', manage, validate({ body: reportBody }), h(async (req, res) => sendSuccess(res, await constructionService.createReport(authOf(req), req.body as never), { status: 201, message: 'Site report saved' })));
const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.MAX_IMAGE_MB * 1024 * 1024, files: 10, fields: 5 } });
r.post('/site-reports/:id/photos', manage, validate({ params: idParams }), photoUpload.array('files', 10), h(async (req, res) => sendSuccess(res, await constructionService.addPhotos(authOf(req), req.params.id, (req.files as { buffer: Buffer; originalname: string }[]) ?? []), { message: 'Photos added' })));
r.patch('/site-reports/:id', manage, validate({ params: idParams, body: reportBody.omit({ projectId: true, date: true }).partial() }), h(async (req, res) => sendSuccess(res, await constructionService.updateReport(authOf(req), req.params.id, req.body as never))));

r.get('/change-orders', read, validate({ query: z.object({ projectId: objectId.optional(), status: z.enum(CHANGE_ORDER_STATUSES).optional() }) }), h(async (req, res) => sendSuccess(res, await constructionService.listChangeOrders(authOf(req), req.query as never))));
r.post('/change-orders', manage, validate({ body: coBody }), h(async (req, res) => sendSuccess(res, await constructionService.createChangeOrder(authOf(req), req.body), { status: 201 })));
r.post('/change-orders/:id/submit', manage, validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await constructionService.submitChangeOrder(authOf(req), req.params.id), { message: 'Sent for approval' })));
r.post('/change-orders/:id/complete', manage, validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await constructionService.completeChangeOrder(authOf(req), req.params.id))));
r.get('/construction/:id/summary', read, validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await constructionService.summary(authOf(req), req.params.id))));
