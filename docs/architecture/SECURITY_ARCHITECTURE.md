# Security architecture

Scope: the API, web app, mobile app, platform (Control Center) and hosting. Threats considered: cross-tenant
data access, account takeover, privilege escalation (tenant and platform), injection, abuse/DoS, secret leakage,
supply chain, data loss.

## 1. Identity and sessions

| Control | Detail |
| --- | --- |
| Passwords | argon2id (19 MiB, t=2, p=1); minimum strength rules; temporary passwords must be changed at first sign-in |
| Lockout | `MAX_FAILED_LOGINS` (5) → locked for `LOCKOUT_MINUTES` (15); per-IP and per-account sign-in limits in the shared store |
| Access token | JWT HS256, 15 min, issuer/audience checked, secret as a cached KeyObject; carries tenant, membership and session ids |
| Refresh token | Opaque, hashed at rest, rotated on every use; **reuse of a rotated token revokes the session** and is audited. Web: httpOnly, `SameSite=Strict`, `Secure` cookie scoped to `/api/auth`. Mobile: OS keystore. |
| Every request | Session still active, membership still active, **tenant ACTIVE** (suspension takes effect immediately), permission check |
| Password reset | Single-use hashed token, 30 min, no user enumeration in responses |
| API keys | Shown once, stored as SHA-256, tenant-scoped, need the `api` module, daily quota |

## 2. Authorization

* **Tenant roles and permissions** — `requirePermission` per route; owners/managers assign permissions per
  member; branch scoping inside a tenant. Matrix: [ROLE_PERMISSION_MATRIX.md](../ROLE_PERMISSION_MATRIX.md).
* **Platform roles** — `SUPER_ADMIN, OPERATIONS, BILLING, SUPPORT, VIEWER` mapped to permissions
  (`tenants:read/manage/delete`, `billing:manage`, `flags:manage`, `tenant-users:manage`, `announcements:manage`,
  `settings:manage`, `staff:manage`, `audit:read`, `system:read`). Every `/api/platform` route checks its
  permission server-side; closing a tenant needs `tenants:delete`. The first super admins come from
  `PLATFORM_ADMIN_EMAILS` (cannot be removed from the UI); staff cannot lower their own access.
* Tenant users never see platform data; platform staff act on tenants only through audited endpoints.

## 3. Tenant isolation

See [MULTI_TENANCY.md §2](MULTI_TENANCY.md#2-isolation--defence-in-depth). Summary: tenant id from the verified
token only (never from the request body), repository filters, a model-level guard that refuses unscoped queries,
404 for foreign ids, per-tenant socket rooms. Tested in unit/integration tests and under load.

## 4. Input, output and transport

* Zod validation on every body/query/param (`.strict()` — unknown fields rejected); Mongo operators in input are
  impossible because values are typed.
* Branding URLs must be https (or the app's own file links); colours must be `#RRGGBB`; announcement links are
  rendered only if they start with http(s) — `javascript:` URLs are dropped (tested).
* Helmet: API responses use `default-src 'none'`; the web app has a strict CSP (`script-src 'self'`), frame
  ancestors none. CORS: configured origins, tenant subdomains and **verified** custom domains (https only).
* Webhooks (WhatsApp) verified by HMAC over the raw body; cron endpoint by constant-time secret compare
  (returns 404 otherwise).
* Uploads: MIME allow-list, size limits per type, stored with unguessable names; signed URLs for local storage.

## 5. Abuse protection

| Limiter | Store | Limit |
| --- | --- | --- |
| Sign-in (per IP + account) | MongoDB (shared) when `RATE_LIMIT_STORE=mongo` | see `middleware/rateLimiters.ts` |
| Sign-up, password reset, public inquiry forms, AI | MongoDB (shared) | per IP / per token |
| Refresh | memory | per token and per IP |
| API ceiling | memory (per instance) | per bearer token |
| Daily API quota, monthly AI quota | MongoDB counters | from the licence |

Rate limiting cannot be disabled in production (startup check).

## 6. Secrets and logging

* Secrets only in environment variables (Render: `sync: false` / `generateValue`). The API refuses to start
  without required secrets, with short JWT secrets, or with identical access/refresh secrets.
* pino redaction: `authorization` and `cookie` headers, `set-cookie`, any `password`, `passwordHash`,
  `currentPassword`, `newPassword`, tokens and keys in logged objects.
* Platform audit details pass through `redact()` (keys like password, secret, token, key, hash are replaced).
* API responses never include password hashes, token hashes, API key hashes or other tenants' data. The
  temporary password from provisioning / reset is returned once to the staff member who created it.

## 7. Audit

* Tenant audit log: every create/update/delete, sign-in events, permission changes, exports (tenant-visible).
* Platform audit log: every Control Center action (actor, IP, tenant, redacted details); the same action is
  also written to the tenant's own log so the tenant can see what staff changed.

## 8. Supply chain and CI

* CI runs type checks, all tests and `npm audit --omit=dev --audit-level=high` on every push
  (`.github/workflows/ci.yml`).
* Audit on 2 Dec 2026 after `npm audit fix`: engine.io (DoS, high) and cross-spawn (critical, Windows-only
  build tool) fixed. Remaining, both moderate and needing major upgrades scheduled separately:
  `react-router-dom` 6 → 7 (open-redirect via backslash in `<Link>`; the app only links to its own paths) and
  `i18next` → 27 (prototype-pollution DoS in resource merging; resources are bundled, not user-supplied).

## 9. Known limitations

* Per-instance caches mean a revoked platform role or changed plan takes up to `PLATFORM_CACHE_MS` (30 s) to
  reach every instance. Tenant suspension revokes sessions immediately, independent of the cache.
* No WAF in front of Render; add Cloudflare in front of the custom domain for bot and L7 DDoS protection.
* No SSO/SAML yet; 2FA is not implemented (roadmap).
