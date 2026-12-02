# Production readiness report — Stateown enterprise SaaS

Date: 2 December 2026 · Release: `b02180f` + follow-up commit (demo memory hardening, rent-receipt visibility).
Everything below was run and measured; nothing is estimated unless it says so.

## 1. Verdict

| Area | Status |
| --- | --- |
| Multi-tenant SaaS core (provisioning, lifecycle, isolation) | **Ready** |
| Super Admin Control Center (web) | **Ready** |
| Dynamic licensing (plans, overrides, quotas, flags, reminders, expiry) | **Ready** — payments are recorded by staff; no payment provider integrated (by design) |
| White-label (branding, sign-in page, custom domains) | **Ready** — custom domains also need adding in Render for TLS |
| Horizontal scaling (stateless API, shared limits/sockets/jobs) | **Ready in code**; multi-instance not yet exercised on Render (needs paid plan + Atlas) |
| Backup / restore / tenant export | **Ready**; Atlas continuous backup to be enabled when the Atlas cluster exists |
| Live demo on Render | **Live and verified** — https://stateown.onrender.com |
| Production on Render | **Blocked on credentials**: MongoDB Atlas URI, SMTP, Cloudinary (see §7) |

## 2. Automated tests

| Suite | Result |
| --- | --- |
| Server (Jest, in-memory MongoDB replica set) | **344 passed**, 1 skipped, 0 failed (35 suites passed, 1 skipped) — re-run after the final fix |
| Web (Vitest + Testing Library) | **46 passed** (12 files) |
| Type checks (server, web, shared) | clean |
| CI on GitHub Actions (Linux, Node 22) | **success** — run 46728761576 |
| Android APK build (Flutter analyze + unit tests + release build) | **success** — run 46728775561, `apk-build-24` |

New tests in this release:

* `server/tests/platform.test.ts` — platform access control by role (VIEWER cannot change tenants or see staff;
  staff cannot lower own access); provisioning (temporary password, must-change, provisionedBy); suspension
  (sessions revoked, sign-in refused with `TENANT_SUSPENDED`, data kept); reactivation; purge (needs CLOSED and the
  exact name, removes only that tenant's data and orphan users); sign-ups closed; custom plan + quota
  (`QUOTA_EXCEEDED`), missing module, plan-in-use delete refused, licence override raises limit and adds module,
  plan edit reaches tenants; renewal reminders sent once, expiry after grace makes the tenant read-only; feature
  flag per tenant; announcements targeted by plan; white-label only on white-label plans, colour and URL
  validation, branding in `/auth/me`; custom domain claim conflict, DNS TXT verification (injected resolver),
  CORS allows only the verified https origin; isolation across 8 tenants (list/read/update/delete foreign ids → 404,
  unscoped query refused); MongoDB rate store shared between two instances, window reset, key reset.
* `server/tests/backup.test.ts` — full backup → restore into a fresh database (types preserved, counts match,
  refuses non-empty target), wipe and restore the live test DB then sign in and read data through the API;
  single-tenant export; tampered file rejected by checksum.
* `web/src/test/platform.test.tsx` — run-time brand theme for light and dark from one colour, reset on sign-out,
  invalid colour ignored; Control Center tabs follow the staff role; tenants refused; announcement banner shows
  maintenance message and drops `javascript:` links.

Migration test: migration 010 runs before every server test file (seeds plans, flags, settings) and on every demo
start; it is insert-only and was verified on the live demo (plans and platform settings present).

## 3. Security checks

Black-box scripts in `tools/security` against a freshly started local demo API, 2 Dec 2026:

| Script | Checks | Issues |
| --- | ---: | ---: |
| attack-surface (cross-agency reads, injection, escalation, uploads, token forgery/reuse, enumeration, headers, CORS) | 91 | 0 |
| cross-tenant-create | 30 | 0 |
| cross-tenant-update | 25 | 0 |
| role-access | 23 | 0 |
| abuse-and-limits | 22 | 0 |

One finding was fixed during this run: the activity feed showed rent-receipt entries (with amounts) to members who
have rentals access but not finance access; rent receipts now need `finance:read`, like installments.

Dependency audit (`npm audit --omit=dev`): engine.io (DoS, high) and cross-spawn (critical) fixed. Two moderate
advisories remain that need major upgrades (react-router-dom 7, i18next 27) — see
[SECURITY_ARCHITECTURE.md §8](../architecture/SECURITY_ARCHITECTURE.md#8-supply-chain-and-ci).

## 4. Performance (measured)

Multi-tenant load test, 20 tenants, one compiled API process + in-memory MongoDB + load generator on one laptop
(i7-8665U, 4 cores). Full table and method: [SCALABILITY_STRATEGY.md §3](../architecture/SCALABILITY_STRATEGY.md#3-measured-capacity-load-test),
raw data: [load-results.json](load-results.json).

| Users | Throughput | p50 | p95 | p99 | Errors |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 92 req/s | 103 ms | 164 ms | 219 ms | 0 % |
| 25 | 100 req/s | 242 ms | 355 ms | 422 ms | 0 % |
| 50 | 88 req/s | 554 ms | 789 ms | 1,088 ms | 0 % |
| 100 | 91 req/s | 1,043 ms | 1,903 ms | 2,462 ms | 0 % |
| 200 | 89 req/s | 2,101 ms | 3,826 ms | 5,738 ms | 0 % |

9,195 requests, **0 errors, 0 cross-tenant leaks**. One process saturates at ~90–100 req/s on this CPU
(≈ 13.6 ms CPU per request, profiled); capacity is added with instances. One hotspot found and fixed (JWT secret
parsed on every request).

## 5. Live deployment verification (Render demo)

Service `stateown` (`srv-dbsvgte1egvs73f0c9fg`, Free, Singapore), deploy `dep-dc7i4pbbc2fs73a48rsg` of `b02180f`:
status **live** at 19:43 UTC on 1 Dec 2026. Checks against https://stateown.onrender.com:

| Check | Result |
| --- | --- |
| `GET /api/health` | 200 `{"status":"ok","database":"up"}` |
| `GET /api/health/ready` | 200 `{"status":"ready","database":"up",…}` |
| `GET /api/v1/health` (versioned alias) | 200 |
| `GET /api/public/tenant` | 200, includes `platform` (product name, support, maintenance message) and `branding` |
| `GET /api/platform/dashboard` without a token | 401 (protected) |
| Web app `/login` | 200 |
| Logs after deploy | migrations ran, "API listening"; no out-of-memory (the 29 Nov deploy had failed with OOM at 512 MB — the demo now caps the Node heap and MongoDB cache) |

The Control Center was exercised end-to-end on a local copy of the same build (sign in as platform staff →
overview, tenants, tenant detail, branding save → the tenant's own session shows the new colour and name).
Signing in on the public demo host was not done by the agent (credentials are not entered on hosted sites);
the demo platform account is `platform@demo.recrm.test` with the demo password.

## 6. Requirements coverage

| Brief item | Delivered |
| --- | --- |
| 1 Scalable modular architecture | Modular monolith with a platform layer; stateless instances; documented boundaries |
| 2 Multi-tenant & white-label | Row-level isolation (3 layers), provisioning, lifecycle, branding, verified custom domains, sender name |
| 3 Super Admin Control Center | Dashboard, tenants CRUD + status + purge, branding, modules, plans/licences, quotas, usage, audit, announcements, settings, flags, staff roles, support actions |
| 4 Dynamic licensing | Unlimited plans, limits, modules, API/AI limits, trial/grace, renewals, reminders, expiry, overrides, add-ons, custom price; payment-provider-ready, no fake payments |
| 5 Config-driven | Plans, flags, settings, announcements, branding, licences, staff roles — all data |
| 6 Security | Tenant-active checks, platform RBAC, audit, redaction, shared rate limits, input validation; tests + black-box scripts |
| 7 Performance & reliability | Readiness probe, metrics, graceful shutdown with usage flush, pool settings, shared limits/sockets, job leases, load test, backup/restore |
| 8/11 Documentation | 9 documents in `docs/architecture`, `docs/deployment`, `docs/qa` + API reference |
| 9 Render deployment | Demo live and verified; production blueprint `render.yaml` ready; blocked on credentials |
| 10 Testing | Unit/integration/isolation/licensing/white-label/migration/backup-restore/regression/load — results above |

## 7. Remaining actions (owner)

1. **Create MongoDB Atlas** (M10+), copy the URI. This is the blocker for production on Render.
2. Render → New → Blueprint → this repo; enter `MONGO_URI`, SMTP, Cloudinary, `APP_WEB_URL`/`CORS_ORIGINS`/
   `PUBLIC_API_URL`, `PLATFORM_ADMIN_EMAILS` (procedure: [RENDER_DEPLOYMENT.md](../deployment/RENDER_DEPLOYMENT.md)).
3. Autoscaling needs a Render Professional workspace (else set 2 fixed instances).
4. Enable Atlas continuous backup; schedule the nightly logical backup to object storage.
5. Add custom domains in Render; protect `main` with the CI check.
6. Optional: integrate a payment provider (fields and code path ready); schedule the react-router 7 / i18next 27
   upgrades; add 2FA/SSO.
7. Hostinger production (dalliqo.naiqlabs.com) still runs the previous release; deploy this release there when
   wanted (insert-only migration, no data changes).

## 8. Known limitations

* Per-instance caches: plan/flag/role changes reach all instances within 30 s (suspension is immediate).
* Usage counters can lose up to 10 s of counts if an instance crashes.
* The public demo resets on every restart (in-memory) and its platform account is shared by everyone who knows the
  demo password — a visitor can change demo data until the next restart.
* Load figures are from a laptop; repeat `npm run loadtest` against staging on the target plan before launch.

---

# Addendum — v3.1 operating modules (2 December 2026)

Deployed to **production on Hostinger (https://dalliqo.naiqlabs.com)** — the owner's chosen target from this cycle on
(Render is no longer the deploy target). Commit `8bea81e`, Hostinger build `01a2353f` (completed in 1 m 9 s).

## Delivered

| Area | What |
| --- | --- |
| Product research | `docs/product/`: industry research (sourced), persona & workflow matrix (35+ personas), competitive feature analysis, master requirements (classified, prioritised, status), roadmap & tracker |
| Work engine | Tasks (assign, due, priority, recurring, linked records, overdue reminders), action plans (task templates), approvals (policies by kind/amount, 1–3 distinct approvers, requester can't decide, idempotent requests, module callbacks) |
| Construction | Daily site reports (one per project per day), contractors, change orders through approvals, project construction summary |
| Investment portfolio | Holdings, ownership & partners, valuations, income/expense entries, transparent formulas, no forecast/guarantee language |
| Associations | Public application form & member directory (consent-based, no phone numbers), verification/activation with member numbers, dues & renewals, lapse job, events with capacity, committees, complaints |
| Integrations | Webhooks: HMAC-signed, retries with backoff, delivery log, test button, SSRF protection (https only, private/metadata addresses refused, re-checked at delivery) |
| Roles | Tenant role templates; cannot exceed creator's rights; edits re-apply to members |
| AI | Mistral provider; 10 new tools (tasks, approvals, overdue installments, unit availability, construction, portfolio, association, team); writes only as user-confirmed proposals; every tool call audited; prompt-injection rule |
| Web | Tasks, Approvals, Construction, Portfolio, Association pages; Settings → Workflow; Security → Webhooks; Users → Roles; AI proposal cards for tasks/approvals |
| Mobile | Tasks and Approvals screens (More menu) |
| Data | Migration 011: grants new permissions from equivalent existing rights; adds portfolio/association modules to Enterprise & White-label (and portfolio to Business) |

## Verified

| Check | Result |
| --- | --- |
| Server tests | **354 passed**, 1 skipped (incl. `operations.test.ts` 8 scenarios, `mistral.test.ts`) |
| Web tests | **49 passed** |
| Security scripts on fresh local demo | 191 checks, **0 issues** |
| Live: `/api/health`, `/api/v1/health`, `/api/health/ready` | 200, database up |
| Live: new endpoints without a token (`/tasks`, `/approvals`, `/portfolio`, `/association`, `/construction`, `/role-templates`, `/webhooks`) | 401 (protected) |
| Live: web routes `/tasks`, `/approvals`, `/construction`, `/portfolio`, `/association` | 200, served bundle matches the build |
| Live: production cron | runs the new jobs (`task-overdue`, `webhook-retry`, `association-lapse`) |
| Local end-to-end (browser) | all new pages render for the demo owner; settings Workflow tab loads |

Not done by the agent: signing in on the production site (owner's accounts; the agent does not enter passwords on
hosted sites). Mistral not exercised live (no key configured on Hostinger yet).

## Remaining (owner)

1. Add `AI_PROVIDER=mistral` and `MISTRAL_API_KEY` in Hostinger → Node.js → Environment variables (the agent does not
   edit them: the API replaces the whole set and would wipe MONGO_URI/SMTP).
2. Sign in and try: Settings → Workflow (approval rules, an action plan), Users → Roles, Tasks, Approvals.
3. Associations: enable the module for an association tenant (Control Center → licence) and its website slug.
4. Later roadmap: OCR/RAG, voice, visual workflow builder, report builder, owner statements, procurement, payment/SMS/e-sign providers.
