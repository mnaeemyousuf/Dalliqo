# Stateown — full system audit (December 2026)

Scope: web app, API, database layer, security, performance, mobile build pipeline, production (dalliqo.naiqlabs.com).
Method: source review, the existing automated suites, new adversarial suites, a hands-on browser session on a local
seeded copy (all six roles), read-only probes of production, and load/volume tests on an isolated local stack.

**No password sign-in, load test or write was made against production.** Production checks were unauthenticated,
read-only and low volume (about 25 requests).

## 1. Verdict

| Area | Health | Notes |
| --- | --- | --- |
| Functionality (web) | Good | 29 app routes + 6 detail pages open without errors for the owner; list → detail → create journeys work; validation messages correct |
| Permissions / RBAC | Good after fix | Server enforcement correct for every role probed; web pages opened by URL now follow the same rules (was: page shell + "Something went wrong") |
| Multi-tenant isolation | Good | 0 leaks in 28 cross-tenant read/write attempts on v3.1 modules, 0 leaks under load (200 concurrent users, 20 tenants) |
| Security | Good after fixes | Source maps were public in production; 8 vulnerable production dependencies (6 high) — both fixed |
| Data integrity / concurrency | Good after fix | Two approvers deciding at the same moment left a fully approved request stuck as PENDING — fixed and covered by a test |
| Performance | Adequate | p95 187 ms at 10 concurrent users, ~76 req/s ceiling on the test laptop, 0 errors up to 200 users; deep pagination slow (518–639 ms at page 200) |
| Mobile app | Builds green | CI: analyze + tests + Android APK + iOS build green on the last commit; not exercised on a device in this audit (no Flutter/emulator on the audit machine) |

**Production readiness: ready for pilot customers** once this audit's fixes are deployed. Before wider launch:
production MongoDB backups verified by a restore drill, SMTP/Cloudinary/FCM credentials confirmed, and a load test
against a staging copy of the real hosting plan.

## 2. What was tested

### Automated suites (actual runs)

| Suite | Before | After |
| --- | --- | --- |
| Server (Jest, MongoDB replica set in memory) | 355 passed, 1 skipped (perf) | 371 passed, 1 skipped |
| New: `security.audit.test.ts` | — | 11 tests: cross-tenant IDOR on tasks, approvals, contractors, site reports, change orders, portfolio, association, webhooks, role templates, clients, projects; NoSQL operators in login and filters; prototype pollution and mass assignment; malformed/oversized bodies; stored-XSS payloads; forged, `alg:none`, expired and wrong-key JWTs; refresh-token reuse; removed member; privilege escalation by a limited member; spoofed image uploads (EXE, HTML, SVG); security headers; source maps |
| New: `concurrency.audit.test.ts` | — | 4 tests: simultaneous two-step approvals (5 rounds), cancel racing a decision, triple-clicked approval request, three simultaneous site reports for one day |
| New: `querycount.audit.test.ts` | — | database round trips per request |
| Web (Vitest) | 49 passed | 52 passed (new route-guard tests) |
| Type checks (server, web) | pass | pass |
| Production build (server tsc, web Vite) | pass | pass |
| Mobile (GitHub Actions) | green | unchanged (no mobile code changed) |

### Browser session (local seeded copy, served the way production serves it)

* Signed in as owner, agent, viewer, accountant and manager.
* Visited all app routes: dashboard, My Day, assistant, tasks, approvals, clients, properties, owners, matches,
  follow-ups, verifications, deals, agreements, projects, construction, partners, rentals, maintenance,
  installments, portfolio, association, finance, marketing, documents, reports, users, notifications, audit,
  settings, Control Center, unknown route.
* Opened detail pages for a client, property, deal, project, owner, lease, agreement and channel partner.
* Journeys: add client (empty form → required messages; invalid mobile → message; valid → created, number
  normalised, lead score computed); new task assigned to another member (appears under Everyone).
* Responsive: 375 px and 768 px on 11 routes — no page-level horizontal scroll; wide tables scroll inside
  their card.
* Console: no JavaScript errors; only expected 4xx from deliberate probes.

### Production probes (read-only)

