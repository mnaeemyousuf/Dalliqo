# Stateown — Target architecture and release plan (R3 → R6)

Owner decision, 2 Jan 2027:
- **Stack:** React + Node/Express (TypeScript) on the web, Flutter for the mobile apps, **MySQL** as the database, deployed on **Hostinger**.
- **Model:** one system, delivered to clients release by release and white-labelled to 100–150+ builders and agencies.
- **Control Center:** everything for a new client is configured there, with no code change and no separate copy of the system.

## 1. Principles

1. **One codebase, one deployment, many tenants.** No per-client forks, branches or databases. A new white-label client is a row in the Control Center, not a deploy.
2. **Configuration over code.** Branding, domain, modules, roles and permissions, pipeline stages, custom fields, lead sources, website content, plans and limits are all data. If a client asks for something that needs code, it becomes a product feature behind a flag for everybody.
3. **Tenant isolation is enforced in one place.** Every business-owned row carries `business_id`, and the repository layer adds it to every query. Controllers never build unscoped queries. This is tested automatically.
4. **Stateless app servers.** No sessions, files or queues on local disk or in memory that must survive a restart. This lets the same code move from Hostinger web hosting to Hostinger Cloud/VPS, or to several instances, by changing env vars only.
5. **Every list is paginated and indexed.** No unbounded queries, no N+1 loads. Every hot query has a composite index that starts with `business_id`.
6. **Fail small.** One tenant's heavy import or report must not take the others down. Per-tenant rate limits, job queues with limits, timeouts on every external call.

## 2. Stack

| Layer | Choice | Notes |
|---|---|---|
| Web app, marketplace, seller websites | React 18 + Vite + Tailwind (existing `web/`) | Served by the same Node app; seller sites resolve the tenant from the domain |
| API | Node 22 + Express + TypeScript (existing `server/`) | Zod validation, JWT + refresh tokens, permissions from `shared/` |
| Database | **MySQL 8** on Hostinger (app connects to `127.0.0.1:3306`) | Replaces MongoDB Atlas; no external DB service needed |
| Data access | **Drizzle ORM + mysql2** (recommended) | Pure TypeScript, no native binary (safe on shared hosting), typed queries, SQL migrations with drizzle-kit |
| Mobile | **Flutter** (existing `mobile/`) | Same REST API; offline sync kept (`uuid`, `version`, `deleted_at`) |
| Files | Object storage (Cloudinary or S3-compatible) | Never the app's local disk |
| Jobs | Hostinger cron → `/api/internal/jobs` (exists) plus a MySQL `jobs` table | Move to a worker process when on VPS |
| Cache | In-process LRU per instance (tenant config, domain map) | Redis only when we run more than one instance |
| E-mail / SMS / WhatsApp | Provider adapters configured per tenant in the Control Center | Platform defaults with per-tenant override |

## 3. Where the code is today (honest state)

- The backend is a complete MERN system, but the "M" is **MongoDB (Mongoose, Atlas)**:
  - 38 models;
  - 117 files import mongoose;
  - 77 `populate` calls and 6 aggregations;
  - 8 repositories;
  - tenant guard plugin on `businessId`;
  - offline-sync fields.
