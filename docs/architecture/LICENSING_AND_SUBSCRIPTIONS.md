# Licensing and subscriptions

## 1. Concepts

| Term | Meaning |
| --- | --- |
| **Plan** | A row in `plans`: modules, limits, prices (monthly/annual), trial days, grace days, white-label, public/private, active, add-ons. Unlimited plans can be created from the Control Center. |
| **Subscription** | On the tenant: plan key, status (`TRIAL`, `ACTIVE`, `PAST_DUE`, `EXPIRED`, `CANCELLED`), cycle, trial end, period end, history. |
| **Licence override** | Per tenant, on top of the plan: add or remove modules, change any limit (or make it unlimited), enable add-ons, custom monthly price, note. |
| **Effective licence** | What the API enforces: `plan + add-ons + overrides + clock + tenant status`, computed by `licenseService.effective()` and cached per instance for `PLATFORM_CACHE_MS` (30 s). |

Default plans (seeded once, then editable): FREE, STARTER, PROFESSIONAL, BUSINESS, ENTERPRISE (public) and
WHITE_LABEL (private, custom pricing). Prices are in PKR.

## 2. Limits (quotas)

| Kind | Counted as | When exceeded |
| --- | --- | --- |
| `users` | active members | 403 `PLAN_LIMIT_REACHED` (adding a member) |
| `branches` | branches | 403 `PLAN_LIMIT_REACHED` |
| `storageMb` | stored file bytes | 403 `PLAN_LIMIT_REACHED` (upload) |
| `properties`, `clients`, `projects` | records | 403 `QUOTA_EXCEEDED` on create. Leads from the agency website / WhatsApp are never dropped by a quota. |
| `apiRequestsPerDay` | API-key requests per UTC day (`usageCounters`) | 429 `QUOTA_EXCEEDED` |
| `aiCallsPerMonth` | AI requests this month, also capped by `AI_MONTHLY_LIMIT` | 429 |

`null` = unlimited. Each error carries `{ kind, limit, used }` so clients can show the numbers.

## 3. Status over time

```mermaid
stateDiagram-v2
  [*] --> TRIAL: sign-up (settings: sign-up plan + trial days) or provisioning
  TRIAL --> ACTIVE: payment recorded / plan set by billing staff
  TRIAL --> EXPIRED: trial end passed (licence job)
  ACTIVE --> PAST_DUE: period end passed (computed, grace days running)
  PAST_DUE --> ACTIVE: renewal recorded
  PAST_DUE --> EXPIRED: period end + plan grace days passed (licence job)
  EXPIRED --> ACTIVE: renewal recorded
  ACTIVE --> CANCELLED: cancelled by staff
```

* **Writable** statuses: TRIAL, ACTIVE, PAST_DUE. EXPIRED/CANCELLED tenants keep full read access to their
  data (and can export it) but writes return 402 `SUBSCRIPTION_EXPIRED`.
* The status is computed from the clock on every check (`effectiveStatus`), so a lapsed trial is enforced even
  before the job runs; the job then records it.

## 4. Lifecycle jobs (`platform/licenseJobs.ts`)

| Job | Interval | Does |
| --- | --- | --- |
| `license-reminders` | 6 h | For trials and paid periods ending within the largest reminder window (Platform settings, default 7, 3, 1 days): notifies the owners in-app and by e-mail once per reminder day per period, records `RENEWAL_REMINDER`. |
| `license-expiry` | 1 h | Marks lapsed trials and paid periods past their grace days as `EXPIRED`, records `EXPIRED` in history and the tenant audit log, tells the owners. |

Both run under the scheduler's MongoDB lease (once per tick across all instances) and through the cron endpoint
on hosts without timers. Both are idempotent.

## 5. Renewals, upgrades and payments

* Tenants see their plan, usage and the public plans at Settings → Subscription and **request** a change
  (`UPGRADE_REQUESTED` in history; staff see it on the tenant page).
* Billing staff record the change or payment in the Control Center (plan, status, cycle, period end, amount,
  reference, note). A new period clears the reminders already sent.
* **No payment is taken by the system.** No payment provider is integrated (by design — none was specified).
  The data model is provider-ready: a provider webhook would call the same `setSubscription` path with
  `amount` and `reference` set, and could set `PAST_DUE` on a failed charge.

## 6. Feature flags

`featureFlags`: global `enabled`, optional plan allow-list, per-tenant override (force on/off). Unknown flags
count as on, so code can ship before its flag. Current flags: `ai_assistant`, `public_projects`,
`partner_portal`, `buyer_alerts`, `portal_maintenance`, `self_signup`. The effective map is returned in
`entitlements.features` so clients can hide what is off; the API checks the flag itself (`FEATURE_DISABLED`).

## 7. Where it is enforced

| Check | Code |
| --- | --- |
| Tenant active | `authContextService`, `authService.issueSession/refresh`, `apiKeyService.resolve` |
| Module | `middleware/entitlements.ts` (route prefix → module), `requireModule`, `subscriptionService.hasModule` |
| Writable | `entitlementGuard` for non-GET requests |
| Quotas | `licenseService.assertQuota` in client/property/project creation, member invites, branches, uploads, API keys, AI |
| Flags | `flagService.assertEnabled` in the AI client, buyer tools, partner portal, maintenance portal |

## 8. Tests

`tests/platform.test.ts → dynamic licensing` (custom plan, quota hit, module missing, plan in use cannot be
deleted, licence override raises the limit and adds a module, plan edit reaches tenants),
`→ renewal reminders once and expiry after grace`, `tests/phase3.test.ts` (expiry makes the account read-only).
