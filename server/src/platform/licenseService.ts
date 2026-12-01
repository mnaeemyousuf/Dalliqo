import { env } from '../config/env';
import { Types } from 'mongoose';
import {
  DEFAULT_PLAN_SEEDS,
  ERROR_CODES,
  PLANS,
  QUOTA_KINDS,
  effectiveStatus,
  isWritable,
  type Entitlements,
  type Module,
  type PlanLimits,
  type QuotaKind,
  type SubscriptionState,
  type TenantStatus,
} from '@recrm/shared';
import { Branch } from '../models/Branch';
import { Business, type BusinessDoc } from '../models/Business';
import { BusinessMember } from '../models/BusinessMember';
import { Client } from '../models/Client';
import { Document as DocumentAsset, PropertyMedia } from '../models/FileAsset';
import { Project } from '../models/Project';
import { Property } from '../models/Property';
import type { TenantContext } from '../types/context';
import { AppError } from '../utils/AppError';
import { Plan, type PlanDoc } from './models';
import { flagService } from './flagService';
import { dayKey, usageService } from './usageService';
import { AiUsage } from '../models/AiUsage';

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

/**
 * The licensing engine. A tenant's effective licence =
 *   its plan (stored in the database, editable by platform staff)
 *   + the add-ons it bought (modules and extra limits)
 *   + its custom licence (modules added / removed, limits replaced)
 *   with the subscription status worked out from the clock (trial end, period end, grace days).
 * Every API route asks this service (never the apps), so web, mobile and API keys get the same rules.
 */

const TTL = env.PLATFORM_CACHE_MS;
let plansCache: { at: number; byKey: Map<string, PlanDoc> } | null = null;
const tenantCache = new Map<string, { at: number; business: Pick<BusinessDoc, '_id' | 'status' | 'subscription' | 'name'> | null }>();

const LEGACY: SubscriptionState = { plan: 'ENTERPRISE', status: 'ACTIVE' };

/** Fallback when a plan key is unknown (deleted plan): the default seed, else the most limited default. */
function fallbackPlan(key: string): PlanDoc {
  const seed = DEFAULT_PLAN_SEEDS.find((p) => p.key === key) ?? DEFAULT_PLAN_SEEDS.find((p) => p.key === 'STARTER')!;
  return { ...seed, _id: new Types.ObjectId(), currency: 'PKR', active: true, addOns: [], createdAt: new Date(), updatedAt: new Date() } as unknown as PlanDoc;
}

export interface EffectiveLicense extends Entitlements {
  limits: Required<PlanLimits>;
  tenantStatus: TenantStatus;
  graceDays: number;
  addOns: string[];
}