- Switching to MySQL is therefore a real migration of the data layer. It is not a config change.
- What stays as it is: routes, controllers, validation, permissions, React screens, Flutter app, and the business logic inside the services.
- Releases 1–2 are the frontend preview on sample data (`isPreview`, fixtures).
- Some R2 features exist only in the preview and need backend tables in R3:
  - builder ↔ agent network and unit allocation;
  - white-label site config (today in the browser's localStorage);
  - marketplace;
  - enterprise suite screens.

## 4. MySQL design

- **IDs:** `CHAR(24)` ObjectId-format keys, generated in the app. This is the same format the web and Flutter apps use today, so there are no frontend changes, and data copies 1:1 from MongoDB.
- **Tenant key:** `business_id CHAR(24) NOT NULL` on every business-owned table. Every index starts with it, for example `(business_id, deleted_at, updated_at)`.
- **Branch scope:** `branch_id` where the current model has it. The repository enforces it for branch-restricted members.
- **Audit and sync columns:** `created_by`, `updated_by`, `created_at`, `updated_at`, `version`, `deleted_at`. Soft delete everywhere; hard delete only by retention jobs.
- **Flexible data:**
  - MySQL `JSON` columns for custom fields, tenant settings, site content and portal preferences.
  - Fields that are filtered or sorted on become real columns (generated columns plus indexes when a JSON field turns hot).
- **Money:** `DECIMAL(15,2)` plus a currency column. Never floats.
- **Replacing `populate`:** explicit joins in repositories, or batched `IN (...)` lookups. No per-row queries.
- **Transactions:** deal closing, installment posting, unit allocation and journal entries run in MySQL transactions. This is stronger than the Mongo version.
- **Migrations:** versioned SQL in the repo, applied on boot. The server already opens the port first and answers 503 until migrations finish.

## 5. Multi-tenant configuration (Control Center)

| Tables | What they drive |
|---|---|
| `businesses`, `plans`, `licenses`, `feature_flags` | Who the client is, what they pay for, which modules are on, seat/listing/storage limits, trial and expiry |
| `domains` | Subdomain and custom domain → tenant. Resolved per request from an in-memory map, refreshed on change |
| `sites` | White-label website: logo, colours, hero text, about, address, e-mail, hours, WhatsApp, which sections show, "Powered by Stateown" |
| `roles`, `role_permissions` | Default roles from `shared/`, plus per-tenant custom roles |
| `settings` (JSON, versioned) | Pipeline stages, lead sources, custom fields, numbering, templates, notification rules, integrations |
| `business_agents`, `unit_allocations` | Builder ↔ independent agent network across tenants |

- Tenant config is cached per instance and invalidated by a `config_version` bump, so Control Center changes show up within seconds.
- Onboarding a client = create business → choose plan → attach domain and SSL → upload logo/colours → invite the owner.

## 6. Capacity on Hostinger (100–150 white-label clients)

- **What the load looks like:** 150 builders and agencies means roughly a few thousand staff users plus public marketplace traffic. A single well-indexed Node + MySQL app handles this comfortably.
- **The real risks are different:** missing indexes, unpaginated lists, heavy reports, image handling on the app server, and the hosting plan's process/RAM/connection limits.
- **Controls:**
  - pool cap on MySQL connections;
  - pagination and indexes checked in code review;
  - reports and exports run as jobs;
  - images go straight to object storage;
  - per-tenant and per-IP rate limits;
  - public marketplace pages cached (HTTP cache and CDN).
- **Proof before onboarding many clients:**
  - load test (k6) with seeded data for 150 tenants;
  - target p95 below 300 ms on the main lists at expected peak;
  - slow-query log reviewed every release.
- **Upgrade path:** Hostinger web hosting → Hostinger Cloud → Hostinger VPS, all with the same code. On VPS: 2+ app instances behind a reverse proxy, Redis for cache and rate limits, a separate worker for jobs, MySQL on its own resources. Only env vars change.
- **Backups:** daily MySQL dump kept off-server, Hostinger backups, and per-tenant export from the Control Center.
- **Monitoring:** health endpoint, uptime check, error alerts, and per-tenant usage (already in `platform/usageService`).

## 7. Release plan

| Release | Scope | Done when |
|---|---|---|
| **R1** (done) | UI preview | — |
| **R2** (done, 2 Jan 2027) | Complete frontend on sample data: all personas, marketplace, seller websites, portals, preview APK, manuals | Live at demo.stateown.com |
| **R3 — backend core (partial)** | MySQL schema + Drizzle + migrations; auth, users, roles; Control Center (businesses, plans, licenses, flags, domains, sites); settings; properties and listings; clients/leads and follow-ups; projects, units and allocation; builder ↔ agent network; marketplace listings and inquiries; seller websites from the DB; file uploads to object storage. Web and Flutter switch these modules from sample data to the API, one module at a time (per-module data source flag) | Those modules save real data on Hostinger MySQL; tenant-isolation tests pass; load test on R3 modules |
| **R4 — backend complete** | Deals and sales desk, installment plans and receipts, accounts/books and commissions, leases and maintenance, procurement, construction, handover, land bank, documents and agreements, notifications (e-mail/SMS/WhatsApp), inbox, calendar, reports and report builder, audit log, Flutter offline sync on MySQL, portals (client/owner/partner) on real data; one-time migration of existing MongoDB data to MySQL; MongoDB removed | No screen uses sample data; full regression and role audit pass |
| **R5 — end-to-end and UAT** | Real journeys with the client (lead → visit → booking → installments → handover), performance and security review, backups and restore drill, onboarding of the first white-label clients | Client sign-off |
| **R6 — launch** | Production launch, AI assistant, 30 days support, runbooks for adding new white-label clients | Live |

## 8. Rules for every release

- New features ship as configuration plus a feature flag, never as a client-specific branch.
- Every new table has `business_id` and indexes starting with it, and is covered by the tenant-isolation test.
- Every new list endpoint is paginated. Every new heavy operation is a job.
- The Flutter app and the web app use the same API and the same permission strings from `shared/`.
- Deploy target: Hostinger (dalliqo.naiqlabs.com for the app, demo.stateown.com for previews).
