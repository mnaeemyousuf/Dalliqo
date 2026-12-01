import { Types } from 'mongoose';
import { ERROR_CODES, TRIAL_DAYS, TRIAL_PLAN, type BillingCycle, type Entitlements, type Module, type PlanKey, type SubscriptionState, type SubscriptionStatus } from '@recrm/shared';
import { Business, type BusinessDoc, type SubscriptionDoc } from '../models/Business';
import { BusinessMember } from '../models/BusinessMember';
import { accessService } from '../platform/accessService';
import { licenseService } from '../platform/licenseService';
import { Plan, PlatformSettings, type PlanDoc } from '../platform/models';
import type { AuthContext, TenantContext } from '../types/context';
import { badRequest, notFound } from '../utils/AppError';
import { auditService } from './auditService';
import { notificationService } from './notificationService';
import { tenantService } from './tenantService';

/**
 * A tenant's subscription: plan, status, period and billing history. What the plan allows is
 * worked out by the licensing engine (platform/licenseService), which every route consults, so the
 * rules are the same for the web app, the phone app and API keys. Billing itself (card / bank
 * collection) happens outside the app: platform staff record payments and plan changes, which is
 * what activates or renews a subscription. The engine is payment-provider ready: a gateway webhook
 * only needs to call setSubscription().
 */

