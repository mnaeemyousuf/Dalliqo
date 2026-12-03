import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Router, type Request, type Response } from 'express';
import { Schema, model, type Types } from 'mongoose';
import { z } from 'zod';
import { ERROR_CODES, PERMISSIONS, WEBHOOK_EVENTS, type WebhookEvent } from '@recrm/shared';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { authOf } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { tenantFields, tenantGuardPlugin } from '../../models/plugins/tenant';
import { auditService } from '../../services/auditService';
import type { AuthContext } from '../../types/context';
import { badRequest } from '../../utils/AppError';
import { eventBus } from '../../utils/eventBus';
import { asyncHandler as h, sendSuccess } from '../../utils/http';
import { idParams } from '../../validators/common';
import { found, oid } from '../common';

/* ───────── Models ───────── */

export interface WebhookDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  url: string;
  events: WebhookEvent[];
  /** HMAC-SHA256 key; shown once when created. */
  secret: string;
  active: boolean;
  description?: string | null;
  failureCount: number;
  lastDeliveryAt?: Date | null;
  lastStatus?: number | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const webhookSchema = new Schema<WebhookDoc>(
  {
    ...tenantFields,
    url: { type: String, required: true, maxlength: 500 },
    events: { type: [{ type: String, enum: WEBHOOK_EVENTS }], default: [] },
    secret: { type: String, required: true, select: false },
    active: { type: Boolean, default: true },
    description: { type: String, maxlength: 200, default: null },
    failureCount: { type: Number, default: 0 },
    lastDeliveryAt: { type: Date, default: null },
    lastStatus: { type: Number, default: null },
  },
  { timestamps: true, versionKey: false },
);
webhookSchema.index({ businessId: 1, active: 1, events: 1 });
webhookSchema.plugin(tenantGuardPlugin);
export const Webhook = model<WebhookDoc>('Webhook', webhookSchema, 'webhooks');

export interface DeliveryDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  webhookId: Types.ObjectId;
  event: WebhookEvent;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'DELIVERED' | 'FAILED';
  attempts: number;
  nextAttemptAt?: Date | null;
  responseStatus?: number | null;
  error?: string | null;
  createdAt: Date;
}
const deliverySchema = new Schema<DeliveryDoc>(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    webhookId: { type: Schema.Types.ObjectId, required: true },
    event: { type: String, enum: WEBHOOK_EVENTS, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['PENDING', 'DELIVERED', 'FAILED'], default: 'PENDING' },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: () => new Date() },
    responseStatus: { type: Number, default: null },
    error: { type: String, maxlength: 300, default: null },
  },
  { timestamps: true, versionKey: false },
);
deliverySchema.index({ status: 1, nextAttemptAt: 1 });
deliverySchema.index({ businessId: 1, webhookId: 1, createdAt: -1 });
deliverySchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 86_400 });
deliverySchema.plugin(tenantGuardPlugin);
export const WebhookDelivery = model<DeliveryDoc>('WebhookDelivery', deliverySchema, 'webhookDeliveries');

/* ───────── Transport (SSRF-safe) ───────── */

const PRIVATE_V4 = [/^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
  }
  return PRIVATE_V4.some((r) => r.test(ip));
}

/** https only (http to localhost only outside production); the host must not resolve to a private network. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Enter a valid URL');
  }
  if (u.username || u.password) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'URLs with credentials are not allowed');
  if (u.protocol !== 'https:') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Webhook URLs must use https');
  const addrs = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'The webhook host could not be resolved');
  if (addrs.some((a) => isPrivateAddress(a.address))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Webhook URLs must point to a public address');
  return u;
}

export type WebhookTransport = (url: string, body: string, headers: Record<string, string>) => Promise<number>;
const defaultTransport: WebhookTransport = async (url, body, headers) => {
  await assertPublicUrl(url); // re-checked at delivery time (DNS may have changed)
  const r = await fetch(url, { method: 'POST', body, headers, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  return r.status;
};
let transport: WebhookTransport = defaultTransport;
/** Tests only. */
export function useWebhookTransport(t: WebhookTransport | null) {
  transport = t ?? defaultTransport;
}

