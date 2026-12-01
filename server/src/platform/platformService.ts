import { randomBytes } from 'node:crypto';
import { promises as dns } from 'node:dns';
import mongoose, { Types } from 'mongoose';
import {
  ERROR_CODES,
  HEX_COLOR,
  PLAN_KEY_PATTERN,
  ROLES,
  type AnnouncementLevel,
  type BillingCycle,
  type Branding,
  type LicenseOverride,
  type Module,
  type PlanLimits,
  type PlatformRole,
  type SubscriptionStatus,
  type TenantStatus,
} from '@recrm/shared';
import { Business, type BusinessDoc, type SubscriptionDoc } from '../models/Business';
import { BusinessMember } from '../models/BusinessMember';
import { User } from '../models/User';
import { sessionRepository } from '../repositories/sessionRepository';
import { auditService } from '../services/auditService';
import { authService } from '../services/authService';
import { mailService } from '../services/mailService';
import { passwordService } from '../services/passwordService';
import { subscriptionService } from '../services/subscriptionService';
import { tenantService } from '../services/tenantService';
import { AppError, badRequest, conflict, notFound } from '../utils/AppError';
import { platformAudit, accessService, type PlatformAccess } from './accessService';
import { flagService } from './flagService';
import { licenseService } from './licenseService';
import { metrics } from './metrics';
import { Announcement, FeatureFlag, Plan, PlatformAdmin, PlatformAudit, PlatformSettings, type PlanDoc } from './models';
import { usageService } from './usageService';

const skip = { skipTenantGuard: true } as never;
const oid = (v: string) => new Types.ObjectId(v);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tempPassword = () => `${randomBytes(9).toString('base64url')}a1`;

type Meta = { ip?: string };

async function getBusiness(id: string): Promise<BusinessDoc> {
  if (!Types.ObjectId.isValid(id)) throw notFound(ERROR_CODES.BUSINESS_NOT_FOUND, 'Tenant not found');
  const b = await Business.findById(id).lean<BusinessDoc>();
  if (!b) throw notFound(ERROR_CODES.BUSINESS_NOT_FOUND, 'Tenant not found');
  return b;
}

/** Records the action in the platform log and in the tenant's own audit log. */
async function audit(actor: PlatformAccess, action: string, businessId: string | null, details: Record<string, unknown>, meta: Meta) {
  await platformAudit.record(actor, action, { businessId, details, ip: meta.ip });
  if (businessId) {
    await auditService.record({ businessId, userId: actor.userId }, { action: `platform.${action}`, entityType: 'business', entityId: oid(businessId), entityLabel: `Platform staff (${actor.email})`, ip: meta.ip });
  }
}

const monthlyValue = (plan: PlanDoc | undefined, sub: SubscriptionDoc | undefined) => {
  if (!plan || !sub) return 0;
  const custom = sub.license?.customPriceMonthly;
  if (typeof custom === 'number') return custom;
  return sub.cycle === 'ANNUAL' ? Math.round((plan.priceAnnual || plan.priceMonthly * 12) / 12) : plan.priceMonthly;
};