| Check | Result |
| --- | --- |
| `/api/health` | 200, database up, 355 ms |
| Protected API without token (`/clients`, `/tasks`, `/approvals`, `/platform/tenants`, `/auth/me`, `/v1/clients`) | 401 each |
| `/.env`, `/server/.env` | 403 |
| `/package.json`, `/web/src/main.tsx` | SPA page only (no source) |
| HTTP → HTTPS | redirects |
| HSTS, CSP, nosniff, Referrer-Policy, COOP/CORP, frame-ancestors | present |
| CORS from a foreign origin | no `Access-Control-Allow-Origin` |
| JS source maps | **publicly served (1.18 MB)** → fixed in this release |
| Permissions-Policy | missing → added |
| `/api/ready` | 404 — the readiness path is `/api/health/ready` (docs said `/ready`) |

## 3. Findings

| # | Severity | Finding | Status |
| --- | --- | --- | --- |
| 1 | High | Simultaneous approvals on a two-approver request could both write PENDING, leaving a fully approved discount/refund/change order stuck forever (reproduced by test: 2 approvals, status PENDING) | **Fixed**: the decision write is conditional on the decision count it was computed from, with bounded automatic retry; test proves the failure before and the fix after |
| 2 | High | Production dependencies: `ws` (DoS), `websocket-driver` (memory exhaustion), `react-router` (ReDoS, open-redirect bypasses), `i18next` (prototype-walk DoS) — 8 advisories, 6 high | **Fixed**: `ws` ≥ 8.23.1 (override), `websocket-driver` 0.8.3, `react-router-dom` 7.x, `i18next` 26.x; `npm audit --omit=dev`: 0 vulnerabilities; web tests, type check and build pass |
| 3 | Medium | Production publishes full source maps of the web app (`/assets/*.js.map`) | **Fixed**: maps built as `hidden` (no reference in bundles) and the server answers 404 for any `.map` |
| 4 | Medium | A member who opens a page by URL that the sidebar hides (e.g. `/finance` for an agent) sees the page frame and "Something went wrong" | **Fixed**: route guard with the sidebar's permission + plan-module rules on 31 routes; clear "You don't have access to this page" message (EN/UR) |
| 5 | Medium | Store selectors returning a fresh `[]` when no membership is loaded cause an infinite re-render loop (found by the new guard test) | **Fixed** in the guard, sidebar and roles card (stable empty array) |
| 6 | Low | Cancelling an approval was not conditional on it still being pending (could overwrite a decision made at the same moment) | **Fixed** (conditional write, 409 if decided meanwhile); covered by test |
| 7 | Low | `GET /webhooks/:id/deliveries` answered 200 `[]` for another tenant's webhook id (no data exposed) | **Fixed**: 404 like every other foreign id |
| 8 | Low | Missing `Permissions-Policy` header | **Fixed** |
| 9 | Low | Task tiles "Open / Overdue / Due in 24 h" count only your own tasks but did not say so (owner saw 0 next to an open team task) | **Fixed**: "My open tasks / My overdue / Mine due in 24 h" |
| 10 | Low | Deep pagination: `/clients?page=200` 518–639 ms with 5 000 clients (skip-based paging) | Open — recommend keyset (cursor) paging for long lists; normal pages are 31–46 ms |
| 11 | Low | `/reports/commissions?groupBy=month` 459 ms with 5 000 deals | Open — recommend a pre-aggregated monthly rollup if tenants grow past ~10 000 deals |
| 12 | Low | Two web chunks over 500 kB (main 567 kB, dashboard 604 kB; 182/205 kB gzipped) | Open — split charts/PDF libraries into lazy chunks |
| 13 | Info | Login page shows fixed marketing numbers (128 listings, 42 deals, 96%) | Open — make them product claims or remove |
| 14 | Info | Seed/demo data has no tasks, approvals, construction, portfolio or association records, so those pages demo empty | Open — extend the seed |
| 15 | Info | Readiness endpoint documented as `/api/ready`; actual `/api/health/ready` | Open — docs only |

Checked and found sound (no change needed): account lockout after repeated failed logins; per-IP+email login,
register, reset, refresh, inquiry and AI rate limits; refresh-token rotation with reuse rejection; access tokens
15 min; separate secrets for access/refresh enforced at start-up; production start refuses missing SMTP, insecure
cookies or disabled rate limits; tenant guard plugin refuses unscoped queries; all user-supplied search text is
regex-escaped; uploads are checked by content (magic bytes), not by name or declared type; webhook URLs refuse
private/metadata addresses; AI tools run with the caller's permissions and are audited; no secrets committed to the
repository (only a documentation placeholder).

