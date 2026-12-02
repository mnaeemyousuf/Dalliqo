# Permission architecture

Three layers decide whether a request may run. All three are enforced on the server; clients only hide what the
user cannot use.

```mermaid
flowchart LR
  R[Request] --> L{Licence<br/>module in plan?<br/>tenant active?<br/>writable?}
  L -->|no| X1[402 / 403 MODULE_NOT_IN_PLAN / TENANT_SUSPENDED]
  L -->|yes| P{Member permission<br/>e.g. construction:manage}
  P -->|no| X2[403 FORBIDDEN]
  P -->|yes| S{Record scope<br/>tenant · branch · own deals ·<br/>own tasks · sensitive fields}
  S -->|outside| X3[404 (never reveals existence)]
  S -->|inside| OK[Service runs]
```

## 1. Licence (what the business bought)

Modules: `crm, matching, deals, reports, agreements, finance, branches, automation, marketing, rentals, projects,
ai, api, portfolio, association`. Route prefixes map to modules in `middleware/entitlements.ts` (e.g.
`/site-reports → projects`, `/portfolio → portfolio`, `/association → association`, `/webhooks → api`). See
[LICENSING_AND_SUBSCRIPTIONS](LICENSING_AND_SUBSCRIPTIONS.md).

## 2. Member permissions (RBAC)

* The catalogue lives in `shared/src/permissions.ts` (≈ 70 permissions in groups). A membership stores its
  permission list; **owners always hold every permission**, including ones added later.
* **Role presets** (`shared/src/roles.ts`): Member, Manager, Agent, Salesperson, Accountant, Viewer, Branch manager,
  Sales manager, Property manager, Finance manager, Marketing manager, Verification officer — one-click templates.
* **Tenant role templates (custom roles)** — `server/src/modules/roles`: a business defines roles like
  "Project sales officer" or "Association admin" as named permission sets, assigns them to members, and editing a
  role re-applies it to every member linked to it. Nobody can create a role with permissions they do not hold
  themselves. Applying uses the normal member update path (audit, realtime events).
* v3.1 permissions: `tasks:read_all`, `approvals:decide`, `construction:read/manage`, `portfolio:read/manage`,
  `association:read/manage`. Migration 011 granted them from equivalent existing rights.

### Persona → permission sets (defaults; tenants adjust)

| Persona | Starting point |
| --- | --- |
| Tenant owner / org admin | Owner (all) / Admin preset |
| Branch admin | Branch manager preset + branch access = SELECTED |
| Sales manager / broker | Sales manager preset (+ approvals:decide, tasks:read_all) |
| Agent | Agent preset (own deals only) |
| Builder admin / project manager | Manager preset or custom role with projects:*, construction:*, units:book |
| Finance manager / accountant | Finance manager / Accountant presets (+ portfolio for investment firms) |
| Property manager / landlord staff | Property manager preset |
| Association admin | custom role: association:read/manage, members:read |
| Investor (internal) | custom role: portfolio:read |
| Read-only | Viewer preset |
| Tenant, buyer, seller, investor (external), channel partner, vendor | **Not members** — they use token portals (tenant/buyer/partner/maintenance portals) that expose only their own records |

## 3. Record and field scope (ABAC rules)

| Rule | Where |
| --- | --- |
| Tenant isolation (`businessId`) on every query | repositories + tenant-guard plugin |
| Branch scope for branch-restricted members | `branchScope.ts`, repository scope |
| Agents see only deals they are on (`deals:read_all` lifts it) | `dealService.ownDealsFilter`, `recordAccess.readableDealIds` |
| Tasks: own + created unless `tasks:read_all` | `modules/work/service.ts` |
| Approvals: deciders see the queue; others only their requests; requester can never decide; each approver once | `approvalService.decide` |
| Field-level: owner floor price, CNIC/title documents, money amounts in the activity feed | `properties:view_floor_price`, `documents:read_sensitive`, `finance:read` (`recordAccess.ACTIVITY_TYPE_PERMISSION`) |
| Platform staff (Control Center) | separate platform roles, see [SECURITY_ARCHITECTURE](SECURITY_ARCHITECTURE.md) |

## 4. AI uses the same rules

The assistant receives only the tools whose permissions the member holds (`'*'` = every member, e.g. `my_tasks`);
each tool calls the same services with the member's auth context, so record/field scope applies unchanged. A tool the
model asks for but the member may not use is refused and audited (`ai.tool_refused`).

## 5. Tests

`tests/tenancy.test.ts`, `tests/branches.test.ts`, `tests/operations.test.ts` (task visibility, segregation of duties,
role templates cannot exceed the creator), `tests/platform.test.ts`, `tests/ai.test.ts`, black-box
`tools/security/role-access.mjs` and cross-tenant scripts.