export const subscriptionService = {
  /** Subscription of a new business: a trial of the sign-up plan. */
  newTrial(now = new Date(), plan: PlanKey = TRIAL_PLAN, days = TRIAL_DAYS): SubscriptionDoc {
    const trialEndsAt = new Date(now.getTime() + days * 86_400_000);
    return {
      plan,
      status: days > 0 ? 'TRIAL' : 'ACTIVE',
      cycle: null,
      trialEndsAt: days > 0 ? trialEndsAt : null,
      currentPeriodEnd: null,
      remindersSent: [],
      history: [{ _id: new Types.ObjectId(), type: 'TRIAL_STARTED', plan, periodEnd: days > 0 ? trialEndsAt : null, at: now }],
    };
  },

  /** Trial for a self-service sign-up, following the platform settings. */
  async signupTrial(now = new Date()): Promise<SubscriptionDoc> {
    const s = await PlatformSettings.findById('global').lean();
    const plan = s?.signupPlanKey ?? TRIAL_PLAN;
    const exists = await Plan.exists({ key: plan, active: true });
    return this.newTrial(now, exists ? plan : TRIAL_PLAN, s?.signupTrialDays ?? TRIAL_DAYS);
  },

  async state(businessId: string): Promise<SubscriptionState> {
    const e = await licenseService.effective(businessId);
    return { plan: e.plan, status: e.status };
  },

  forget(businessId: string) {
    licenseService.forget(businessId);
  },

  async entitlements(ctx: TenantContext): Promise<Entitlements> {
    const { tenantStatus: _t, graceDays: _g, addOns: _a, ...e } = await licenseService.effective(ctx.businessId);
    return e;
  },

  async hasModule(businessId: string, module: Module): Promise<boolean> {
    return (await licenseService.effective(businessId)).modules.includes(module);
  },

  assertModule: (ctx: TenantContext, module: Module) => licenseService.assertModule(ctx, module),
  assertWritable: (ctx: TenantContext) => licenseService.assertWritable(ctx),
  usage: (ctx: TenantContext) => licenseService.usage(ctx.businessId),

  /** Throws PLAN_LIMIT_REACHED when adding `adding` more would exceed the licence. */
  assertLimit: (ctx: TenantContext, kind: 'users' | 'branches' | 'storageMb', adding = 1) => licenseService.assertQuota(ctx, kind, adding),

  /** Plans a business can choose from (public, active), for the Subscription screen. */
  async publicPlans() {
    const rows = await Plan.find({ active: true, isPublic: true }).sort({ sortOrder: 1 }).lean<PlanDoc[]>();
    return rows.map((p) => ({ key: p.key, name: p.name, description: p.description ?? null, modules: p.modules, limits: p.limits, priceMonthly: p.priceMonthly, priceAnnual: p.priceAnnual, currency: p.currency, trialDays: p.trialDays, whiteLabel: p.whiteLabel }));
  },

  async get(ctx: TenantContext) {
    const business = await Business.findById(ctx.businessId).select('subscription').lean<BusinessDoc>();
    const planList = await this.publicPlans();
    return {
      ...(await this.entitlements(ctx)),
      cycle: business?.subscription?.cycle ?? null,
      usage: await licenseService.usage(ctx.businessId),
      history: [...(business?.subscription?.history ?? [])].reverse().slice(0, 50),
      plans: Object.fromEntries(planList.map((p) => [p.key, p])),
      planList,
    };
  },

  /** The owner asks for a plan; platform staff activate it once paid. */
  async requestChange(auth: AuthContext, plan: PlanKey, cycle: BillingCycle, note?: string) {
    if (!(await Plan.exists({ key: plan, active: true, isPublic: true }))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Unknown plan');
    await Business.updateOne(
      { _id: auth.businessId },
      { $push: { 'subscription.history': { _id: new Types.ObjectId(), type: 'UPGRADE_REQUESTED', plan, cycle, note: note ?? null, by: auth.userId, at: new Date() } } },
    );
    await auditService.record(auth, { action: 'subscription.change_requested', entityType: 'business', entityId: new Types.ObjectId(auth.businessId), changes: [{ field: 'plan', oldValue: null, newValue: `${plan} (${cycle})` }] });
    return this.get(auth);
  },

  // ── Platform administration (kept for the existing platform screen; see platform/) ──

  async isPlatformAdmin(userId: string): Promise<boolean> {
    return !!(await accessService.of(userId));
  },

  async assertPlatformAdmin(userId: string) {
    await accessService.assert(userId);
  },

  async listBusinesses(q: { q?: string; page: number; limit: number }) {
    const filter: Record<string, unknown> = q.q ? { name: new RegExp(q.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } : {};
    const [items, total] = await Promise.all([
      Business.find(filter).select('name subdomain city status subscription.plan subscription.status subscription.trialEndsAt subscription.currentPeriodEnd subscription.cycle createdAt').sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean<BusinessDoc[]>(),
      Business.countDocuments(filter),
    ]);
    const rows = [];
    for (const b of items) {
      const { tenantStatus, graceDays: _g, addOns: _a, features: _f, ...e } = await licenseService.effective(String(b._id));
      rows.push({ _id: b._id, name: b.name, subdomain: b.subdomain ?? null, url: tenantService.urlFor(b), city: b.city, createdAt: b.createdAt, tenantStatus, ...e, cycle: b.subscription?.cycle ?? null });
    }
    return { items: rows, total };
  },

  /** Gives a business a new address (agency.<base domain>). Old links stop working. */
  async setSubdomain(admin: Pick<AuthContext, 'userId'>, businessId: string, subdomain: string) {
    const b = await Business.findById(businessId).select('name subdomain').lean<BusinessDoc>();
    if (!b) throw notFound(ERROR_CODES.BUSINESS_NOT_FOUND, 'Business not found');
    const next = await tenantService.claim(subdomain, b.name, b._id);
    await Business.updateOne({ _id: b._id }, { $set: { subdomain: next } });
    tenantService.forget(b.subdomain);
    tenantService.forget(next);
    await auditService.record({ businessId, userId: admin.userId }, { action: 'business.subdomain_changed', entityType: 'business', entityId: b._id, entityLabel: b.name, changes: [{ field: 'subdomain', oldValue: b.subdomain ?? null, newValue: next }] });
    return { subdomain: next, url: tenantService.urlFor({ subdomain: next }) };
  },

  /** Activates / renews / changes a business's plan and records the payment. */
  async setSubscription(
    admin: Pick<AuthContext, 'userId'>,
    businessId: string,
    input: { plan: PlanKey; status: SubscriptionStatus; cycle?: BillingCycle | null; currentPeriodEnd?: Date | null; trialEndsAt?: Date | null; amount?: number | null; reference?: string | null; note?: string | null },
  ) {
    const business = await Business.findById(businessId).lean<BusinessDoc>();
    if (!business) throw notFound(ERROR_CODES.BUSINESS_NOT_FOUND, 'Business not found');
    if (!(await Plan.exists({ key: input.plan }))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `Unknown plan ${input.plan}`);
    const before = await licenseService.effective(businessId);
    const now = new Date();
    const event = {
      _id: new Types.ObjectId(),
      type: input.amount ? ('PAYMENT_RECORDED' as const) : input.status === 'CANCELLED' ? ('CANCELLED' as const) : ('PLAN_CHANGED' as const),
      plan: input.plan,
      cycle: input.cycle ?? null,
      amount: input.amount ?? null,
      reference: input.reference ?? null,
      note: input.note ?? null,
      periodEnd: input.currentPeriodEnd ?? input.trialEndsAt ?? null,
      by: new Types.ObjectId(admin.userId),
      at: now,
    };
    await Business.updateOne(
      { _id: businessId },
      {
        $set: {
          'subscription.plan': input.plan,
          'subscription.status': input.status,
          'subscription.cycle': input.cycle ?? null,
          'subscription.currentPeriodEnd': input.currentPeriodEnd ?? null,
          // A new period starts the renewal reminders again.
          'subscription.remindersSent': [],
          ...(input.trialEndsAt !== undefined ? { 'subscription.trialEndsAt': input.trialEndsAt } : {}),
        },
        $push: { 'subscription.history': event },
      },
    );
    this.forget(businessId);
    const ctx = { businessId, userId: admin.userId };
    await auditService.record(ctx, {
      action: 'subscription.updated',
      entityType: 'business',
      entityId: new Types.ObjectId(businessId),
      entityLabel: business.name,
      changes: [
        { field: 'plan', oldValue: before.plan, newValue: input.plan },
        { field: 'status', oldValue: before.status, newValue: input.status },
      ],
    });
    const owners = await BusinessMember.find({ businessId, role: 'OWNER', status: 'ACTIVE' }).select('userId').lean<{ userId: Types.ObjectId }[]>();
    const ownerIds = owners.length ? owners.map((m) => m.userId.toString()) : [String(business.ownerUserId)];
    const plan = await licenseService.plan(input.plan);
    await notificationService.notify(ctx, {
      userIds: ownerIds,
      category: 'SYSTEM',
      title: 'Subscription updated',
      body: `Your plan is now ${plan.name} (${input.status.toLowerCase()})${input.currentPeriodEnd ? ` until ${input.currentPeriodEnd.toISOString().slice(0, 10)}` : ''}.`,
      deepLink: '/settings?tab=subscription',
    });
    return this.entitlements({ businessId, userId: admin.userId } as TenantContext);
  },
};