export const signBody = (secret: string, timestamp: string, body: string) => createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');

const BACKOFF_MIN = [0, 1, 5, 30, 120, 720];
const MAX_ATTEMPTS = BACKOFF_MIN.length;

async function attempt(d: DeliveryDoc): Promise<void> {
  const hook = await Webhook.findOne({ businessId: d.businessId, _id: d.webhookId }).select('+secret').lean<WebhookDoc>();
  if (!hook || !hook.active) {
    await WebhookDelivery.updateOne({ businessId: d.businessId, _id: d._id }, { $set: { status: 'FAILED', error: 'Webhook removed or paused' } });
    return;
  }
  const body = JSON.stringify({ id: String(d._id), event: d.event, createdAt: d.createdAt, data: d.payload });
  const ts = String(Math.floor(Date.now() / 1000));
  let status = 0;
  let error: string | null = null;
  try {
    status = await transport(hook.url, body, {
      'Content-Type': 'application/json',
      'User-Agent': 'Stateown-Webhooks/1',
      'X-Stateown-Event': d.event,
      'X-Stateown-Delivery': String(d._id),
      'X-Stateown-Timestamp': ts,
      'X-Stateown-Signature': `sha256=${signBody(hook.secret, ts, body)}`,
    });
  } catch (err) {
    error = ((err as Error).message ?? 'Request failed').slice(0, 300);
  }
  const ok = status >= 200 && status < 300;
  const attempts = d.attempts + 1;
  const done = ok || attempts >= MAX_ATTEMPTS;
  await WebhookDelivery.updateOne(
    { businessId: d.businessId, _id: d._id },
    { $set: { status: ok ? 'DELIVERED' : done ? 'FAILED' : 'PENDING', attempts, responseStatus: status || null, error: ok ? null : error ?? `HTTP ${status}`, nextAttemptAt: done ? null : new Date(Date.now() + BACKOFF_MIN[attempts] * 60_000) } },
  );
  await Webhook.updateOne({ businessId: d.businessId, _id: hook._id }, ok ? { $set: { failureCount: 0, lastDeliveryAt: new Date(), lastStatus: status } } : { $inc: { failureCount: 1 }, $set: { lastDeliveryAt: new Date(), lastStatus: status || null } });
}

