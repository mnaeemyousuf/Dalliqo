import { Router } from 'express';
import { Schema, model, type Types } from 'mongoose';
import { z } from 'zod';
import { ERROR_CODES, HOLDING_ENTRY_TYPES, HOLDING_STATUSES, PERMISSIONS, holdingFigures, type HoldingEntryType, type HoldingStatus } from '@recrm/shared';
import { authOf } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { tenantFields, tenantGuardPlugin } from '../../models/plugins/tenant';
import { auditService } from '../../services/auditService';
import type { AuthContext } from '../../types/context';
import { badRequest } from '../../utils/AppError';
import { asyncHandler as h, sendSuccess } from '../../utils/http';
import { idParams, objectId } from '../../validators/common';
import { found, oid } from '../common';

/* ═════════════ Models ═════════════ */

export interface HoldingDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  /** Optional link to a property or unit in the CRM. */
  propertyId?: Types.ObjectId | null;
  unitId?: Types.ObjectId | null;
  location?: string | null;
  assetType?: string | null;
  status: HoldingStatus;
  acquisitionDate: Date;
  acquisitionCost: number;
  /** Transfer fees, taxes, improvements — added to the invested amount. */
  capitalCosts: number;
  /** The business's (or investor's) share of the asset, percent. */
  ownershipPct: number;
  partners: { name: string; sharePct: number }[];
  valuations: { _id: Types.ObjectId; date: Date; value: number; source?: string | null; note?: string | null }[];
  saleDate?: Date | null;
  salePrice?: number | null;
  notes?: string | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const holdingSchema = new Schema<HoldingDoc>(
  {
    ...tenantFields,
    name: { type: String, required: true, maxlength: 160 },
    propertyId: { type: Schema.Types.ObjectId, default: null },
    unitId: { type: Schema.Types.ObjectId, default: null },
    location: { type: String, maxlength: 200, default: null },
    assetType: { type: String, maxlength: 60, default: null },
    status: { type: String, enum: HOLDING_STATUSES, default: 'HELD' },
    acquisitionDate: { type: Date, required: true },
    acquisitionCost: { type: Number, min: 0, required: true },
    capitalCosts: { type: Number, min: 0, default: 0 },
    ownershipPct: { type: Number, min: 0.01, max: 100, default: 100 },
    partners: { type: [new Schema({ name: { type: String, required: true, maxlength: 120 }, sharePct: { type: Number, min: 0, max: 100, required: true } }, { _id: false })], default: [] },
    valuations: { type: [new Schema({ date: { type: Date, required: true }, value: { type: Number, min: 0, required: true }, source: { type: String, maxlength: 120, default: null }, note: { type: String, maxlength: 500, default: null } })], default: [] },
    saleDate: { type: Date, default: null },
    salePrice: { type: Number, min: 0, default: null },
    notes: { type: String, maxlength: 4000, default: null },
  },
  { timestamps: true, versionKey: false },
);
holdingSchema.index({ businessId: 1, status: 1, name: 1 });
holdingSchema.plugin(tenantGuardPlugin);
export const Holding = model<HoldingDoc>('Holding', holdingSchema, 'holdings');

export interface HoldingEntryDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  holdingId: Types.ObjectId;
  type: HoldingEntryType;
  category: string;
  amount: number;
  date: Date;
  note?: string | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const entrySchema = new Schema<HoldingEntryDoc>(
  {
    ...tenantFields,
    holdingId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: HOLDING_ENTRY_TYPES, required: true },
    category: { type: String, required: true, maxlength: 60 },
    amount: { type: Number, min: 0, required: true },
    date: { type: Date, required: true },
    note: { type: String, maxlength: 500, default: null },
  },
  { timestamps: true, versionKey: false },
);
entrySchema.index({ businessId: 1, holdingId: 1, date: -1 });
entrySchema.plugin(tenantGuardPlugin);
export const HoldingEntry = model<HoldingEntryDoc>('HoldingEntry', entrySchema, 'holdingEntries');

/* ═════════════ Service ═════════════ */

