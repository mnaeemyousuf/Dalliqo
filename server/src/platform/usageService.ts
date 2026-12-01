import { Types } from 'mongoose';
import { logger } from '../config/logger';
import { Business } from '../models/Business';
import { UsageCounter } from './models';

/**
 * Per-tenant counters (API requests per day, all requests per day, AI calls per month). Counting
 * happens in memory and is written in one bulk upsert every few seconds, so a busy API does not
 * pay a database write per request. Reads add the not-yet-flushed part, so quotas stay exact on
 * one instance; across several instances they can lag by one flush interval (documented).
 */
const pending = new Map<string, number>();
const lastSeen = new Map<string, number>();
const FLUSH_MS = 10_000;
const ACTIVE_MS = 5 * 60_000;
let timer: NodeJS.Timeout | null = null;

export const dayKey = (prefix: string, d = new Date()) => `${prefix}:${d.toISOString().slice(0, 10)}`;
export const monthKey = (prefix: string, d = new Date()) => `${prefix}:${d.toISOString().slice(0, 7)}`;

export const usageService = {
  track(businessId: string, key: string, n = 1) {
    const k = `${businessId}|${key}`;
    pending.set(k, (pending.get(k) ?? 0) + n);
    if (!timer) {
      timer = setInterval(() => void usageService.flush(), FLUSH_MS);
      timer.unref();
    }
  },

  /** Counts a request of a tenant and keeps "last active" fresh (at most one write per 5 minutes). */
  request(businessId: string) {
    this.track(businessId, dayKey('requests'));
    const now = Date.now();
    if ((lastSeen.get(businessId) ?? 0) + ACTIVE_MS < now) {
      lastSeen.set(businessId, now);
      void Business.updateOne({ _id: businessId }, { $set: { lastActiveAt: new Date(now) } }).catch(() => undefined);
    }
  },

  async get(businessId: string, key: string): Promise<number> {
    const doc = await UsageCounter.findOne({ businessId, key }).select('count').lean();
    return (doc?.count ?? 0) + (pending.get(`${businessId}|${key}`) ?? 0);
  },

  async flush(): Promise<void> {
    if (!pending.size) return;
    const batch = [...pending.entries()];
    pending.clear();
    const ops = batch.map(([k, n]) => {
      const [businessId, key] = k.split('|');
      return { updateOne: { filter: { businessId: new Types.ObjectId(businessId), key }, update: { $inc: { count: n } }, upsert: true } };
    });
    try {
      await UsageCounter.bulkWrite(ops, { ordered: false });
    } catch (err) {
      // Put the counts back so they are not lost; the next flush retries.
      for (const [k, n] of batch) pending.set(k, (pending.get(k) ?? 0) + n);
      logger.warn({ err }, 'Usage counter flush failed');
    }
  },

  /** Requests per tenant for the last `days` days (platform consumption view). */
  async series(businessId: string, prefix: string, days = 30) {
    const keys = Array.from({ length: days }, (_, i) => dayKey(prefix, new Date(Date.now() - i * 86_400_000)));
    const rows = await UsageCounter.find({ businessId, key: { $in: keys } }).select('key count').lean();
    return keys.reverse().map((k) => ({ day: k.split(':')[1], count: (rows.find((r) => r.key === k)?.count ?? 0) + (pending.get(`${businessId}|${k}`) ?? 0) }));
  },

  stop() {
    if (timer) clearInterval(timer);
    timer = null;
  },
};
