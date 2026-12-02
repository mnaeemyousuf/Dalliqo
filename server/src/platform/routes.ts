import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  ANNOUNCEMENT_LEVELS,
  BILLING_CYCLES,
  MODULES,
  PERMISSIONS,
  PLATFORM_PERMISSIONS as PP,
  PLATFORM_ROLES,
  QUOTA_KINDS,
  SUBSCRIPTION_STATUSES,
  TENANT_STATUSES,
} from '@recrm/shared';
import { authOf } from '../middleware/authenticate';
import { requirePermission } from '../middleware/authorize';
import { validate } from '../middleware/validate';
import { subscriptionService } from '../services/subscriptionService';
import { asyncHandler as h, pageMeta, sendSuccess } from '../utils/http';
import { email, idParams, pagination, personName, phone } from '../validators/common';
import { accessService, platformOf, requirePlatform } from './accessService';
import { platformService } from './platformService';
import { tenantSide } from './tenantSide';

const meta = (req: Request) => ({ ip: req.ip });
const text = (max: number) => z.string().trim().max(max);
const nullable = (max: number) => text(max).nullable().optional().transform((v) => (v === '' ? null : v));
const planKey = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,39}$/);
const limitValue = z.number().int().min(0).max(1e12).nullable();
const limits = z.object(Object.fromEntries(QUOTA_KINDS.map((k) => [k, limitValue.optional()]))).strict();
const brandingSchema = z
  .object({
    displayName: nullable(80),
    logoUrl: nullable(1000),
    faviconUrl: nullable(1000),
    primaryColor: nullable(7),
    accentColor: nullable(7),
    loginTitle: nullable(80),
    loginSubtitle: nullable(200),
    emailFromName: nullable(80),
    supportEmail: email.nullable().optional().or(z.literal('').transform(() => null)),
    supportPhone: nullable(40),
    hidePoweredBy: z.boolean().optional(),
  })
  .strict();
const subIdParams = z.object({ id: idParams.shape.id, subId: idParams.shape.id });

/* ═════════════ /platform (platform staff only) ═════════════ */

export const platformRouter = Router();
const r = platformRouter;
// Every route needs platform access; specific permissions are added per route.
r.use(requirePlatform());

r.get('/me', h(async (req, res) => sendSuccess(res, platformOf(req))));
r.get('/dashboard', requirePlatform(PP.DASHBOARD), h(async (_req, res) => sendSuccess(res, await platformService.dashboard())));
r.get('/system', requirePlatform(PP.SYSTEM_READ), h(async (_req, res) => sendSuccess(res, await platformService.system())));

// ── Tenants ──
const tenantList = pagination.extend({ q: text(100).optional(), status: z.enum(TENANT_STATUSES).optional(), plan: planKey.optional() });
r.get('/tenants', requirePlatform(PP.TENANTS_READ), validate({ query: tenantList }), h(async (req, res) => {
  const q = req.query as unknown as z.infer<typeof tenantList>;
  const { items, total } = await platformService.listTenants(q);
  sendSuccess(res, items, { meta: pageMeta(q.page, q.limit, total) });
}));
r.get('/tenants/:id', requirePlatform(PP.TENANTS_READ), validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await platformService.tenant(req.params.id))));

const provisionSchema = z
  .object({
    businessName: text(150).min(2),
    subdomain: z.string().trim().toLowerCase().min(3).max(30).optional(),
    ownerName: personName,
    ownerEmail: email,
    ownerMobile: phone.optional(),
    plan: planKey,
    status: z.enum(['TRIAL', 'ACTIVE']),
    trialDays: z.number().int().min(0).max(365).optional(),
    currentPeriodEnd: z.coerce.date().nullable().optional(),
    cycle: z.enum(BILLING_CYCLES).nullable().optional(),
    branding: brandingSchema.optional(),
    sendInvite: z.boolean().optional(),
  })
  .strict();
r.post('/tenants', requirePlatform(PP.TENANTS_MANAGE), validate({ body: provisionSchema }), h(async (req, res) => sendSuccess(res, await platformService.provision(platformOf(req), req.body, meta(req)), { status: 201, message: 'Tenant created' })));

const updateSchema = z.object({ name: text(150).min(2).optional(), email: email.nullable().optional(), phone: nullable(30), city: nullable(100), currency: z.string().trim().toUpperCase().length(3).optional(), timezone: text(60).optional(), subdomain: z.string().trim().toLowerCase().min(3).max(30).optional() }).strict();
r.patch('/tenants/:id', requirePlatform(PP.TENANTS_MANAGE), validate({ params: idParams, body: updateSchema }), h(async (req, res) => sendSuccess(res, await platformService.update(platformOf(req), req.params.id, req.body, meta(req)))));