export const FORMULAS = {
  totalInvested: 'acquisition cost + capital costs',
  currentValue: 'sale price if sold, else latest valuation, else total invested',
  netOperatingIncome: 'income − expenses recorded for the holding (whole period)',
  capitalGain: 'current value − total invested (unrealised until sold)',
  cashYieldPct: '(income − expenses over the last 12 months) ÷ total invested × 100',
  totalReturnPct: '(net operating income + capital gain) ÷ total invested × 100',
  yourShare: 'each figure × ownership % ÷ 100',
  disclaimer: 'Figures are arithmetic on the entries and valuations you recorded. They are not forecasts or guaranteed returns.',
};

async function figuresFor(auth: AuthContext, h: HoldingDoc) {
  const since = new Date(Date.now() - 365 * 86_400_000);
  const rows = await HoldingEntry.aggregate<{ _id: { type: string; recent: boolean }; sum: number }>([
    { $match: { businessId: oid(auth.businessId), holdingId: h._id } },
    { $group: { _id: { type: '$type', recent: { $gte: ['$date', since] } }, sum: { $sum: '$amount' } } },
  ]);
  const sum = (type: string, recentOnly: boolean) => rows.filter((r) => r._id.type === type && (!recentOnly || r._id.recent)).reduce((s, r) => s + r.sum, 0);
  const latest = [...h.valuations].sort((a, b) => +new Date(b.date) - +new Date(a.date))[0];
  const f = holdingFigures({ acquisitionCost: h.acquisitionCost, capitalCosts: h.capitalCosts, latestValuation: latest?.value ?? null, salePrice: h.status === 'SOLD' ? (h.salePrice ?? null) : null, income12: sum('INCOME', true), expense12: sum('EXPENSE', true), incomeAll: sum('INCOME', false), expenseAll: sum('EXPENSE', false) });
  const share = h.ownershipPct / 100;
  return { ...f, yourShare: { totalInvested: Math.round(f.totalInvested * share), currentValue: Math.round(f.currentValue * share), netOperatingIncome: Math.round(f.netOperatingIncome * share), capitalGain: Math.round(f.capitalGain * share) } };
}

function checkPartners(input: { ownershipPct?: number; partners?: { sharePct: number }[] }) {
  const total = (input.ownershipPct ?? 100) + (input.partners ?? []).reduce((s, p) => s + p.sharePct, 0);
  if (total > 100.001) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Ownership plus partner shares cannot exceed 100%');
}

export const portfolioService = {
  async list(auth: AuthContext) {
    const holdings = await Holding.find({ businessId: auth.businessId }).sort({ status: 1, name: 1 }).lean<HoldingDoc[]>();
    const items = [];
    for (const h of holdings) items.push({ ...h, figures: await figuresFor(auth, h) });
    const active = items.filter((i) => i.status !== 'SOLD');
    const totals = {
      holdings: items.length,
      totalInvested: active.reduce((s, i) => s + i.figures.yourShare.totalInvested, 0),
      currentValue: active.reduce((s, i) => s + i.figures.yourShare.currentValue, 0),
      netOperatingIncome: items.reduce((s, i) => s + i.figures.yourShare.netOperatingIncome, 0),
      capitalGain: items.reduce((s, i) => s + i.figures.yourShare.capitalGain, 0),
    };
    return { items, totals, formulas: FORMULAS };
  },

  async get(auth: AuthContext, id: string) {
    const h = found(await Holding.findOne({ businessId: auth.businessId, _id: id }).lean<HoldingDoc>(), 'Holding');
    const entries = await HoldingEntry.find({ businessId: auth.businessId, holdingId: h._id }).sort({ date: -1 }).limit(500).lean();
    return { ...h, entries, figures: await figuresFor(auth, h), formulas: FORMULAS };
  },

  async save(auth: AuthContext, id: string | null, input: Partial<HoldingDoc>) {
    checkPartners(input);
    if (input.status === 'SOLD' && (input.salePrice == null || !input.saleDate)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'A sold holding needs a sale price and date');
    const { valuations: _v, ...rest } = input;
    const doc = id
      ? found(await Holding.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { ...rest, updatedBy: oid(auth.userId) } }, { new: true, runValidators: true }).lean(), 'Holding')
      : (await Holding.create({ ...rest, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId })).toObject();
    await auditService.record(auth, { action: id ? 'holding.updated' : 'holding.created', entityType: 'holding', entityId: doc._id, entityLabel: doc.name });
    return this.get(auth, String(doc._id));
  },

  async addValuation(auth: AuthContext, id: string, v: { date: Date; value: number; source?: string | null; note?: string | null }) {
    found(await Holding.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $push: { valuations: v }, $set: { updatedBy: oid(auth.userId) } }).lean(), 'Holding');
    return this.get(auth, id);
  },

  async addEntry(auth: AuthContext, id: string, e: { type: HoldingEntryType; category: string; amount: number; date: Date; note?: string | null }) {
    const h = found(await Holding.findOne({ businessId: auth.businessId, _id: id }).select('_id').lean(), 'Holding');
    await HoldingEntry.create({ ...e, holdingId: h._id, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId });
    return this.get(auth, id);
  },

  async removeEntry(auth: AuthContext, id: string, entryId: string) {
    found(await HoldingEntry.findOneAndDelete({ businessId: auth.businessId, holdingId: oid(id), _id: entryId }).lean(), 'Entry');
    return this.get(auth, id);
  },

  async remove(auth: AuthContext, id: string) {
    const h = found(await Holding.findOneAndDelete({ businessId: auth.businessId, _id: id }).lean(), 'Holding');
    await HoldingEntry.deleteMany({ businessId: auth.businessId, holdingId: h._id });
    await auditService.record(auth, { action: 'holding.deleted', entityType: 'holding', entityId: h._id, entityLabel: h.name });
    return { deleted: true };
  },
};

