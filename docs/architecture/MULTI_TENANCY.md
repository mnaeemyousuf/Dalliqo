# Multi-tenancy and white-label

## 1. Model

* **Tenant = business** (`businesses` document). Users belong to one or more tenants through
  `businessMembers` (role + permissions + branch access).
* **Shared database, shared schema, row-level isolation**: every tenant document carries `businessId`.
  Chosen for cost and operational simplicity; the isolation controls below make it safe.
* A tenant is reached at the shared address, at `<subdomain>.<TENANT_BASE_DOMAIN>`, or at its own
  verified custom domain (white-label plans).

## 2. Isolation — defence in depth

| Layer | Mechanism | Where |
| --- | --- | --- |
| Identity | Access token carries `bid` (tenant), `mid` (membership), `sid` (session). Each request re-checks the session, the membership and that the tenant is ACTIVE. | `authContextService.resolveAuthContext`, `licenseService.assertTenantActive` |
| Repository | Tenant repositories build every filter as `{ ...filter, businessId }`; lookups by id include `businessId`, so a foreign id is a 404 (no existence oracle). | `repositories/tenantRepository.ts` |
| Model guard | The tenant-guard plugin throws before MongoDB is queried if a find/update/delete/count/aggregate on a tenant collection has no `businessId`. Deliberate cross-tenant reads must pass `skipTenantGuard` (platform code and sign-in only). | `models/plugins/tenant.ts` |
| Branch scope | Inside a tenant, members limited to branches only see those branches' records. | `allowedBranchIds` in the auth context |
| Realtime | Sockets join `business:<id>` rooms after the same token checks; events carry change notices only, clients re-fetch through REST. | `sockets/index.ts` |
| Files | Signed / unguessable URLs; stored under the tenant's folder. | `fileRoutes`, storage drivers |
| Platform | Staff actions go through `/api/platform` with platform permissions; every action is written to the platform audit log and to the tenant's own audit log. | `platform/accessService.ts` |

**Tests:** `tests/tenancy.test.ts` (guard and repositories), `tests/platform.test.ts → tenant isolation at scale`
(8 tenants × 3 clients: lists, reads, updates and deletes across tenants all return 404, guarded model refuses an
unscoped query), and the load test checks every list response under concurrency (0 leaks in 9,195 requests across 20 tenants,
see [load results](../qa/load-results.json)).

## 3. Tenant lifecycle

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: self sign-up or Control Center provisioning
  ACTIVE --> SUSPENDED: staff (e.g. unpaid) — sessions revoked
  SUSPENDED --> ACTIVE: reactivate
  ACTIVE --> CLOSED: off-board — sessions revoked
  SUSPENDED --> CLOSED
  CLOSED --> ACTIVE: reopen
  CLOSED --> [*]: purge (type the exact name) — all tenant data deleted
```

* **Provisioning** (`POST /api/platform/tenants`): creates the business, owner account with a temporary password
  (must be changed at first sign-in), default branch, categories, templates, chosen plan and trial or paid
  period, optional branding, and e-mails a password-setup link when SMTP is configured. No code or deploy needed.
* **Suspension** is enforced at sign-in, token refresh and on every request (403 `TENANT_SUSPENDED`); existing
  sessions are revoked immediately. Data is untouched.
* **Purge** only for CLOSED tenants: deletes every document with the tenant's `businessId` in every collection,
  its counters, and users who belong to no other tenant and are not platform staff. Take a tenant export first:
  `npm run backup -w @recrm/server -- --out ./exports/<name> --tenant <businessId>`.

## 4. White-label

Available when the effective licence has `whiteLabel: true` (ENTERPRISE and WHITE_LABEL plans by default, or any
plan configured so). Branding saved on other plans is kept but not shown.

| What | How |
| --- | --- |
| Name, logo, favicon, colours | `businesses.branding`; validated (https URLs or `/api/files/…`, `#RRGGBB` colours). The web app derives the full brand scale for light and dark themes from one colour at run time; the mobile theme uses the same colour. |
| Sign-in page | `GET /api/public/tenant` returns the branding of the tenant at that address; the sign-in page shows its logo, name, title and subtitle and applies its colours. |
| "Powered by Stateown" | `hidePoweredBy` |
| E-mail sender name | `emailFromName` → `"Name" <MAIL_FROM address>` (the platform's sending domain stays, so SPF/DKIM keep passing) |
| Custom domain | Tenant or staff sets `crm.agency.pk`; the API issues a token; the tenant adds TXT `_stateown-verify.crm.agency.pk = <token>`; **Verify** checks DNS. Only then does the host resolve to the tenant and is it allowed as a CORS origin (https only). The domain must also be added to the hosting service (Render → Custom Domains) for TLS. |

Tenants manage branding at **Settings → Branding & domain**; staff can do it from the tenant's page in the
Control Center.

## 5. Configuration per tenant (no code)

Plan, modules (add/remove), limits, add-ons, custom price, feature flags (force on/off), branding, domain,
status, members (reset password, enable/disable, transfer ownership) — all from the Control Center, all audited.