r.post('/tenants/:id/status', validate({ params: idParams, body: z.object({ status: z.enum(TENANT_STATUSES), reason: nullable(300) }).strict() }), h(async (req, res) => {
  const a = platformOf(req);
  // Closing needs the delete permission; suspending / reactivating the manage permission.
  await accessService.assert(a.userId, req.body.status === 'CLOSED' ? PP.TENANTS_DELETE : PP.TENANTS_MANAGE);
  sendSuccess(res, await platformService.setStatus(a, req.params.id, req.body.status, req.body.reason ?? null, meta(req)));
}));
r.post('/tenants/:id/purge', requirePlatform(PP.TENANTS_DELETE), validate({ params: idParams, body: z.object({ confirmName: text(150).min(1) }).strict() }), h(async (req, res) => sendSuccess(res, await platformService.purge(platformOf(req), req.params.id, req.body.confirmName, meta(req)), { message: 'Tenant data deleted' })));
r.put('/tenants/:id/branding', requirePlatform(PP.TENANTS_MANAGE), validate({ params: idParams, body: brandingSchema }), h(async (req, res) => sendSuccess(res, await platformService.setBranding(platformOf(req), req.params.id, req.body, meta(req)))));
r.put('/tenants/:id/domain', requirePlatform(PP.TENANTS_MANAGE), validate({ params: idParams, body: z.object({ host: text(253).nullable() }).strict() }), h(async (req, res) => sendSuccess(res, await platformService.setDomain(platformOf(req).userId, req.params.id, req.body.host))));
r.post('/tenants/:id/domain/verify', requirePlatform(PP.TENANTS_MANAGE), validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await platformService.verifyDomain(req.params.id))));

const licenseSchema = z
  .object({
    addModules: z.array(z.enum(MODULES)).max(20).optional(),
    removeModules: z.array(z.enum(MODULES)).max(20).optional(),
    limits: limits.optional(),
    addOns: z.array(text(40)).max(20).optional(),
    customPriceMonthly: z.number().int().min(0).max(1e9).nullable().optional(),
    note: nullable(500),
  })
  .strict();
r.put('/tenants/:id/license', requirePlatform(PP.BILLING_MANAGE), validate({ params: idParams, body: licenseSchema }), h(async (req, res) => sendSuccess(res, await platformService.setLicense(platformOf(req), req.params.id, req.body, meta(req)), { message: 'Licence updated' })));

const subscriptionSchema = z
  .object({
    plan: planKey,
    status: z.enum(SUBSCRIPTION_STATUSES),
    cycle: z.enum(BILLING_CYCLES).nullable().optional(),
    currentPeriodEnd: z.coerce.date().nullable().optional(),
    trialEndsAt: z.coerce.date().nullable().optional(),
    amount: z.number().int().min(0).max(1e9).nullable().optional(),
    reference: nullable(120),
    note: nullable(500),
  })
  .strict();
r.put('/tenants/:id/subscription', requirePlatform(PP.BILLING_MANAGE), validate({ params: idParams, body: subscriptionSchema }), h(async (req, res) => sendSuccess(res, await platformService.setSubscription(platformOf(req), req.params.id, req.body, meta(req)), { message: 'Subscription updated' })));
r.put('/tenants/:id/flags/:key', requirePlatform(PP.FLAGS_MANAGE), validate({ params: idParams.extend({ key: text(60) }), body: z.object({ enabled: z.boolean().nullable() }).strict() }), h(async (req, res) => sendSuccess(res, await platformService.setTenantFlag(platformOf(req), req.params.id, req.params.key, req.body.enabled, meta(req)))));

// ── Tenant users ──
r.post('/tenants/:id/users/:subId/reset-password', requirePlatform(PP.TENANT_USERS_MANAGE), validate({ params: subIdParams }), h(async (req, res) => sendSuccess(res, await platformService.resetUserPassword(platformOf(req), req.params.id, req.params.subId, meta(req)))));
r.post('/tenants/:id/members/:subId/status', requirePlatform(PP.TENANT_USERS_MANAGE), validate({ params: subIdParams, body: z.object({ active: z.boolean() }).strict() }), h(async (req, res) => sendSuccess(res, await platformService.setMemberStatus(platformOf(req), req.params.id, req.params.subId, req.body.active, meta(req)))));
r.post('/tenants/:id/members/:subId/make-owner', requirePlatform(PP.TENANT_USERS_MANAGE), validate({ params: subIdParams }), h(async (req, res) => sendSuccess(res, await platformService.makeOwner(platformOf(req), req.params.id, req.params.subId, meta(req)))));