/* ═════════════ Routes (/portfolio, module "portfolio") ═════════════ */

const text = (max: number) => z.string().trim().max(max);
const money = z.number().min(0).max(1e13);
const holdingBody = z
  .object({
    name: text(160).min(2),
    propertyId: objectId.nullable().optional(),
    unitId: objectId.nullable().optional(),
    location: text(200).nullable().optional(),
    assetType: text(60).nullable().optional(),
    status: z.enum(HOLDING_STATUSES).optional(),
    acquisitionDate: z.coerce.date(),
    acquisitionCost: money,
    capitalCosts: money.optional(),
    ownershipPct: z.number().min(0.01).max(100).optional(),
    partners: z.array(z.object({ name: text(120).min(1), sharePct: z.number().min(0).max(100) }).strict()).max(20).optional(),
    saleDate: z.coerce.date().nullable().optional(),
    salePrice: money.nullable().optional(),
    notes: text(4000).nullable().optional(),
  })
  .strict();

export const portfolioRoutes = Router();
const r = portfolioRoutes;
const read = requirePermission(PERMISSIONS.PORTFOLIO_READ);
const manage = requirePermission(PERMISSIONS.PORTFOLIO_MANAGE);
r.get('/portfolio', read, h(async (req, res) => sendSuccess(res, await portfolioService.list(authOf(req)))));
r.post('/portfolio', manage, validate({ body: holdingBody }), h(async (req, res) => sendSuccess(res, await portfolioService.save(authOf(req), null, req.body as never), { status: 201 })));
r.get('/portfolio/:id', read, validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await portfolioService.get(authOf(req), req.params.id))));
r.patch('/portfolio/:id', manage, validate({ params: idParams, body: holdingBody.partial() }), h(async (req, res) => sendSuccess(res, await portfolioService.save(authOf(req), req.params.id, req.body as never))));
r.delete('/portfolio/:id', manage, validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await portfolioService.remove(authOf(req), req.params.id))));
r.post('/portfolio/:id/valuations', manage, validate({ params: idParams, body: z.object({ date: z.coerce.date(), value: money, source: text(120).nullable().optional(), note: text(500).nullable().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await portfolioService.addValuation(authOf(req), req.params.id, req.body))));
r.post('/portfolio/:id/entries', manage, validate({ params: idParams, body: z.object({ type: z.enum(HOLDING_ENTRY_TYPES), category: text(60).min(2), amount: money, date: z.coerce.date(), note: text(500).nullable().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await portfolioService.addEntry(authOf(req), req.params.id, req.body))));
r.delete('/portfolio/:id/entries/:subId', manage, validate({ params: z.object({ id: objectId, subId: objectId }) }), h(async (req, res) => sendSuccess(res, await portfolioService.removeEntry(authOf(req), req.params.id, req.params.subId))));
