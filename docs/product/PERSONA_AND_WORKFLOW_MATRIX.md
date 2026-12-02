# Persona and workflow matrix

Each persona maps to: a **tenant type** (which business buys Stateown), a **role template** (what the member can do),
the **modules** they need, their **dashboard**, key **workflows**, **reports**, **mobile** needs and **AI** help.
Status: ✅ available · 🟡 partial · 🆕 added in the v3.1 cycle · ⏳ roadmap. Evidence: see [INDUSTRY_RESEARCH](INDUSTRY_RESEARCH.md).

## 1. Sales and brokerage

| # | Persona | Business model / day | Main pains | Modules | Dashboard | Key workflows | AI help | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | Individual agent | Commission per deal; calls, WhatsApp, visits | Leads forgotten, no matching, scattered notes | CRM, properties, matching, follow-ups, deals, tasks | My Day | Lead → requirement → match → visit → offer → deal | Who to call today, draft WhatsApp, find matches | ✅ |
| 2 | Property dealer | Small office, owner listings + buyers | Duplicate listings, owner disputes, cash commissions | CRM, properties, owners, deals, finance | Owner dashboard | Owner listing intake, verification, token money | Listing descriptions, price estimate | ✅ |
| 3 | Broker | Co-brokes with other dealers | Commission split disputes, shared inventory trust | Deals, partners, agreements | Pipeline | Co-broke deal with split agreement | Summarise negotiation | ✅/🟡 co-broke network ⏳ |
| 4 | Brokerage firm / 5 Agency owner | Many agents & branches | Accountability, routing, commission payable | Branches, members, roles, reports, routing rules | Team + analytics | Lead routing, targets, approvals | Agent performance Q&A | ✅ routing/targets 🟡 |
| 23 | Property sales team | Project or resale sales | Who owns the lead, follow-up gaps | CRM, tasks, approvals | Team | Lead assignment, discount approval | Inactive-lead escalation | 🆕 tasks/approvals |
| 24 | Project sales manager | Developer sales | Inventory availability, discounts, targets | Projects/units, bookings, approvals | Project sales | Booking with discount approval | Availability & booking drafts | ✅ + 🆕 approvals |
| 22 | Marketing agency | Runs campaigns for agencies | Attribution | Marketing, campaigns, website | Campaign ROI | Campaign → leads → conversions | Captions, listing copy | ✅ |
| 30 | Franchise operator | Brand across offices | Consistency across franchisees | White-label, branches, plans | Network | Provision franchise tenant | — | ✅ (platform) / multi-tenant groups ⏳ |

## 2. Developers and construction

| # | Persona | Day / pains | Modules | Key workflows | Status |
|---|---|---|---|---|---|
| 6 Builder / 8 Developer / 9 Housing society / 10 Commercial / 11 Residential developer | Inventory, bookings, payment plans, recovery, transfers, possession, construction progress | Projects, units, bookings, installments, files/transfers, construction, customer portal | Booking → KYC → approval → payment plan → recovery → allotment → possession | ✅ inventory/bookings/plans/transfers; 🆕 site daily reports, contractors, change orders; ⏳ land acquisition register |
| 7 Builder associate | Sells allocated inventory of a builder | Partners portal, units | Partner lead registration, commission | ✅ |
| 25 Construction PM | Daily logs, contractors, delays, snags | Construction | Daily report → issue → change order → approval | 🆕 |
| 26 Contractor / subcontractor | Receives work, reports progress, invoices | Vendor/contractor portal | Work order → progress → invoice | 🟡 vendors in maintenance; contractor portal ⏳ |
| 27 Architect / engineer | Drawings, approvals | Documents, approvals | Upload drawing → approval | 🟡 documents; 🆕 approvals |
| 20 Landowner | JV with developer, land sale | Owners, agreements | Land agreement & share tracking | ⏳ land module (validate) |

## 3. Property management and ownership

| # | Persona | Modules | Key workflows | Status |
|---|---|---|---|---|
| 12 Building owner / 13 Landlord | Rentals, leases, rent, maintenance, owner portal | Lease → rent schedule → receipt → owner statement | ✅ leases/rent/maintenance/portal; 🟡 owner statements |
| 14 Property manager / 28 Facility manager | Work orders, vendors, inspections, preventive maintenance | Request → triage → vendor → complete → expense | ✅ maintenance/vendors; ⏳ preventive schedules |
| 19 Tenant | Tenant portal | Pay/see rent, raise request, receive notices | ✅ |
| 31 Property administrator | Records, documents | Document expiry reminders | 🟡 |

## 4. Investors, finance, legal, support

| # | Persona | Modules | Key workflows | Status |
|---|---|---|---|---|
| 15 Investor / 16 Investment firm / 35 Portfolio manager | Investment portfolio | Acquisition → income/expense → valuation → ROI/yield | 🆕 portfolio module (transparent formulas, no guaranteed returns) |
| 17 Buyer / 18 Seller | Buyer & seller portals, buyer tools | Saved search, alerts, offers; listing progress | ✅ buyer tools/portal; 🟡 seller portal |
| 33 Finance & accounts | Finance, commissions, installments, vouchers | Receipt → ledger → reports; approvals for refunds | ✅ + 🆕 approval chains |
| 32 Legal & documentation | Agreements, templates, verification | Agreement drafting, verification | ✅ |
| 34 Customer support | Portals, maintenance, announcements | Ticket handling | 🟡 |

## 5. Associations and networks

| # | Persona | Modules | Key workflows | Status |
|---|---|---|---|---|
| 29 Real estate association | Association module | Member registration → verification → dues → renewal → directory → events → complaints | 🆕 |
| Association admin / member | Role templates | Approve members, record dues, publish events | 🆕 |

## 6. Missing personas identified

| Persona | Why they matter | Handling |
|---|---|---|
| Society management office (post-handover) | Runs maintenance charges, NOCs, transfers after possession | Covered by rentals + transfers; dues module ⏳ |
| Valuer / surveyor | Valuation reports for banks and investors | Valuation history in portfolio 🆕; external valuer portal ⏳ |
| Mortgage / bank officer | Buyer financing (growing in PK) | Integration-ready; ⏳ |
| Photographer / listing content provider | Listing media | Media upload by role ✅ |
| Overseas Pakistani investor | Remote buying, trust | Buyer/investor portals ✅/🆕; video meeting links ⏳ |
| Property auditor (internal) | Audit trails | Audit logs ✅ |

## 7. Cross-persona workflows (who hands what to whom)

```mermaid
flowchart LR
  Lead[Lead / buyer] -->|requirement| Agent
  Agent -->|match, visit| Seller[Seller / owner]
  Agent -->|offer| Deal
  Deal -->|commission split| Finance
  Developer -->|inventory| Agent
  Agent -->|booking| Developer
  Developer -->|payment plan| Buyer
  Buyer -->|installments| Finance
  Developer -->|daily report, change order| Contractor
  Landlord -->|lease| Tenant
  Tenant -->|maintenance request| PM[Property manager]
  PM -->|work order| Vendor
  Investor -->|portfolio| Finance
  Association -->|membership, dues| Dealer[Dealers/agents]
  Manager -->|approval| Approvals((Approval engine))
  AI((AI assistant)) -.->|proposes, never finalises| Approvals
```