// ── Plans ──
const planSchema = z
  .object({
    key: planKey.optional(),
    name: text(80).min(2),
    description: nullable(500),
    modules: z.array(z.enum(MODULES)).max(20),
    limits,
    priceMonthly: z.number().int().min(0).max(1e9),
    priceAnnual: z.number().int().min(0).max(1e10),
    currency: z.string().trim().toUpperCase().length(3).optional(),
    trialDays: z.number().int().min(0).max(365),
    graceDays: z.number().int().min(0).max(90),
    whiteLabel: z.boolean(),
    isPublic: z.boolean(),
    active: z.boolean(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
    addOns: z
      .array(z.object({ key: planKey, name: text(80).min(1), priceMonthly: z.number().int().min(0).max(1e9), modules: z.array(z.enum(MODULES)).max(20).default([]), limits: limits.default({}) }).strict())
      .max(20)
      .optional(),
  })
  .strict();
r.get('/plans', requirePlatform(PP.DASHBOARD), h(async (_req, res) => sendSuccess(res, await platformService.listPlans())));
r.post('/plans', requirePlatform(PP.BILLING_MANAGE), validate({ body: planSchema.required({ key: true }) }), h(async (req, res) => sendSuccess(res, await platformService.savePlan(platformOf(req), null, req.body, meta(req)), { status: 201 })));
r.put('/plans/:key', requirePlatform(PP.BILLING_MANAGE), validate({ params: z.object({ key: planKey }), body: planSchema }), h(async (req, res) => sendSuccess(res, await platformService.savePlan(platformOf(req), req.params.key, req.body, meta(req)))));
r.delete('/plans/:key', requirePlatform(PP.BILLING_MANAGE), validate({ params: z.object({ key: planKey }) }), h(async (req, res) => sendSuccess(res, await platformService.deletePlan(platformOf(req), req.params.key, meta(req)))));

// ── Feature flags ──
r.get('/flags', requirePlatform(PP.DASHBOARD), h(async (_req, res) => sendSuccess(res, await platformService.listFlags())));
r.put('/flags/:key', requirePlatform(PP.FLAGS_MANAGE), validate({ params: z.object({ key: text(60) }), body: z.object({ description: nullable(300), enabled: z.boolean().optional(), plans: z.array(planKey).max(50).optional() }).strict() }), h(async (req, res) => sendSuccess(res, await platformService.saveFlag(platformOf(req), req.params.key, req.body, meta(req)))));
r.delete('/flags/:key', requirePlatform(PP.FLAGS_MANAGE), validate({ params: z.object({ key: text(60) }) }), h(async (req, res) => sendSuccess(res, await platformService.deleteFlag(platformOf(req), req.params.key, meta(req)))));

// ── Announcements ──
const announcementSchema = z
  .object({
    title: text(120).min(2),
    body: text(2000).min(2),
    level: z.enum(ANNOUNCEMENT_LEVELS),
    linkUrl: nullable(500),
    linkLabel: nullable(60),
    plans: z.array(planKey).max(50).optional(),
    businessIds: z.array(idParams.shape.id).max(500).optional(),
    startsAt: z.coerce.date().nullable().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict();
r.get('/announcements', requirePlatform(PP.DASHBOARD), h(async (_req, res) => sendSuccess(res, await platformService.listAnnouncements())));
r.post('/announcements', requirePlatform(PP.ANNOUNCEMENTS_MANAGE), validate({ body: announcementSchema }), h(async (req, res) => sendSuccess(res, await platformService.saveAnnouncement(platformOf(req), null, req.body, meta(req)), { status: 201 })));
r.put('/announcements/:id', requirePlatform(PP.ANNOUNCEMENTS_MANAGE), validate({ params: idParams, body: announcementSchema }), h(async (req, res) => sendSuccess(res, await platformService.saveAnnouncement(platformOf(req), req.params.id, req.body, meta(req)))));
r.delete('/announcements/:id', requirePlatform(PP.ANNOUNCEMENTS_MANAGE), validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await platformService.deleteAnnouncement(platformOf(req), req.params.id, meta(req)))));

// ── Settings, staff, audit ──
const settingsSchema = z
  .object({
    productName: text(80).min(2).optional(),
    supportEmail: email.nullable().optional(),
    supportPhone: nullable(40),
    signupPlanKey: planKey.optional(),
    signupTrialDays: z.number().int().min(0).max(365).optional(),
    signupsOpen: z.boolean().optional(),
    renewalReminderDays: z.array(z.number().int().min(1).max(90)).max(5).optional(),
    maintenanceMessage: nullable(500),
    mobileMinBuild: z.number().int().min(0).max(1_000_000).optional(),
    mobileLatestBuild: z.number().int().min(0).max(1_000_000).optional(),
    mobileDownloadUrl: z.string().trim().url().startsWith('https://').max(500).nullable().optional(),
    mobileReleaseNotes: nullable(1000),
  })
  .strict();
r.get('/settings', requirePlatform(PP.DASHBOARD), h(async (_req, res) => sendSuccess(res, await platformService.settings())));
r.put('/settings', requirePlatform(PP.SETTINGS_MANAGE), validate({ body: settingsSchema }), h(async (req, res) => sendSuccess(res, await platformService.saveSettings(platformOf(req), req.body, meta(req)))));
r.get('/staff', requirePlatform(PP.STAFF_MANAGE), h(async (_req, res) => sendSuccess(res, await platformService.listStaff())));
r.put('/staff', requirePlatform(PP.STAFF_MANAGE), validate({ body: z.object({ email, role: z.enum(PLATFORM_ROLES), active: z.boolean().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await platformService.saveStaff(platformOf(req), req.body, meta(req)))));
const auditQuery = pagination.extend({ action: text(80).optional(), businessId: text(24).optional(), actor: text(160).optional() });
r.get('/audit', requirePlatform(PP.AUDIT_READ), validate({ query: auditQuery }), h(async (req, res) => {
  const q = req.query as unknown as z.infer<typeof auditQuery>;
  const { items, total } = await platformService.auditLog(q);
  sendSuccess(res, items, { meta: pageMeta(q.page, q.limit, total) });
}));

// ── Legacy endpoints (the first platform screen and the phone app use them) ──
r.get('/businesses', requirePlatform(PP.TENANTS_READ), validate({ query: pagination.extend({ q: text(100).optional() }) }), h(async (req, res) => {
  const q = req.query as unknown as { q?: string; page: number; limit: number };
  const { items, total } = await subscriptionService.listBusinesses(q);
  sendSuccess(res, items, { meta: pageMeta(q.page, q.limit, total) });
}));
r.patch('/businesses/:id/subdomain', requirePlatform(PP.TENANTS_MANAGE), validate({ params: idParams, body: z.object({ subdomain: z.string().trim().toLowerCase().min(3).max(30) }).strict() }), h(async (req, res) => sendSuccess(res, await subscriptionService.setSubdomain(authOf(req), req.params.id, req.body.subdomain), { message: 'Address updated' })));
r.patch('/businesses/:id/subscription', requirePlatform(PP.BILLING_MANAGE), validate({ params: idParams, body: subscriptionSchema }), h(async (req, res) => sendSuccess(res, await platformService.setSubscription(platformOf(req), req.params.id, req.body, meta(req)), { message: 'Subscription updated' })));

/* ═════════════ Tenant side (signed-in members) ═════════════ */

export const tenantPlatformRouter = Router();
const t = tenantPlatformRouter;
t.get('/announcements', h(async (req: Request, res: Response) => sendSuccess(res, await tenantSide.announcements(authOf(req).businessId))));
t.get('/branding', h(async (req, res) => sendSuccess(res, await tenantSide.branding(authOf(req).businessId))));
t.put('/branding', requirePermission(PERMISSIONS.BUSINESS_MANAGE), validate({ body: brandingSchema }), h(async (req, res) => sendSuccess(res, await tenantSide.setBranding(authOf(req), req.body), { message: 'Branding saved' })));
t.put('/branding/domain', requirePermission(PERMISSIONS.BUSINESS_MANAGE), validate({ body: z.object({ host: text(253).nullable() }).strict() }), h(async (req, res) => sendSuccess(res, await tenantSide.setDomain(authOf(req), req.body.host))));
t.post('/branding/domain/verify', requirePermission(PERMISSIONS.BUSINESS_MANAGE), h(async (req, res) => sendSuccess(res, await tenantSide.verifyDomain(authOf(req)))));
