import { env } from '../config/env';
import { Types } from 'mongoose';
import { DEFAULT_FLAGS, ERROR_CODES } from '@recrm/shared';
import { AppError } from '../utils/AppError';
import { FeatureFlag, type FeatureFlagDoc } from './models';

/**
 * Feature flags read at run time. Value for a tenant: its own override if staff set one, else the
 * global default (limited to the listed plans when the flag names any). Cached briefly, so a change
 * reaches every app instance within the cache time without a redeploy.
 */
const TTL = env.PLATFORM_CACHE_MS;
let cache: { at: number; flags: FeatureFlagDoc[] } | null = null;

export const flagService = {
  async all(): Promise<FeatureFlagDoc[]> {
    if (cache && Date.now() - cache.at < TTL) return cache.flags;
    const flags = await FeatureFlag.find().sort({ key: 1 }).lean<FeatureFlagDoc[]>();
    cache = { at: Date.now(), flags };
    return flags;
  },

  forget() {
    cache = null;
  },

  valueFor(flag: Pick<FeatureFlagDoc, 'enabled' | 'tenants' | 'plans'>, businessId: string, plan?: string): boolean {
    const own = flag.tenants?.find((t) => String(t.businessId) === businessId);
    if (own) return own.enabled;
    if (!flag.enabled) return false;
    return !flag.plans?.length || (!!plan && flag.plans.includes(plan));
  },

  async effectiveFor(businessId: string, plan?: string): Promise<Record<string, boolean>> {
    const out: Record<string, boolean> = {};
    for (const f of await this.all()) out[f.key] = this.valueFor(f, businessId, plan);
    return out;
  },

  /** Unknown flags count as on (so a flag nobody created never switches a feature off). */
  async isEnabled(businessId: string | null | undefined, key: string, plan?: string): Promise<boolean> {
    const f = (await this.all()).find((x) => x.key === key);
    if (!f) return true;
    if (!businessId) return f.enabled;
    return this.valueFor(f, String(businessId), plan);
  },

  async assertEnabled(businessId: string | null | undefined, key: string, message = 'This feature is switched off') {
    if (!(await this.isEnabled(businessId, key))) throw new AppError(403, ERROR_CODES.FEATURE_DISABLED, message, { flag: key });
  },

  async seed(): Promise<number> {
    let created = 0;
    for (const f of DEFAULT_FLAGS) {
      const r = await FeatureFlag.updateOne({ key: f.key }, { $setOnInsert: { ...f, tenants: [], plans: [] } }, { upsert: true });
      if (r.upsertedCount) created++;
    }
    this.forget();
    return created;
  },

  async setTenant(key: string, businessId: string, enabled: boolean | null) {
    const bid = new Types.ObjectId(businessId);
    await FeatureFlag.updateOne({ key }, { $pull: { tenants: { businessId: bid } } });
    if (enabled !== null) await FeatureFlag.updateOne({ key }, { $push: { tenants: { businessId: bid, enabled } } });
    this.forget();
  },
};
