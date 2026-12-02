# Master product requirements

Classification: **EC** Essential Core · **PRO** Professional · **ENT** Enterprise · **IND** Industry-specific ·
**ADD** Optional add-on · **FUT** Future enhancement. Status: ✅ built · 🆕 built in v3.1 · 🟡 partial · ⏳ planned.
Priority: P0 (now) · P1 (next) · P2 (later). "Validate" = depends on judgement only; confirm with customers.
Module key = the licence module that switches it on.

## 1. Platform foundation

| Req | Class | Module | Status | Pri | Notes |
|---|---|---|---|---|---|
| Multi-tenant isolation (3 layers) | EC | crm | ✅ | P0 | [MULTI_TENANCY](../architecture/MULTI_TENANCY.md) |
| Super Admin Control Center | ENT | platform | ✅ | P0 | plans, licences, flags, branding, staff, audit |
| Dynamic plans, quotas, add-ons | ENT | platform | ✅ | P0 | |
| White-label + custom domains | ENT | platform | ✅ | P0 | |
| Per-member permissions | EC | crm | ✅ | P0 | |
| **Tenant role templates (custom roles)** | PRO | crm | 🆕 | P0 | create roles from permission sets, assign to members, edits propagate |
| Field-level access | ENT | — | 🟡 | P1 | floor price, CNIC, finance fields gated today; generic field rules ⏳ |
| Country/market config (currency, units, timezone, language) | EC | crm | ✅ | P0 | PKR/marla/kanal/sq ft/yd/m/acre, en/ur; tax rules per tenant ⏳ |
| API keys | PRO | api | ✅ | P0 | |
| **Webhooks (subscriptions, signed delivery, retries, logs)** | PRO | api | 🆕 | P0 | |
| Integrations: email ✅, push ✅, WhatsApp Cloud API ✅ (needs account), SMS/payments/e-sign | ADD | — | 🟡 | P1 | marked active only when configured |

## 2. CRM & relationships

| Req | Class | Status | Pri |
|---|---|---|---|
| Leads/contacts, sources, scoring, temperature, assignment | EC | ✅ | P0 |
| Duplicate detection | EC | ✅ | P0 |
| Merge duplicates | PRO | 🟡 | P1 |
| Pipelines (configurable stages) | EC | ✅ | P0 |
| Follow-ups, reminders, timeline, notes, attachments | EC | ✅ | P0 |
| Custom fields & tags | PRO | 🟡 tags/categories | P1 |
| Lead routing rules, automation rules | PRO | ✅ | P0 |
| **Tasks (assign, due, priority, recurring, link to any record)** | EC | 🆕 | P0 |
| **Task templates / action plans (sequence of tasks)** | PRO | 🆕 | P0 |
| Lost-lead analysis, referral tracking | PRO | ✅ lost reasons, sources | P1 |
| Bulk import/export | EC | ✅ | P0 |

## 3. Properties & listings

| Req | Class | Status |
|---|---|---|
| All property types incl. commercial, industrial, agricultural, land | EC | ✅ |
| Ownership, multiple owners, history | EC | ✅/🟡 shares ⏳ |
| Media, documents, maps, brochures, QR | EC | ✅ |
| Verification, duplicate detection, expiry/renewal | PRO | ✅ |
| Public/private listings, website, sharing | PRO | ✅ |
| Matching with buyer requirements | EC | ✅ |

## 4. Brokerage

Branches ✅, teams via branches/roles ✅, targets 🟡, commission splits & agreements ✅, co-broke partners ✅,
inter-agency broker network ⏳ (FUT, validate), franchise groups ⏳ (ENT).

## 5. Builder & developer (IND)

