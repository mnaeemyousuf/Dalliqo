# Stateown system architecture (enterprise SaaS)

Version 3.0 · December 2026. Related documents:
[Database schema](DATABASE_SCHEMA.md) · [Multi-tenancy](MULTI_TENANCY.md) · [Licensing](LICENSING_AND_SUBSCRIPTIONS.md) ·
[Security](SECURITY_ARCHITECTURE.md) · [Scalability](SCALABILITY_STRATEGY.md) · [Render deployment](../deployment/RENDER_DEPLOYMENT.md) ·
[Backup & DR](../deployment/BACKUP_AND_DISASTER_RECOVERY.md) · the earlier module-level [Architecture.md](Architecture.md).

## 1. Shape of the system

Stateown is a **modular monolith**: one Node.js API (Express + Mongoose) that serves every tenant, a React
web app and a Flutter mobile app as thin clients, and MongoDB as the single system of record. Modules are
separated by folder, service and route boundaries rather than by network hops. This is deliberate: at the
current scale (tens to low thousands of tenants) a monolith is cheaper to run, simpler to secure and easier
to keep consistent than microservices, while the boundaries below keep a later split possible.

```mermaid
flowchart LR
  subgraph Clients
    W[React web app<br/>tenant CRM + Control Center]
    M[Flutter app<br/>offline-first]
    P[Public pages<br/>agency sites, portals]
    I[Integrations<br/>API keys, webhooks]
  end
  LB[Render load balancer<br/>TLS, health checks]
  subgraph API["API instances (stateless, N copies)"]
    MW[Middleware: tenant resolve, metrics, rate limits,<br/>auth, licence & module guard, validation]
    MOD[Modules: CRM, deals, finance, rentals, projects,<br/>partners, marketing, AI, portals]
    PL[Platform layer: licensing, plans, flags,<br/>announcements, branding, provisioning, audit]
    J[Jobs with DB leases<br/>reminders, licence expiry, alerts]
    S[Socket.IO gateway]
  end
  DB[(MongoDB Atlas<br/>replica set)]
  EXT[SMTP · Cloudinary · FCM · Anthropic · WhatsApp]
  W & M & P & I --> LB --> MW --> MOD & PL
  MOD & PL & J --> DB
  S <--> DB
  MOD --> EXT
```

### Request path

1. `resolveTenant` — finds the tenant from the host (agency subdomain or verified custom domain).
2. `metrics.middleware` — counts requests, latency buckets and errors per minute (per instance).
3. `apiLimiter` — per-token ceiling (memory); credential and public-form limiters use the shared MongoDB store.
4. `authenticate` — JWT (HS256, KeyObject cached), session still active, membership re-checked,
   **tenant must be ACTIVE** (`licenseService.assertTenantActive`), request counted for usage.
5. `entitlementGuard` / `requireModule` — module in the effective licence; writes need a writable subscription.
6. `requirePermission` — role permissions inside the tenant.
7. `validate` — Zod schema; controller → service → tenant repository.

## 2. Modules

| Layer | Folder | Responsibility |
| --- | --- | --- |
| Platform | `server/src/platform/` | Plans, licences, quotas, usage counters, feature flags, announcements, platform staff & permissions, tenant provisioning and lifecycle, white-label branding and custom domains, platform audit, metrics, backup/restore, MongoDB rate-limit store, licence jobs |
| Identity | `services/authService`, `tokenService`, `authContextService` | Sign-up, sign-in, refresh rotation, sessions, password reset, tenant status checks |
| CRM and verticals | `services/*`, `routes/*` | Clients, properties, matching, follow-ups, deals, agreements, finance, rentals, installments, developer projects and units, channel partners, maintenance, marketing, AI |
| Jobs | `jobs/scheduler.ts` | Interval jobs with MongoDB leases; also callable by cron (`POST /api/internal/jobs`) |
| Realtime | `sockets/` | Change notices per tenant room; MongoDB adapter for several instances |

