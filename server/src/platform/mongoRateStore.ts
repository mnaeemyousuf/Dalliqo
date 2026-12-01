import type { ClientRateLimitInfo, IncrementResponse, Options, Store } from 'express-rate-limit';
import { RateBucket } from './models';

/**
 * express-rate-limit store kept in MongoDB, shared by every API instance, so a limit on sign-in
 * or public forms holds when the API runs on several machines behind a load balancer. Buckets
 * expire by a TTL index. One atomic update per counted request — used only for the limiters that
 * guard credentials and public forms (low volume), not for the broad API ceiling.
 */
export class MongoRateStore implements Store {
  windowMs = 60_000;
  prefix: string;
  localKeys = false;

  constructor(prefix: string) {
    this.prefix = `rl:${prefix}:`;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const now = new Date();
    const id = this.prefix + key;
    // Reset an expired bucket, then count. Two steps keep the update atomic per bucket.
    await RateBucket.updateOne({ _id: id, resetAt: { $lte: now } }, { $set: { hits: 0, resetAt: new Date(now.getTime() + this.windowMs) } });
    const doc = await RateBucket.findOneAndUpdate(
      { _id: id },
      { $inc: { hits: 1 }, $setOnInsert: { resetAt: new Date(now.getTime() + this.windowMs) } },
      { upsert: true, new: true },
    ).lean();
    return { totalHits: doc?.hits ?? 1, resetTime: doc?.resetAt ?? new Date(now.getTime() + this.windowMs) };
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const doc = await RateBucket.findById(this.prefix + key).lean();
    return doc ? { totalHits: doc.hits, resetTime: doc.resetAt } : undefined;
  }

  async decrement(key: string): Promise<void> {
    await RateBucket.updateOne({ _id: this.prefix + key, hits: { $gt: 0 } }, { $inc: { hits: -1 } });
  }

  async resetKey(key: string): Promise<void> {
    await RateBucket.deleteOne({ _id: this.prefix + key });
  }
}