| Req | Status | Pri |
|---|---|---|
| Projects, phases/milestones, progress | ✅ | P0 |
| Units (towers/blocks/floors/plots), price lists, holds, bookings, cancellation, transfer | ✅ | P0 |
| Payment plans, installments, receipts, overdue, late charges | ✅ | P0 |
| Booking/discount/refund **approvals** | 🆕 | P0 |
| **Construction: daily site reports (work done, labour, weather, issues, photos)** | 🆕 | P0 |
| **Contractors register** | 🆕 | P0 |
| **Change orders (cost/time impact, approval)** | 🆕 | P0 |
| Procurement, purchase orders, materials | ⏳ | P2 (validate) |
| Land acquisition & landowner register | ⏳ | P1 (validate) |
| Customer portal (bookings, schedules, receipts, progress) | ✅ | P0 |
| Defect/snag list at handover | 🟡 maintenance tickets | P1 |

## 6. Property & building management (IND)

Leases, rent schedules, deposits, escalations ✅ · maintenance, vendors, work orders ✅ · tenant portal ✅ ·
owner statements 🟡 (P1) · preventive maintenance ⏳ (P2) · utility bills ⏳ (P2).

## 7. Investment & portfolio (IND, ADD)

| Req | Status |
|---|---|
| **Holdings with acquisition cost, ownership %, valuations history** | 🆕 |
| **Income/expense per holding (own entries), NOI, cash yield, capital gain, ROI** with formulas shown | 🆕 |
| Partner/investor statements | ⏳ P1 |
| Scenario modelling | ⏳ P2 (FUT) |
| No guaranteed-return language anywhere | 🆕 (rule) |

## 8. Transactions & finance

Deals, offers, token money, agreements, checklists ✅ · commission calculation ✅ · income/expense, vouchers,
receipts, reports ✅ · finalized entries locked ✅ · **approval chains for refunds/discounts/payouts** 🆕 ·
accounting export/integration ⏳ (P1).

## 9. Marketing

Campaigns, sources, website, brochures, WhatsApp templates ✅ · email/SMS sending via configured providers 🟡.

## 10. Communication & collaboration

Notifications ✅ · comments/notes ✅ · **task assignment & @-assignments via tasks** 🆕 · internal chat ⏳ (P2,
validate — WhatsApp is the dominant channel in PK) · calendar sync ⏳.

## 11. Documents

Central documents, categories, sensitive docs, templates, PDF generation ✅ · expiry reminders 🟡 · OCR/extraction
(AI) ⏳ P1 (needs Mistral OCR key) · version history ⏳.

## 12. Workflow engine

| Req | Status |
|---|---|
| Event-based automation rules (existing) | ✅ |
| **Approval engine: requests, multi-step chains, thresholds, decision audit, callbacks to modules** | 🆕 |
| **Task templates (action plans) triggered manually, by the AI, or by automation** | 🆕 |
| Visual workflow builder | ⏳ P2 |
| SLA escalation | 🟡 overdue tasks/follow-ups notify |

## 13. Associations (ADD)

| Req | Status |
|---|---|
| **Member registry (individual/firm), categories, verification status, member number** | 🆕 |
| **Dues: invoices per period, payments, renewals, expiry** | 🆕 |
| **Events with registrations** | 🆕 |
| **Committees** | 🆕 |
| **Complaints/disputes** | 🆕 |
| Elections/voting | ⏳ P2 (validate) |
| Public member directory | 🆕 (opt-in per member) |

## 14. AI operating assistant

| Req | Status |
|---|---|
| Provider abstraction; Anthropic ✅; **Mistral** | 🆕 |
| Permission-filtered tools, tenant isolation | ✅ |
| Proposals confirmed by user (no silent writes) | ✅ |
| **New tools: tasks, overdue installments, vacant units, approvals, portfolio summary, association dues, construction status** | 🆕 |
| **AI audit log of tool executions** | 🆕 |
| Usage quotas per plan, flag per tenant | ✅ |
| RAG over documents, OCR, voice | ⏳ P1/P2 — needs provider keys and cost approval |

## 15. Non-functional

Security, backups, load testing, CI — see the architecture documents. Reporting: fixed reports ✅, custom report
builder ⏳ P2, scheduled reports ⏳ P1.