Configuration-driven parts (no code change, no release):
plans and their prices, modules, limits, trial and grace days, add-ons; per-tenant licence overrides;
feature flags (global, per plan, per tenant); announcements; sign-up plan and trial; renewal reminder days;
white-label branding and domains; platform staff roles. Tenant-level configuration that already existed
(pipeline stages, commission rules, categories, automation rules, permissions per member) is unchanged.

## 3. Platform layer (enterprise)

```text
server/src/platform/
├── models.ts          Plan, PlatformAdmin, PlatformAudit, FeatureFlag, Announcement, PlatformSettings, UsageCounter, RateBucket
├── licenseService.ts  effective licence = plan + add-ons + per-tenant overrides + clock; module/quota/tenant-status checks
├── usageService.ts    batched usage counters (requests/day, API calls/day) flushed every 10 s
├── flagService.ts     feature flags: global value, plan allow-list, per-tenant override
├── accessService.ts   platform staff roles → permissions; PLATFORM_ADMIN_EMAILS bootstrap; platform audit
├── platformService.ts Control Center operations (dashboard, tenants, provisioning, lifecycle, plans, flags, settings, staff)
├── tenantSide.ts      what tenants see: announcements, own branding/domain, support info
├── licenseJobs.ts     renewal reminders and expiry
├── backupService.ts   logical backup / restore (EJSON, gzip, SHA-256 manifest), tenant export
├── metrics.ts         per-instance request/latency/error metrics, event-loop delay, memory, DB pool
├── mongoRateStore.ts  express-rate-limit store shared by all instances
└── routes.ts          /api/platform/* (staff) and /api/announcements, /api/branding (tenants)
```

## 4. API surface

* All routes are served at **`/api/v1/*`** (versioned, for integrations) and `/api/*` (existing clients). Both
  mount the same router, so behaviour is identical. A future breaking change ships as `/api/v2` alongside.
* Response envelope: `{ success, data, message?, meta? }` or `{ success: false, code, message, details? }`.
* New error codes: `TENANT_SUSPENDED`, `QUOTA_EXCEEDED`, `PLATFORM_FORBIDDEN`, `FEATURE_DISABLED`,
  `SIGNUPS_CLOSED`, `DOMAIN_NOT_VERIFIED`.
* Platform endpoints are listed in [API.md](../api/API.md#platform-control-center).
* Health: `GET /api/health` (liveness), `GET /api/health/ready` (readiness: DB ping within 2 s).

## 5. Clients

* **Web** — `pages/PlatformPages.tsx` is the Control Center (overview, tenants, tenant detail with
  subscription / licence / branding / flags / users / activity, plans, flags, announcements, settings, staff,
  audit). Tabs and buttons follow the staff member's permissions (the API enforces them regardless).
  Tenants get Settings → Branding & domain and an announcement banner. White-label colours, title and favicon
  are applied at run time from one brand colour (`lib/branding.ts`), including the sign-in page of a
  tenant's own address.
* **Mobile** — reads branding and announcements from `/auth/me`: the theme takes the tenant's brand colour,
  My Day shows announcements, the subscription screen lists plans from the server. Suspended tenants are
  signed out with the server's message.

## 6. Decisions and trade-offs

| Decision | Why | Cost / revisit when |
| --- | --- | --- |
| Shared database, `businessId` on every document | One schema, one migration path, cheap per tenant | Very large tenants may later get a dedicated cluster (see Scalability §6) |
| Per-instance caches (30 s) for plans, licences, flags, staff roles | Saves several DB reads per request | Changes reach every instance within `PLATFORM_CACHE_MS`; set lower for faster propagation |
| Usage counters batched in memory, flushed every 10 s | No write per request | Up to 10 s of counts can be lost if an instance crashes |
| Rate limits: credentials/forms in MongoDB, API ceiling in memory | Security limits must hold across instances; the broad ceiling must be cheap | Move the API ceiling to Redis if abuse spreads across instances |
| No payment provider integrated | The brief forbids inventing one | Billing staff record payments; the licence model has the fields a provider webhook would set |
