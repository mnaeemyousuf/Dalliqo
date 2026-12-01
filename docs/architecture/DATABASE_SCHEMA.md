# Database schema

MongoDB (Atlas replica set in production; an in-memory replica set in tests and the demo). Mongoose models
live in `server/src/models` (tenant data) and `server/src/platform/models.ts` (platform data). The older
field-by-field reference is [database/Database.md](../database/Database.md); this document covers the shape,
the tenancy rule and everything added for the SaaS platform.

## 1. Two kinds of collections

| Kind | Rule | Collections |
| --- | --- | --- |
| **Tenant** | Every document has `businessId`. The tenant guard plugin rejects any query on these collections without a `businessId` filter. Indexes start with `businessId`. | clients, properties, propertyOwners, followUps, matches, notes, activities, deals, agreements, agreementTemplates, transactions, transactionCategories, leases, installmentPlans, projects, projectUnits, channelPartners, maintenance, inquiries, campaigns, portalLinks, savedViews, settings, branches, clientCategories, fileAssets, notifications, syncRecords, auditLogs, aiUsage, apiKeys, businessMembers, counters (id prefix) |
| **Platform** | No `businessId` guard; only the platform layer and identity code read them. | businesses, users, sessions, passwordResetTokens, plans, platformAdmins, platformAuditLogs, featureFlags, announcements, platformSettings, usageCounters, rateBuckets, socketEvents, jobLocks, migrations |

## 2. Entity relationships

```mermaid
erDiagram
  BUSINESS ||--o{ BUSINESS_MEMBER : has
  USER ||--o{ BUSINESS_MEMBER : "belongs via"
  USER ||--o{ SESSION : signs-in
  BUSINESS }o--|| PLAN : "subscription.plan (key)"
  BUSINESS ||--o{ USAGE_COUNTER : counts
  BUSINESS ||--o{ PLATFORM_AUDIT : "actions on"
  PLATFORM_ADMIN }o--|| USER : is
  FEATURE_FLAG }o--o{ BUSINESS : "tenant overrides"
  ANNOUNCEMENT }o--o{ BUSINESS : targets
  BUSINESS ||--o{ BRANCH : has
  BUSINESS ||--o{ CLIENT : owns
  BUSINESS ||--o{ PROPERTY : owns
  PROPERTY }o--|| PROPERTY_OWNER : "listed by"
  CLIENT ||--o{ MATCH : gets
  PROPERTY ||--o{ MATCH : gets
  CLIENT ||--o{ FOLLOW_UP : has
  CLIENT ||--o{ DEAL : buys
  PROPERTY ||--o{ DEAL : sold-in
  DEAL ||--o{ TRANSACTION : pays
  BUSINESS ||--o{ PROJECT : develops
  PROJECT ||--o{ PROJECT_UNIT : contains
  PROJECT_UNIT ||--o| INSTALLMENT_PLAN : "sold on"
  BUSINESS ||--o{ CHANNEL_PARTNER : works-with
  PROPERTY ||--o{ LEASE : rented
  PROPERTY ||--o{ MAINTENANCE : tickets
```

## 3. Platform collections (new)

### `businesses` (tenant record; extended)