export const webhookService = {
  /** Queues an event for every active subscription of the business (fire-and-forget for callers). */
  async emit(businessId: string, event: WebhookEvent, data: Record<string, unknown>): Promise<number> {
    const hooks = await Webhook.find({ businessId: oid(businessId), active: true, events: event }).select('_id').lean();
    if (!hooks.length) return 0;
    const docs = await WebhookDelivery.insertMany(hooks.map((w) => ({ businessId: oid(businessId), webhookId: w._id, event, payload: data })));
    for (const d of docs) void attempt(d.toObject() as DeliveryDoc).catch((err) => logger.warn({ err }, 'Webhook delivery failed'));
    return docs.length;
  },

  /** Retries due deliveries (scheduler / cron). */
  async retryDue(limit = 100): Promise<number> {
    const due = await WebhookDelivery.find({ status: 'PENDING', attempts: { $gt: 0 }, nextAttemptAt: { $lte: new Date() } })
      .setOptions({ skipTenantGuard: true } as never)
      .limit(limit)
      .lean<DeliveryDoc[]>();
    for (const d of due) await attempt(d).catch((err) => logger.warn({ err }, 'Webhook retry failed'));
    return due.length;
  },

  async list(auth: AuthContext) {
    return Webhook.find({ businessId: auth.businessId }).sort({ createdAt: -1 }).lean();
  },

  async create(auth: AuthContext, input: { url: string; events: WebhookEvent[]; description?: string | null }) {
    await assertPublicUrl(input.url);
    if ((await Webhook.countDocuments({ businessId: auth.businessId })) >= 20) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'At most 20 webhooks per business');
    const secret = `whsec_${randomBytes(24).toString('base64url')}`;
    const doc = await Webhook.create({ businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId, url: input.url, events: input.events, description: input.description ?? null, secret });
    await auditService.record(auth, { action: 'webhook.created', entityType: 'webhook', entityId: doc._id, entityLabel: input.url });
    const { secret: _s, ...rest } = doc.toObject();
    return { ...rest, secret }; // shown once
  },

  async update(auth: AuthContext, id: string, input: { url?: string; events?: WebhookEvent[]; active?: boolean; description?: string | null }) {
    if (input.url) await assertPublicUrl(input.url);
    const doc = found(await Webhook.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { ...input, updatedBy: auth.userId, ...(input.active ? { failureCount: 0 } : {}) } }, { new: true }).lean(), 'Webhook');
    await auditService.record(auth, { action: 'webhook.updated', entityType: 'webhook', entityId: doc._id, entityLabel: doc.url });
    return doc;
  },

  async remove(auth: AuthContext, id: string) {
    const doc = found(await Webhook.findOneAndDelete({ businessId: auth.businessId, _id: id }).lean(), 'Webhook');
    await auditService.record(auth, { action: 'webhook.deleted', entityType: 'webhook', entityId: doc._id, entityLabel: doc.url });
    return { deleted: true };
  },

  async deliveries(auth: AuthContext, id: string) {
    found(await Webhook.exists({ businessId: auth.businessId, _id: id }), 'Webhook');
    return WebhookDelivery.find({ businessId: auth.businessId, webhookId: oid(id) }).sort({ createdAt: -1 }).limit(50).lean();
  },

  async test(auth: AuthContext, id: string) {
    found(await Webhook.exists({ businessId: auth.businessId, _id: id }), 'Webhook');
    const [d] = await WebhookDelivery.insertMany([{ businessId: oid(auth.businessId), webhookId: oid(id), event: 'client.created', payload: { test: true, message: 'Test delivery from Stateown' } }]);
    await attempt(d.toObject() as DeliveryDoc);
    return WebhookDelivery.findOne({ businessId: auth.businessId, _id: d._id }).lean();
  },
};

/** Existing domain events that map onto webhook events (ids and labels only). */
const BUS_MAP: Partial<Record<string, WebhookEvent>> = { 'client.created': 'client.created', 'property.created': 'property.created', 'deal.created': 'deal.created', 'transaction.created': 'transaction.created' };
let unsubscribe: (() => void) | null = null;
export function startWebhookBridge() {
  if (unsubscribe || env.NODE_ENV === 'test') return;
  unsubscribe = eventBus.subscribe((e) => {
    const ev = BUS_MAP[e.name];
    if (ev) void webhookService.emit(e.businessId, ev, { id: e.entityId, entity: e.entity, version: e.version ?? null }).catch(() => undefined);
  });
}

/* ───────── Routes: /webhooks (settings:manage + api module) ───────── */

export const webhookRoutes = Router();
const w = webhookRoutes;
const body = z.object({ url: z.string().trim().url().max(500), events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length), description: z.string().trim().max(200).nullable().optional() }).strict();
w.use('/webhooks', requirePermission(PERMISSIONS.SETTINGS_MANAGE));
w.get('/webhooks', h(async (req: Request, res: Response) => sendSuccess(res, await webhookService.list(authOf(req)))));
w.get('/webhooks/events', h(async (_req, res) => sendSuccess(res, WEBHOOK_EVENTS)));
w.post('/webhooks', validate({ body }), h(async (req, res) => sendSuccess(res, await webhookService.create(authOf(req), req.body), { status: 201, message: 'Webhook created — copy the signing secret now' })));
w.patch('/webhooks/:id', validate({ params: idParams, body: body.partial().extend({ active: z.boolean().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await webhookService.update(authOf(req), req.params.id, req.body))));
w.delete('/webhooks/:id', validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await webhookService.remove(authOf(req), req.params.id))));
w.get('/webhooks/:id/deliveries', validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await webhookService.deliveries(authOf(req), req.params.id))));
w.post('/webhooks/:id/test', validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await webhookService.test(authOf(req), req.params.id))));

export { randomUUID };