export const platformService = {
  /* ───────────── Dashboard ───────────── */

  async dashboard() {
    const now = new Date();
    const in14 = new Date(now.getTime() + 14 * 86_400_000);
    const ago30 = new Date(now.getTime() - 30 * 86_400_000);
    const [tenants, plans, users, activeUsers, newTenants, expiring] = await Promise.all([
      Business.find().select('name status subscription createdAt lastActiveAt').lean<BusinessDoc[]>(),
      licenseService.plans(),
      User.countDocuments({ status: 'ACTIVE' }),
      User.countDocuments({ status: 'ACTIVE', lastLoginAt: { $gte: ago30 } }),
      Business.countDocuments({ createdAt: { $gte: ago30 } }),
      Business.find({ status: 'ACTIVE', $or: [{ 'subscription.status': 'TRIAL', 'subscription.trialEndsAt': { $gte: now, $lte: in14 } }, { 'subscription.status': 'ACTIVE', 'subscription.currentPeriodEnd': { $gte: now, $lte: in14 } }] })
        .select('name subscription')
        .limit(20)
        .lean<BusinessDoc[]>(),
    ]);
    const byStatus: Record<string, number> = {};
    const bySub: Record<string, number> = {};
    const byPlan: Record<string, number> = {};
    let mrr = 0;
    for (const t of tenants) {
      byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
      if (t.status !== 'ACTIVE') continue;
      const e = await licenseService.effective(String(t._id));
      bySub[e.status] = (bySub[e.status] ?? 0) + 1;
      byPlan[e.plan] = (byPlan[e.plan] ?? 0) + 1;
      if (e.status === 'ACTIVE' || e.status === 'PAST_DUE') mrr += monthlyValue(plans.get(e.plan), t.subscription);
    }
    const top = await this.topTenantsByRequests(5);
    return {
      tenants: { total: tenants.length, byStatus, newLast30Days: newTenants, activeLast7Days: tenants.filter((t) => t.lastActiveAt && t.lastActiveAt.getTime() > now.getTime() - 7 * 86_400_000).length },
      subscriptions: { byStatus: bySub, byPlan },
      users: { total: users, activeLast30Days: activeUsers },
      revenue: { estimatedMonthly: mrr, currency: 'PKR', note: 'Estimated from plan prices and custom licence prices of active subscriptions; payments are recorded outside the app.' },
      expiringSoon: expiring.map((b) => ({ _id: b._id, name: b.name, plan: b.subscription?.plan, status: b.subscription?.status, endsAt: b.subscription?.status === 'TRIAL' ? b.subscription?.trialEndsAt : b.subscription?.currentPeriodEnd })),
      topTenantsToday: top,
      system: await this.system(),
    };
  },

  async topTenantsByRequests(limit = 10) {
    await usageService.flush();
    const key = `requests:${new Date().toISOString().slice(0, 10)}`;
    const rows = await mongoose.connection.collection('usageCounters').find({ key }).sort({ count: -1 }).limit(limit).toArray();
    const names = await Business.find({ _id: { $in: rows.map((r) => r.businessId) } }).select('name').lean();
    return rows.map((r) => ({ businessId: String(r.businessId), name: names.find((n) => String(n._id) === String(r.businessId))?.name ?? '—', requests: r.count as number }));
  },

  async system() {
    const t0 = Date.now();
    let dbOk = true;
    try {
      await mongoose.connection.db!.admin().ping();
    } catch {
      dbOk = false;
    }
    return { database: { ok: dbOk, pingMs: Date.now() - t0 }, ...metrics.snapshot() };
  },

  /* ───────────── Tenants ───────────── */

  async listTenants(q: { q?: string; status?: string; plan?: string; page: number; limit: number }) {
    const filter: Record<string, unknown> = {};
    if (q.q) filter.$or = [{ name: new RegExp(esc(q.q), 'i') }, { subdomain: new RegExp(esc(q.q), 'i') }, { 'customDomain.host': new RegExp(esc(q.q), 'i') }];
    if (q.status) filter.status = q.status;
    if (q.plan) filter['subscription.plan'] = q.plan;
    const [items, total] = await Promise.all([
      Business.find(filter).select('name subdomain customDomain city status subscription createdAt lastActiveAt branding.displayName').sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean<BusinessDoc[]>(),
      Business.countDocuments(filter),
    ]);
    const counts = await BusinessMember.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { businessId: { $in: items.map((b) => b._id) }, status: 'ACTIVE' } }, { $group: { _id: '$businessId', n: { $sum: 1 } } }]).option(skip);
    const rows = [];
    for (const b of items) {
      const e = await licenseService.effective(String(b._id));
      rows.push({
        _id: b._id,
        name: b.name,
        displayName: b.branding?.displayName ?? null,
        subdomain: b.subdomain ?? null,
        customDomain: b.customDomain?.verifiedAt ? b.customDomain.host : null,
        url: tenantService.urlFor(b),
        city: b.city ?? null,
        status: b.status,
        plan: e.plan,
        planName: e.planName,
        subscriptionStatus: e.status,
        trialEndsAt: e.trialEndsAt,
        currentPeriodEnd: e.currentPeriodEnd,
        users: counts.find((c) => String(c._id) === String(b._id))?.n ?? 0,
        lastActiveAt: b.lastActiveAt ?? null,
        createdAt: b.createdAt,
      });
    }
    return { items: rows, total };
  },

  async tenant(id: string) {
    const b = await getBusiness(id);
    const [license, usage, members, requests, recentAudit] = await Promise.all([
      licenseService.effective(id),
      licenseService.usage(id),
      BusinessMember.find({ businessId: b._id }).populate({ path: 'userId', select: 'fullName email status lastLoginAt mustChangePassword', options: skip }).setOptions(skip).lean(),
      usageService.series(id, 'requests', 30),
      PlatformAudit.find({ businessId: b._id }).sort({ at: -1 }).limit(30).lean(),
    ]);
    return {
      _id: b._id,
      name: b.name,
      subdomain: b.subdomain ?? null,
      url: tenantService.urlFor(b),
      status: b.status,
      statusReason: b.statusReason ?? null,
      statusChangedAt: b.statusChangedAt ?? null,
      email: b.email ?? null,
      phone: b.phone ?? null,
      city: b.city ?? null,
      currency: b.currency,
      timezone: b.timezone,
      createdAt: b.createdAt,
      lastActiveAt: b.lastActiveAt ?? null,
      branding: b.branding ?? {},
      customDomain: b.customDomain ? { host: b.customDomain.host, verified: !!b.customDomain.verifiedAt, verifiedAt: b.customDomain.verifiedAt ?? null, record: { type: 'TXT', name: `_stateown-verify.${b.customDomain.host}`, value: b.customDomain.token } } : null,
      license,
      licenseOverride: b.subscription?.license ?? {},
      cycle: b.subscription?.cycle ?? null,
      history: [...(b.subscription?.history ?? [])].reverse().slice(0, 50),
      usage,
      requests,
      members: members.map((m) => {
        const u = m.userId as unknown as { _id: Types.ObjectId; fullName: string; email: string; status: string; lastLoginAt?: Date; mustChangePassword?: boolean } | null;
        return { _id: m._id, role: m.role, status: m.status, user: u ? { _id: u._id, fullName: u.fullName, email: u.email, status: u.status, lastLoginAt: u.lastLoginAt ?? null, mustChangePassword: !!u.mustChangePassword } : null };
      }),
      audit: recentAudit,
    };
  },

  /**
   * Onboards a new tenant without code changes: business, owner account (temporary password,
   * must be changed at first sign-in), branch, default categories and templates, chosen plan and
   * trial / period, optional branding. The owner is e-mailed a password link when e-mail works.
   */
  async provision(
    actor: PlatformAccess,
    input: { businessName: string; subdomain?: string; ownerName: string; ownerEmail: string; ownerMobile?: string; plan: string; status: SubscriptionStatus; trialDays?: number; currentPeriodEnd?: Date | null; cycle?: BillingCycle | null; branding?: Branding; sendInvite?: boolean },
    meta: Meta,
  ) {
    const plan = await Plan.findOne({ key: input.plan, active: true }).lean<PlanDoc>();
    if (!plan) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Choose an active plan');
    if (await User.exists({ email: input.ownerEmail.toLowerCase() })) throw conflict(ERROR_CODES.EMAIL_IN_USE, 'A user with this e-mail already exists. Use another e-mail for the new tenant’s owner.');
    const now = new Date();
    const trial = input.status === 'TRIAL';
    const subscription: SubscriptionDoc = {
      ...subscriptionService.newTrial(now, plan.key, trial ? (input.trialDays ?? plan.trialDays) : 0),
      ...(trial ? {} : { status: input.status, cycle: input.cycle ?? null, currentPeriodEnd: input.currentPeriodEnd ?? null, trialEndsAt: null }),
    };
    const password = tempPassword();
    const result = await authService.register(
      { fullName: input.ownerName, email: input.ownerEmail, password, mobileNumber: input.ownerMobile, businessName: input.businessName, subdomain: input.subdomain },
      { ip: meta.ip, clientType: 'web' },
      0,
      { subscription, provisionedBy: actor.userId },
    );
    const userId = String(result.user._id);
    const businessId = String(result.business._id);
    // Provisioning must not leave a signed-in session behind; the owner signs in themselves.
    await sessionRepository.revokeAllForUser(userId, 'provisioned_by_platform');
    await User.updateOne({ _id: userId }, { $set: { mustChangePassword: true } });
    if (input.branding) await this.setBranding(actor, businessId, input.branding, meta, false);
    let invited = false;
    if (input.sendInvite !== false && mailService.configured()) {
      await authService.forgotPassword(input.ownerEmail, { ip: meta.ip }).catch(() => undefined);
      invited = true;
    }
    await audit(actor, 'tenant.provisioned', businessId, { name: input.businessName, plan: plan.key, status: input.status, ownerEmail: input.ownerEmail }, meta);
    return { businessId, subdomain: result.business.subdomain ?? null, url: tenantService.urlFor(result.business), ownerEmail: input.ownerEmail, temporaryPassword: password, invited };
  },

  async update(actor: PlatformAccess, id: string, input: { name?: string; email?: string | null; phone?: string | null; city?: string | null; currency?: string; timezone?: string; subdomain?: string }, meta: Meta) {
    const b = await getBusiness(id);
    const { subdomain, ...fields } = input;
    if (Object.keys(fields).length) await Business.updateOne({ _id: b._id }, { $set: { ...fields, updatedBy: oid(actor.userId) } });
    if (subdomain && subdomain !== b.subdomain) await subscriptionService.setSubdomain({ userId: actor.userId }, id, subdomain);
    licenseService.forget(id);
    await audit(actor, 'tenant.updated', id, input, meta);
    return this.tenant(id);
  },

  /** Suspend (nobody can sign in; data kept), reactivate, or close (off-board; data kept until purged). */
  async setStatus(actor: PlatformAccess, id: string, status: TenantStatus, reason: string | null, meta: Meta) {
    const b = await getBusiness(id);
    if (b.status === status) return this.tenant(id);
    await Business.updateOne({ _id: b._id }, { $set: { status, statusReason: reason, statusChangedAt: new Date() } });
    licenseService.forget(id);
    tenantService.forget(b.subdomain);
    if (status !== 'ACTIVE') {
      // End every session at once (requests are refused anyway; this also drops live sockets).
      const members = await BusinessMember.find({ businessId: b._id }).select('_id').setOptions(skip).lean();
      for (const m of members) await sessionRepository.revokeAllForMember(m._id, `tenant_${status.toLowerCase()}`);
    }
    await audit(actor, `tenant.${status.toLowerCase()}`, id, { from: b.status, to: status, reason }, meta);
    return this.tenant(id);
  },

  /**
   * Deletes a CLOSED tenant's data permanently (every collection's documents with its businessId,
   * its counters, users who belonged to no other business). The name must be typed to confirm.
   */
  async purge(actor: PlatformAccess, id: string, confirmName: string, meta: Meta) {
    const b = await getBusiness(id);
    if (b.status !== 'CLOSED') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Close the tenant first; only closed tenants can be purged');
    if (confirmName.trim() !== b.name) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Type the tenant’s exact name to confirm');
    const db = mongoose.connection.db!;
    const members = await BusinessMember.find({ businessId: b._id }).select('userId').setOptions(skip).lean();
    const counts: Record<string, number> = {};
    for (const c of await db.collections()) {
      if (['businesses', 'platformAuditLogs'].includes(c.collectionName)) continue;
      const r = await c.deleteMany({ businessId: b._id });
      if (r.deletedCount) counts[c.collectionName] = r.deletedCount;
    }
    await db.collection('counters').deleteMany({ _id: new RegExp(`^${String(b._id)}:`) } as never);
    // Users with no membership left anywhere (and not platform staff) are removed too.
    let usersRemoved = 0;
    for (const m of members) {
      const elsewhere = await BusinessMember.exists({ userId: m.userId }).setOptions(skip);
      const staff = await PlatformAdmin.exists({ userId: m.userId });
      if (!elsewhere && !staff) {
        await User.deleteOne({ _id: m.userId });
        usersRemoved++;
      }
    }
    await Business.deleteOne({ _id: b._id });
    await FeatureFlag.updateMany({}, { $pull: { tenants: { businessId: b._id } } });
    tenantService.forget(b.subdomain);
    licenseService.forget(id);
    flagService.forget();
    await audit(actor, 'tenant.purged', null, { businessId: id, name: b.name, documents: counts, usersRemoved }, meta);
    return { purged: true, documents: counts, usersRemoved };
  },

  /* ───────────── White-label ───────────── */

  validateBranding(input: Branding): Branding {
    const out: Branding = {};
    for (const k of ['primaryColor', 'accentColor'] as const) {
      const v = input[k];
      if (v !== undefined) {
        if (v !== null && v !== '' && !HEX_COLOR.test(v)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `${k} must be a colour like #1D4ED8`);
        out[k] = v || null;
      }
    }
    for (const k of ['logoUrl', 'faviconUrl'] as const) {
      const v = input[k];
      if (v !== undefined) {
        if (v && !/^https:\/\/[^\s"'<>]+$/i.test(v) && !/^\/api\/files\//.test(v)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `${k} must be an https address`);
        out[k] = v || null;
      }
    }
    for (const k of ['displayName', 'loginTitle', 'loginSubtitle', 'emailFromName', 'supportEmail', 'supportPhone'] as const) {
      const v = input[k];
      if (v !== undefined) out[k] = v ? String(v).trim().slice(0, k === 'loginSubtitle' ? 200 : 160).replace(/[<>]/g, '') : null;
    }
    if (input.emailFromName && /[\r\n"]/.test(input.emailFromName)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Sender name cannot contain quotes or line breaks');
    if (input.hidePoweredBy !== undefined) out.hidePoweredBy = !!input.hidePoweredBy;
    return out;
  },

  async setBranding(actor: PlatformAccess, id: string, input: Branding, meta: Meta, log = true) {
    await getBusiness(id);
    const b = this.validateBranding(input);
    await Business.updateOne({ _id: id }, { $set: Object.fromEntries(Object.entries(b).map(([k, v]) => [`branding.${k}`, v])) });
    licenseService.forget(id);
    if (log) await audit(actor, 'tenant.branding_changed', id, b as Record<string, unknown>, meta);
    return (await Business.findById(id).select('branding').lean<BusinessDoc>())?.branding ?? {};
  },

  /** Starts (or replaces) a custom domain: the tenant adds a TXT record, then verifies. */
  async setDomain(actorId: string, id: string, host: string | null) {
    const b = await getBusiness(id);
    if (!host) {
      await Business.updateOne({ _id: b._id }, { $set: { customDomain: null } });
      tenantService.forget();
      return null;
    }
    const h = host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(h) || h.length > 253) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Enter a domain such as crm.youragency.pk');
    const base = process.env.TENANT_BASE_DOMAIN;
    if (base && (h === base || h.endsWith(`.${base}`))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Use the subdomain setting for addresses on the platform domain');
    if (await Business.exists({ 'customDomain.host': h, _id: { $ne: b._id } })) throw conflict(ERROR_CODES.DUPLICATE_KEY, 'Another tenant already uses this domain');
    const token = `stateown-${randomBytes(12).toString('hex')}`;
    await Business.updateOne({ _id: b._id }, { $set: { customDomain: { host: h, token, verifiedAt: null } } });
    tenantService.forget();
    void actorId;
    return { host: h, verified: false, record: { type: 'TXT', name: `_stateown-verify.${h}`, value: token } };
  },

  /** Looks up the TXT record; marks the domain verified when the token is there. */
  async verifyDomain(id: string, resolveTxt: (name: string) => Promise<string[][]> = dns.resolveTxt) {
    const b = await getBusiness(id);
    if (!b.customDomain) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Set a custom domain first');
    let records: string[][] = [];
    try {
      records = await resolveTxt(`_stateown-verify.${b.customDomain.host}`);
    } catch {
      records = [];
    }
    const found = records.some((r) => r.join('') === b.customDomain!.token);
    if (!found) throw new AppError(400, ERROR_CODES.DOMAIN_NOT_VERIFIED, `TXT record _stateown-verify.${b.customDomain.host} with value ${b.customDomain.token} was not found yet. DNS changes can take a while.`);
    await Business.updateOne({ _id: b._id }, { $set: { 'customDomain.verifiedAt': new Date() } });
    await tenantService.refreshCustomHosts(true);
    return { host: b.customDomain.host, verified: true };
  },

  /* ───────────── Licences ───────────── */

  async setLicense(actor: PlatformAccess, id: string, input: LicenseOverride & { addOns?: string[] }, meta: Meta) {
    const b = await getBusiness(id);
    const plan = await licenseService.plan(b.subscription?.plan ?? 'ENTERPRISE');
    for (const a of input.addOns ?? []) if (!plan.addOns?.some((x) => x.key === a)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `Add-on ${a} is not offered on the ${plan.name} plan`);
    const license = {
      addModules: input.addModules ?? [],
      removeModules: (input.removeModules ?? []).filter((m) => m !== 'crm'),
      limits: input.limits ?? {},
      addOns: input.addOns ?? [],
      customPriceMonthly: input.customPriceMonthly ?? null,
      note: input.note ?? null,
    };
    await Business.updateOne(
      { _id: b._id },
      {
        $set: { 'subscription.license': license },
        $push: { 'subscription.history': { _id: new Types.ObjectId(), type: 'LICENSE_CHANGED', plan: b.subscription?.plan ?? 'ENTERPRISE', note: input.note ?? 'Custom licence updated', by: oid(actor.userId), at: new Date() } },
      },
    );
    licenseService.forget(id);
    await audit(actor, 'tenant.license_changed', id, license as unknown as Record<string, unknown>, meta);
    return licenseService.effective(id);
  },

  async setSubscription(actor: PlatformAccess, id: string, input: Parameters<typeof subscriptionService.setSubscription>[2], meta: Meta) {
    const r = await subscriptionService.setSubscription({ userId: actor.userId }, id, input);
    await platformAudit.record(actor, 'tenant.subscription_changed', { businessId: id, details: input as unknown as Record<string, unknown>, ip: meta.ip });
    return r;
  },

  async setTenantFlag(actor: PlatformAccess, id: string, key: string, enabled: boolean | null, meta: Meta) {
    await getBusiness(id);
    if (!(await FeatureFlag.exists({ key }))) throw notFound(ERROR_CODES.NOT_FOUND, 'Unknown feature flag');
    await flagService.setTenant(key, id, enabled);
    await audit(actor, 'tenant.flag_changed', id, { key, enabled }, meta);
    return flagService.effectiveFor(id, (await licenseService.effective(id)).plan);
  },

  /* ───────────── Tenant users ───────────── */

  /** A new temporary password for a tenant user (shown once); they must change it at sign-in. */
  async resetUserPassword(actor: PlatformAccess, id: string, userId: string, meta: Meta) {
    if (!(await BusinessMember.exists({ businessId: oid(id), userId: oid(userId) }).setOptions(skip))) throw notFound(ERROR_CODES.NOT_FOUND, 'This user is not in the tenant');
    const password = tempPassword();
    await User.updateOne({ _id: userId }, { $set: { passwordHash: await passwordService.hash(password), mustChangePassword: true, failedLoginAttempts: 0, lockUntil: null } });
    await sessionRepository.revokeAllForUser(userId, 'password_reset_by_platform');
    await audit(actor, 'tenant.user_password_reset', id, { userId }, meta);
    return { temporaryPassword: password };
  },

  /** Enables or disables one member of a tenant (other tenants of the same person are untouched). */
  async setMemberStatus(actor: PlatformAccess, id: string, memberId: string, active: boolean, meta: Meta) {
    const m = await BusinessMember.findOne({ businessId: oid(id), _id: oid(memberId) }).setOptions(skip).lean();
    if (!m) throw notFound(ERROR_CODES.NOT_FOUND, 'Member not found');
    if (!active && m.role === ROLES.OWNER) {
      const owners = await BusinessMember.countDocuments({ businessId: oid(id), role: ROLES.OWNER, status: 'ACTIVE' }).setOptions(skip);
      if (owners <= 1) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Make someone else the owner before disabling the only owner');
    }
    await BusinessMember.updateOne({ businessId: oid(id), _id: m._id }, { $set: { status: active ? 'ACTIVE' : 'SUSPENDED' } }).setOptions(skip);
    if (!active) await sessionRepository.revokeAllForMember(m._id, 'member_suspended_by_platform');
    await audit(actor, active ? 'tenant.member_enabled' : 'tenant.member_disabled', id, { memberId }, meta);
    return { ok: true };
  },

  /** Makes a member the tenant's owner (e.g. the owner left). The previous owner stays an owner. */
  async makeOwner(actor: PlatformAccess, id: string, memberId: string, meta: Meta) {
    const m = await BusinessMember.findOne({ businessId: oid(id), _id: oid(memberId), status: 'ACTIVE' }).setOptions(skip).lean();
    if (!m) throw notFound(ERROR_CODES.NOT_FOUND, 'Active member not found');
    await BusinessMember.updateOne({ businessId: oid(id), _id: m._id }, { $set: { role: ROLES.OWNER, permissions: [] } }).setOptions(skip);
    await Business.updateOne({ _id: id }, { $set: { ownerUserId: m.userId } });
    await sessionRepository.revokeAllForMember(m._id, 'role_changed_by_platform');
    await audit(actor, 'tenant.owner_changed', id, { memberId }, meta);
    return { ok: true };
  },

  /* ───────────── Plans ───────────── */

  async listPlans() {
    const plans = await Plan.find().sort({ sortOrder: 1, key: 1 }).lean<PlanDoc[]>();
    const counts = await Business.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$subscription.plan', n: { $sum: 1 } } }]);
    return plans.map((p) => ({ ...p, tenants: counts.find((c) => c._id === p.key)?.n ?? 0 }));
  },

  async savePlan(actor: PlatformAccess, key: string | null, input: Partial<Omit<PlanDoc, '_id' | 'createdAt' | 'updatedAt'>>, meta: Meta) {
    if (key) {
      const p = await Plan.findOne({ key }).lean();
      if (!p) throw notFound(ERROR_CODES.NOT_FOUND, 'Plan not found');
      const { key: _ignored, ...rest } = input;
      await Plan.updateOne({ key }, { $set: rest });
    } else {
      const k = String(input.key ?? '').toUpperCase();
      if (!PLAN_KEY_PATTERN.test(k)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Plan key: 2–40 capital letters, digits or _ (e.g. GOLD_2027)');
      if (await Plan.exists({ key: k })) throw conflict(ERROR_CODES.DUPLICATE_KEY, 'A plan with this key exists');
      await Plan.create({ ...input, key: k });
      key = k;
    }
    licenseService.forgetPlans();
    await audit(actor, 'plan.saved', null, { key, ...(input as Record<string, unknown>) }, meta);
    return Plan.findOne({ key }).lean();
  },

  async deletePlan(actor: PlatformAccess, key: string, meta: Meta) {
    const used = await Business.countDocuments({ 'subscription.plan': key });
    if (used) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `${used} tenant(s) are on this plan. Move them first or deactivate the plan instead.`);
    const r = await Plan.deleteOne({ key });
    if (!r.deletedCount) throw notFound(ERROR_CODES.NOT_FOUND, 'Plan not found');
    licenseService.forgetPlans();
    await audit(actor, 'plan.deleted', null, { key }, meta);
    return { deleted: true };
  },

  /* ───────────── Feature flags ───────────── */

  async listFlags() {
    return FeatureFlag.find().sort({ key: 1 }).lean();
  },

  async saveFlag(actor: PlatformAccess, key: string, input: { description?: string | null; enabled?: boolean; plans?: string[] }, meta: Meta) {
    const k = key.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{1,59}$/.test(k)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Flag key: lowercase letters, digits and _');
    await FeatureFlag.updateOne({ key: k }, { $set: input, $setOnInsert: { tenants: [] } }, { upsert: true });
    flagService.forget();
    await audit(actor, 'flag.saved', null, { key: k, ...input }, meta);
    return FeatureFlag.findOne({ key: k }).lean();
  },

  async deleteFlag(actor: PlatformAccess, key: string, meta: Meta) {
    await FeatureFlag.deleteOne({ key });
    flagService.forget();
    await audit(actor, 'flag.deleted', null, { key }, meta);
    return { deleted: true };
  },

  /* ───────────── Announcements ───────────── */

  listAnnouncements() {
    return Announcement.find().sort({ createdAt: -1 }).limit(200).lean();
  },

  async saveAnnouncement(actor: PlatformAccess, id: string | null, input: { title: string; body: string; level: AnnouncementLevel; linkUrl?: string | null; linkLabel?: string | null; plans?: string[]; businessIds?: string[]; startsAt?: Date | null; endsAt?: Date | null; active?: boolean }, meta: Meta) {
    if (input.linkUrl && !/^https?:\/\//.test(input.linkUrl)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Link must be a web address');
    const data = { ...input, businessIds: (input.businessIds ?? []).map(oid) };
    let doc;
    if (id) {
      doc = await Announcement.findByIdAndUpdate(id, { $set: data }, { new: true }).lean();
      if (!doc) throw notFound(ERROR_CODES.NOT_FOUND, 'Announcement not found');
    } else doc = (await Announcement.create({ ...data, createdBy: actor.userId })).toObject();
    await audit(actor, 'announcement.saved', null, { id: String(doc._id), title: input.title, level: input.level }, meta);
    return doc;
  },

  async deleteAnnouncement(actor: PlatformAccess, id: string, meta: Meta) {
    await Announcement.deleteOne({ _id: id });
    await audit(actor, 'announcement.deleted', null, { id }, meta);
    return { deleted: true };
  },

  /* ───────────── Settings ───────────── */

  async settings() {
    return (await PlatformSettings.findById('global').lean()) ?? (await PlatformSettings.create({ _id: 'global' })).toObject();
  },

  async saveSettings(actor: PlatformAccess, input: Record<string, unknown>, meta: Meta) {
    if (typeof input.signupPlanKey === 'string' && !(await Plan.exists({ key: input.signupPlanKey, active: true }))) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Sign-up plan must be an active plan');
    await PlatformSettings.updateOne({ _id: 'global' }, { $set: { ...input, updatedBy: oid(actor.userId) } }, { upsert: true });
    await audit(actor, 'settings.saved', null, input, meta);
    return this.settings();
  },

  /* ───────────── Staff ───────────── */

  async listStaff() {
    const rows = await PlatformAdmin.find().populate({ path: 'userId', select: 'fullName email status' }).lean();
    const bootstrap = (process.env.PLATFORM_ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    return { staff: rows, bootstrapEmails: bootstrap };
  },

  async saveStaff(actor: PlatformAccess, input: { email: string; role: PlatformRole; active?: boolean }, meta: Meta) {
    const user = await User.findOne({ email: input.email.toLowerCase() }).select('_id').lean();
    if (!user) throw notFound(ERROR_CODES.NOT_FOUND, 'No user with this e-mail. They need an account first (any tenant, or a provisioned one).');
    if (String(user._id) === actor.userId && (input.role !== 'SUPER_ADMIN' || input.active === false)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'You cannot lower your own access');
    await PlatformAdmin.updateOne({ userId: user._id }, { $set: { role: input.role, active: input.active ?? true }, $setOnInsert: { createdBy: oid(actor.userId) } }, { upsert: true });
    accessService.forget(String(user._id));
    await audit(actor, 'staff.saved', null, { email: input.email, role: input.role, active: input.active ?? true }, meta);
    return this.listStaff();
  },

  /* ───────────── Audit ───────────── */

  async auditLog(q: { action?: string; businessId?: string; actor?: string; page: number; limit: number }) {
    const filter: Record<string, unknown> = {};
    if (q.action) filter.action = new RegExp(`^${esc(q.action)}`);
    if (q.businessId && Types.ObjectId.isValid(q.businessId)) filter.businessId = oid(q.businessId);
    if (q.actor) filter.actorEmail = new RegExp(esc(q.actor), 'i');
    const [items, total] = await Promise.all([PlatformAudit.find(filter).sort({ at: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(), PlatformAudit.countDocuments(filter)]);
    return { items, total };
  },
};

export type { Module, PlanLimits };