| Field | Type | Notes |
| --- | --- | --- |
| `status` | `ACTIVE` \| `SUSPENDED` \| `CLOSED` | Suspended/closed tenants cannot sign in, refresh or call the API |
| `statusReason`, `statusChangedAt` | string, date | Shown in the Control Center |
| `subscription.plan` | string (plan key) | Any key in `plans`; no enum, so new plans need no release |
| `subscription.status` | `TRIAL` \| `ACTIVE` \| `PAST_DUE` \| `EXPIRED` \| `CANCELLED` | `EXPIRED` is also set by the licence job |
| `subscription.trialEndsAt`, `currentPeriodEnd`, `cycle` | date, date, `MONTHLY`/`ANNUAL` | |
| `subscription.license` | `{ addModules[], removeModules[], limits{}, addOns[], customPriceMonthly, note }` | Per-tenant overrides on top of the plan |
| `subscription.remindersSent` | number[] | Reminder days already sent this period; cleared when the period changes |
| `subscription.history[]` | events | `TRIAL_STARTED, UPGRADE_REQUESTED, PLAN_CHANGED, PAYMENT_RECORDED, CANCELLED, LICENSE_CHANGED, EXPIRED, RENEWAL_REMINDER` |
| `branding` | `{ displayName, logoUrl, faviconUrl, primaryColor, accentColor, loginTitle, loginSubtitle, emailFromName, supportEmail, supportPhone, hidePoweredBy }` | Applied only on white-label plans |
| `customDomain` | `{ host, token, verifiedAt }` | Unique host (partial index); verified by DNS TXT |
| `lastActiveAt`, `provisionedBy` | date, ObjectId | |

Indexes: `subdomain` (unique, partial), `customDomain.host` (unique, partial), `{status, subscription.status}`,
`subscription.currentPeriodEnd`, `subscription.trialEndsAt`.

### `plans`

`key` (unique, `^[A-Z][A-Z0-9_]{1,39}$`), `name`, `description`, `modules[]`, `limits{users, branches, storageMb,
properties, clients, projects, apiRequestsPerDay, aiCallsPerMonth}` (null = unlimited), `priceMonthly`,
`priceAnnual`, `currency`, `trialDays`, `graceDays`, `whiteLabel`, `isPublic`, `active`, `sortOrder`,
`addOns[{key, name, priceMonthly, modules[], limits{}}]`. Seeded by migration 010 with FREE, STARTER,
PROFESSIONAL, BUSINESS, ENTERPRISE and WHITE_LABEL (`$setOnInsert`, so edits are never overwritten).

### Others

| Collection | Fields | Indexes / retention |
| --- | --- | --- |
| `platformAdmins` | `userId`, `role` (SUPER_ADMIN, OPERATIONS, BILLING, SUPPORT, VIEWER), `active`, `createdBy` | unique `userId` |
| `platformAuditLogs` | `actorId`, `actorEmail`, `action`, `businessId`, `details` (secrets redacted), `ip`, `at` | `{at:-1}`, `{businessId, at}`, `{action, at}` |
| `featureFlags` | `key`, `description`, `enabled`, `plans[]`, `tenants[{businessId, enabled}]` | unique `key` |
| `announcements` | `title`, `body`, `level`, `linkUrl`, `linkLabel`, `plans[]`, `businessIds[]`, `startsAt`, `endsAt`, `active` | `{active, startsAt, endsAt}` |
| `platformSettings` | `_id: 'global'`, `productName`, `supportEmail`, `supportPhone`, `signupPlanKey`, `signupTrialDays`, `signupsOpen`, `renewalReminderDays[]`, `maintenanceMessage` | single document |
| `usageCounters` | `businessId`, `key` (`requests:YYYY-MM-DD`, `api:YYYY-MM-DD`), `count`, `updatedAt` | unique `{businessId, key}`, TTL 400 days |
| `rateBuckets` | `_id` (`rl:<limiter>:<key>`), `hits`, `resetAt` | TTL on `resetAt` |
| `socketEvents` | Socket.IO MongoDB adapter relay | TTL 1 hour (`SOCKET_ADAPTER=mongo` only) |

## 4. Migrations

`server/src/migrations/NNN-*.ts`, run in order at every start (and by `npm run migrate`). Each is
idempotent and recorded in `migrations`. **010-platform** seeds plans, feature flags and the platform
settings document; nothing existing is modified. Rollback: migrations only insert, so rolling back the code is
safe; the new collections are ignored by older versions.

## 5. Sizing notes

* Every hot tenant query is covered by a compound index starting with `businessId` (see each model).
* Large tenants: properties and clients are paginated server-side (max 100 per page); exports stream.
* Counters per tenant per day: two documents a day per active tenant (≈ 730/year), expiring after 400 days.