export const licenseService = {
  async plans(): Promise<Map<string, PlanDoc>> {
    if (plansCache && Date.now() - plansCache.at < TTL) return plansCache.byKey;
    const rows = await Plan.find().lean<PlanDoc[]>();
    plansCache = { at: Date.now(), byKey: new Map(rows.map((p) => [p.key, p])) };
    return plansCache.byKey;
  },

  async plan(key: string): Promise<PlanDoc> {
    return (await this.plans()).get(key) ?? fallbackPlan(key);
  },

  forgetPlans() {
    plansCache = null;
  },

  forget(businessId: string) {
    tenantCache.delete(String(businessId));
  },

  async tenant(businessId: string) {
    const id = String(businessId);
    const hit = tenantCache.get(id);
    if (hit && Date.now() - hit.at < TTL) return hit.business;
    const business = Types.ObjectId.isValid(id) ? await Business.findById(id).select('status subscription name').lean<BusinessDoc>() : null;
    tenantCache.set(id, { at: Date.now(), business });
    return business;
  },

  /** Whether the tenant may use the system at all (suspended / closed tenants cannot). */
  async tenantStatus(businessId: string): Promise<TenantStatus> {
    return ((await this.tenant(businessId))?.status as TenantStatus) ?? 'CLOSED';
  },

  async assertTenantActive(businessId: string) {
    const status = await this.tenantStatus(businessId);
    if (status !== 'ACTIVE') {
      throw new AppError(403, ERROR_CODES.TENANT_SUSPENDED, status === 'CLOSED' ? 'This business account has been closed.' : 'This business account is suspended. Please contact support.', { status });
    }
  },

  /** Resolves plan + add-ons + custom licence + clock into the licence the API enforces. */
  async effective(businessId: string, now = Date.now()): Promise<EffectiveLicense> {
    const b = await this.tenant(businessId);
    const s = b?.subscription;
    const state: SubscriptionState = s?.plan && s?.status ? { plan: s.plan, status: s.status, cycle: s.cycle, trialEndsAt: s.trialEndsAt, currentPeriodEnd: s.currentPeriodEnd } : LEGACY;
    const plan = await this.plan(state.plan);
    const lic = s?.license ?? {};

    const modules = new Set<Module>(plan.modules);
    const limits = { ...Object.fromEntries(QUOTA_KINDS.map((k) => [k, null])), ...(plan.limits as object) } as Record<QuotaKind, number | null>;
    // Unknown limit fields on old plan documents count as unlimited.
    for (const k of QUOTA_KINDS) if (limits[k] === undefined) limits[k] = null;

    const addOnKeys = lic.addOns ?? [];
    for (const key of addOnKeys) {
      const a = plan.addOns?.find((x) => x.key === key);
      if (!a) continue;
      a.modules?.forEach((m) => modules.add(m));
      for (const [k, v] of Object.entries(a.limits ?? {})) {
        const kind = k as QuotaKind;
        if (typeof v === 'number' && limits[kind] !== null) limits[kind] = (limits[kind] ?? 0) + v;
      }
    }
    lic.addModules?.forEach((m) => modules.add(m));
    lic.removeModules?.forEach((m) => modules.delete(m));
    for (const [k, v] of Object.entries(lic.limits ?? {})) {
      if ((QUOTA_KINDS as readonly string[]).includes(k) && (v === null || typeof v === 'number')) limits[k as QuotaKind] = v;
    }
    // crm is the core: a licence can never remove it.
    modules.add('crm');

    const status = effectiveStatus(state, now, plan.graceDays ?? 7);
    const iso = (d?: Date | string | null) => (d ? new Date(d).toISOString() : null);
    const customLicense = !!(lic.addModules?.length || lic.removeModules?.length || (lic.limits && Object.keys(lic.limits).length) || addOnKeys.length);
    return {
      plan: state.plan,
      planName: plan.name,
      status,
      writable: isWritable(status),
      modules: [...modules],
      limits: limits as Required<PlanLimits>,
      trialEndsAt: iso(state.trialEndsAt),
      currentPeriodEnd: iso(state.currentPeriodEnd),
      whiteLabel: !!plan.whiteLabel,
      features: await flagService.effectiveFor(String(businessId), state.plan),
      customLicense,
      tenantStatus: ((b?.status as TenantStatus) ?? 'CLOSED'),
      graceDays: plan.graceDays ?? 7,
      addOns: addOnKeys,
    };
  },

  async assertModule(ctx: TenantContext, module: Module) {
    const e = await this.effective(ctx.businessId);
    if (!e.modules.includes(module)) {
      throw new AppError(403, ERROR_CODES.MODULE_NOT_IN_PLAN, `This feature is not included in your ${e.planName ?? e.plan} plan`, { module, plan: e.plan });
    }
  },

  async assertWritable(ctx: TenantContext) {
    const e = await this.effective(ctx.businessId);
    if (!e.writable) {
      throw new AppError(402, ERROR_CODES.SUBSCRIPTION_EXPIRED, 'Your subscription has ended. Renew it to add or change records — your data is safe and still readable.', { status: e.status });
    }
  },

  /** Current consumption of every quota. */
  async usage(businessId: string): Promise<Record<QuotaKind, number>> {
    const bid = new Types.ObjectId(String(businessId));
    const skip = { skipTenantGuard: true } as never;
    const bytes = (m: typeof PropertyMedia) =>
      m.aggregate<{ bytes: number }>([{ $match: { businessId: bid, deletedAt: null } }, { $group: { _id: null, bytes: { $sum: '$fileSize' } } }]).option(skip);
    const live = { businessId: bid, deletedAt: null };
    const [users, branches, media, docs, properties, clients, projects, api, ai] = await Promise.all([
      BusinessMember.countDocuments({ businessId: bid, status: 'ACTIVE' }).setOptions(skip),
      Branch.countDocuments({ businessId: bid, archivedAt: null, deletedAt: null }).setOptions(skip),
      bytes(PropertyMedia),
      bytes(DocumentAsset),
      Property.countDocuments(live).setOptions(skip),
      Client.countDocuments(live).setOptions(skip),
      Project.countDocuments(live).setOptions(skip),
      usageService.get(String(bid), dayKey('api')),
      AiUsage.countDocuments({ businessId: bid, createdAt: { $gte: monthStart() } }),
    ]);
    const total = (media[0]?.bytes ?? 0) + (docs[0]?.bytes ?? 0);
    return { users, branches, storageMb: Math.round((total / 1_048_576) * 10) / 10, properties, clients, projects, apiRequestsPerDay: api, aiCallsPerMonth: ai };
  },

  /** Throws when adding `adding` more of `kind` would pass the licence. */
  async assertQuota(ctx: TenantContext, kind: QuotaKind, adding = 1) {
    const e = await this.effective(ctx.businessId);
    const limit = e.limits[kind];
    if (limit === null || limit === undefined) return;
    const used = await this.usedOf(ctx.businessId, kind);
    if (used + adding > limit) {
      const what: Record<QuotaKind, string> = { users: 'users', branches: 'branches', storageMb: 'MB of storage', properties: 'properties', clients: 'clients', projects: 'projects', apiRequestsPerDay: 'API requests a day', aiCallsPerMonth: 'AI requests a month' };
      const legacy = kind === 'users' || kind === 'branches' || kind === 'storageMb';
      throw new AppError(legacy ? 403 : kind === 'apiRequestsPerDay' || kind === 'aiCallsPerMonth' ? 429 : 403, legacy ? ERROR_CODES.PLAN_LIMIT_REACHED : ERROR_CODES.QUOTA_EXCEEDED, `Your ${e.planName ?? e.plan} plan allows ${limit} ${what[kind]}. Upgrade to add more.`, { kind, limit, used });
    }
  },

  /** One quota's consumption (cheaper than usage() for hot paths). */
  async usedOf(businessId: string, kind: QuotaKind): Promise<number> {
    const bid = new Types.ObjectId(String(businessId));
    const skip = { skipTenantGuard: true } as never;
    const live = { businessId: bid, deletedAt: null };
    switch (kind) {
      case 'properties':
        return Property.countDocuments(live).setOptions(skip);
      case 'clients':
        return Client.countDocuments(live).setOptions(skip);
      case 'projects':
        return Project.countDocuments(live).setOptions(skip);
      case 'apiRequestsPerDay':
        return usageService.get(String(bid), dayKey('api'));
      case 'aiCallsPerMonth':
        return AiUsage.countDocuments({ businessId: bid, createdAt: { $gte: monthStart() } });
      default:
        return (await this.usage(String(bid)))[kind];
    }
  },

  /** Seeds the default plans that do not exist yet (never touches edited ones). */
  async seedPlans(): Promise<number> {
    let created = 0;
    for (const seed of DEFAULT_PLAN_SEEDS) {
      const r = await Plan.updateOne({ key: seed.key }, { $setOnInsert: { ...seed, currency: 'PKR', active: true, addOns: [] } }, { upsert: true });
      if (r.upsertedCount) created++;
    }
    this.forgetPlans();
    return created;
  },

  /** The default plans' definitions in the shape the old /subscription endpoint returned. */
  legacyPlans() {
    return PLANS;
  },
};