## 4. Performance (isolated local stack, Windows laptop, API + MongoDB + load generator on one machine)

Load test (`npm run loadtest`), 20 tenants × 40 clients × 20 properties, realistic read/write mix, 20 s per stage:

| Concurrent users | Requests | Req/s | p50 | p95 | p99 | Errors | Cross-tenant leaks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 1 572 | 79 | 122 ms | 187 ms | 230 ms | 0 % | 0 |
| 25 | 1 564 | 78 | 309 ms | 461 ms | 569 ms | 0 % | 0 |
| 50 | 1 506 | 75 | 660 ms | 977 ms | 1 261 ms | 0 % | 0 |
| 100 | 1 525 | 76 | 1 190 ms | 2 330 ms | 3 010 ms | 0 % | 0 |
| 200 | 1 495 | 75 | 2 559 ms | 4 531 ms | 6 807 ms | 0 % | 0 |

Throughput saturates at ~76 req/s on this machine; beyond ~10 simultaneous requests latency grows linearly (queueing,
no failures, no memory growth observed). Per endpoint (sequential / 20 concurrent):

| Endpoint | p50 sequential | Req/s at 20 concurrent |
| --- | --- | --- |
| `/health` (no database) | 12 ms | 420 |
| `/auth/me` | 30 ms | 59 |
| `/clients` | 30 ms | 65 |
| `/properties` | 22 ms | 105 |
| `/dashboard` | 29 ms | 67 |
| `/tasks` | 17 ms | 109 |

Every signed-in request costs 4 database reads for authentication (session, membership, user, business) — the
price of instant sign-out and permission changes. Volume test with 5 000 records per collection: first pages
25–70 ms, searches 25–84 ms, dashboard 204 ms uncached, sync first page 548 ms.

Capacity guidance: one Node process on comparable hardware serves roughly 60–80 signed-in requests per second
(≈ 300–600 active users of a CRM). For more, run 2+ instances behind the load balancer (Socket.IO Mongo adapter and
shared rate-limit store are already in place) and use a dedicated MongoDB.

## 5. Database

* 37 model files apply the tenant plugin, which throws on any query without a `businessId` filter (tested).
* Indexes cover list, search, matching, sync and uniqueness paths; deep-skip paging is the one weak spot (§3 #10).
* Atomic counters for document numbers; unique keys for per-day site reports, idempotent request keys and unit
  bookings (concurrency tests pass).
* Migrations run at start-up and are idempotent; backup/restore script exists and is covered by a test.
  **Not verified in this audit:** backups of the production database (no production database access was used).

## 6. Not covered / limits

* Production was not signed into, written to or load-tested (by policy). Its capacity on the Hostinger plan is
  unmeasured; run the load test against a staging copy on the same plan.
* The Flutter app was verified through CI only (analyze, unit tests, Android and iOS builds); no device run.
* Third-party services (SMTP, Cloudinary, FCM, Mistral/Claude, WhatsApp) were not called.

## 7. Files changed

* `server/src/modules/work/service.ts` — race-safe approval decide and cancel.
* `server/src/modules/integrations/webhooks.ts` — 404 for foreign webhook deliveries.
* `server/src/app.ts` — no source maps served; Permissions-Policy.
* `web/vite.config.ts` — hidden source maps.
* `web/src/App.tsx` — route guard; `layout/AppLayout.tsx`, `pages/OperationsPages.tsx` — stable selectors, task tile labels; `i18n/en.json`, `ur.json`.
* `package.json`, `web/package.json`, `package-lock.json` — dependency security updates.
* Tests: `server/tests/security.audit.test.ts`, `concurrency.audit.test.ts`, `querycount.audit.test.ts`, `web/src/test/guard.test.tsx`; tool: `server/src/scripts/bench.ts`.

## 8. Verification after fixes

* Server: **371 passed, 1 skipped (perf, run separately: passed), 0 failed** — 40 suites, 1 310 s.
* Web: **52 passed** (14 files); type checks and production builds pass.
* `npm audit --omit=dev`: **0 vulnerabilities**.
* Browser re-check on the rebuilt app: agent sees the access message on /finance; owner crawl of all routes clean; Urdu/RTL switch works after the i18next upgrade; `.map` returns 404; Permissions-Policy present.
* **Not yet deployed to production** at the time of writing.
