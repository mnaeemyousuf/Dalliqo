import { Router } from 'express';
import { PERMISSIONS } from '@recrm/shared';
import { isDatabaseReady } from '../config/database';
import { auditController } from '../controllers/auditController';
import { metaController } from '../controllers/metaController';
import { authenticate, requirePasswordCurrent } from '../middleware/authenticate';
import { requirePermission } from '../middleware/authorize';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { listAuditQuery } from '../validators/audit.schemas';
import authRoutes from './authRoutes';
import businessRoutes from './businessRoutes';
import memberRoutes from './memberRoutes';
import crmRoutes from './crmRoutes';
import fileRoutes from './fileRoutes';
import { subscriptionRoutes } from './subscriptionRoutes';
import { platformRouter, tenantPlatformRouter } from '../platform/routes';
import { tenantSide } from '../platform/tenantSide';
import { metrics } from '../platform/metrics';
import mongoose from 'mongoose';
import { PlatformSettings } from '../platform/models';
import { entitlementGuard, requireModule } from '../middleware/entitlements';
import { apiKeyRoutes } from './apiKeyRoutes';
import { marketingRoutes, publicRoutes } from './marketingRoutes';
import { projectPublicRoutes, projectRoutes } from './projectRoutes';
import { aiRoutes } from './aiRoutes';
import { workRoutes } from '../modules/work/routes';
import { constructionRoutes } from '../modules/construction';
import { portfolioRoutes } from '../modules/portfolio';
import { associationPublicRoutes, associationRoutes } from '../modules/association';
import { webhookRoutes } from '../modules/integrations/webhooks';
import { roleRoutes } from '../modules/roles';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';
import { runDueJobs } from '../jobs/scheduler';
import { tenantService } from '../services/tenantService';

const api = Router();

api.get('/health', (_req, res) => {
  const db = isDatabaseReady();
  res.status(db ? 200 : 503).json({ success: db, data: { status: db ? 'ok' : 'degraded', database: db ? 'up' : 'down' } });
});

// Readiness: database answers a ping within 2 s. Load balancers route only to ready instances.
api.get('/health/ready', async (_req, res) => {
  let db = false;
  try {
    await Promise.race([mongoose.connection.db?.admin().ping(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000))]);
    db = isDatabaseReady();
  } catch {
    db = false;
  }
  const m = metrics.snapshot();
  res.status(db ? 200 : 503).json({ success: db, data: { status: db ? 'ready' : 'not_ready', database: db ? 'up' : 'down', uptimeSeconds: m.uptimeSeconds, eventLoopDelayMs: m.eventLoopDelayMs } });
});

// Which agency this address belongs to (sign-in page branding, "agency not found").
api.get('/public/tenant', async (req, res, next) => {
  try {
    const sub = tenantService.subdomainOf(req.hostname);
    res.setHeader('Cache-Control', 'no-store');
    const support = await tenantSide.support();
    res.json({
      success: true,
      data: {
        baseDomain: env.TENANT_BASE_DOMAIN ?? null,
        subdomain: sub,
        tenant: req.tenant ? { name: req.tenant.name, subdomain: req.tenant.subdomain, url: tenantService.urlFor(req.tenant) } : null,
        branding: req.tenant ? await tenantSide.publicBranding(req.tenant.businessId) : null,
        platform: support,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Mobile app version policy (public: the app checks it before sign-in).
api.get('/public/app-version', async (_req, res, next) => {
  try {
    const s = await PlatformSettings.findById('global').select('mobileMinBuild mobileLatestBuild mobileDownloadUrl mobileReleaseNotes').lean();
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ success: true, data: { minBuild: s?.mobileMinBuild ?? 0, latestBuild: s?.mobileLatestBuild ?? 0, downloadUrl: s?.mobileDownloadUrl ?? null, releaseNotes: s?.mobileReleaseNotes ?? null } });
  } catch (err) {
    next(err);
  }
});

// Hosts without always-on timers (Hostinger web hosting): a cron job calls this every minute.
api.post('/internal/jobs', async (req, res, next) => {
  try {
    const given = Buffer.from(String(req.get('x-cron-secret') ?? ''));
    const secret = Buffer.from(env.CRON_SECRET ?? '');
    if (!env.CRON_SECRET || given.length !== secret.length || !timingSafeEqual(given, secret)) {
      res.status(404).json({ success: false, code: 'ROUTE_NOT_FOUND', message: 'Not found' });
      return;
    }
    res.json({ success: true, data: await runDueJobs() });
  } catch (err) {
    next(err);
  }
});

api.use('/auth', authRoutes);
// Signed / unguessable links to locally stored files (local storage driver only).
api.use('/files', fileRoutes);
// Agency websites, portals and provider webhooks (no sign-in; each route checks its own token / slug).
api.use('/public', publicRoutes);
api.use('/public', projectPublicRoutes);
api.use('/public', associationPublicRoutes);

// Everything below requires a signed-in user with a non-temporary password.
// Each router enforces its own permissions; tenant scoping happens in repositories.
// Mounted per path so unknown routes still fall through to a 404.
const secured = [authenticate, requirePasswordCurrent];
api.use('/business', ...secured, businessRoutes);
api.use('/members', ...secured, entitlementGuard, memberRoutes);
api.use('/subscription', ...secured, subscriptionRoutes);
api.use('/platform', ...secured, platformRouter);
// Tenant-side view of the platform: announcements, own white-label branding and custom domain.
api.use(['/announcements', '/branding'], ...secured);
api.use(tenantPlatformRouter);
api.use('/api-keys', ...secured, requireModule('api'), requirePermission(PERMISSIONS.SETTINGS_MANAGE), apiKeyRoutes);
api.get('/audit-logs', ...secured, requirePermission(PERMISSIONS.AUDIT_READ), validate({ query: listAuditQuery }), asyncHandler(auditController.list));
api.get('/meta/permissions', ...secured, metaController.permissions);

// CRM modules. Auth runs only for these prefixes so unknown paths still 404.
const CRM_PREFIXES = [
  '/dashboard', '/my-day', '/search', '/branches', '/client-categories', '/clients', '/owners', '/properties', '/media',
  '/documents', '/uploads', '/notes', '/activities', '/matches', '/settings', '/followups', '/notifications',
  '/devices', '/exports', '/sync', '/deals', '/reports', '/transactions', '/transaction-categories', '/agreements', '/agreement-templates',
  '/verifications', '/saved-views', '/leases', '/installments', '/receipts',
  '/website', '/inquiries', '/campaigns', '/portal-links', '/portal-settings', '/whatsapp', '/ai', '/vouchers',
  '/projects', '/units', '/partners', '/partner-leads', '/maintenance', '/vendors',
  // v3.1 modules (server/src/modules/*)
  '/tasks', '/task-templates', '/approvals', '/contractors', '/site-reports', '/change-orders', '/construction',
  '/portfolio', '/association', '/webhooks', '/role-templates',
];
api.use(CRM_PREFIXES, ...secured, entitlementGuard);
api.use(marketingRoutes);
api.use(projectRoutes);
api.use(aiRoutes);
api.use(workRoutes);
api.use(constructionRoutes);
api.use(portfolioRoutes);
api.use(associationRoutes);
api.use(webhookRoutes);
api.use(roleRoutes);
api.use(crmRoutes);

export default api;
