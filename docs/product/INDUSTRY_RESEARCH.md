# Industry research — Stateown as a Real Estate Business Operating System

December 2026. Extends the earlier [REAL_ESTATE_INDUSTRY_RESEARCH.md](../REAL_ESTATE_INDUSTRY_RESEARCH.md)
(Pakistan agency focus, Nov 2026). Companion documents:
[Persona & workflow matrix](PERSONA_AND_WORKFLOW_MATRIX.md) ·
[Competitive feature analysis](COMPETITIVE_FEATURE_ANALYSIS.md) ·
[Master product requirements](MASTER_PRODUCT_REQUIREMENTS.md) · [Roadmap](PRODUCT_ROADMAP.md).

## 0. Method and evidence levels

| Level | Meaning |
| --- | --- |
| **E** — external evidence | Stated by a vendor page, review aggregator or industry body found on the web (Dec 2026). Vendor pages describe what the vendor *claims*. |
| **C** — customer brief | Stated in the owner's briefs for Stateown (Oct–Dec 2026). |
| **J** — judgement | Product/architecture judgement; must be validated with real customers before large investment. |

No customer interviews were possible in this cycle. Every requirement that depends only on **J** is marked
"validate" in the master requirements.

## 1. Market segments

| Segment | Typical buyer | Core job to be done | Existing tools (E) |
| --- | --- | --- | --- |
| Agents, dealers, small agencies | Owner-operator, 1–20 staff | Never lose a lead; match buyers to listings; follow up; get paid commission | Follow Up Boss, Lofty, kvCORE/BoldTrail (US); WhatsApp + registers + Zameen/Graana listings (PK) |
| Brokerages & franchises | Broker of record, branch managers | Lead routing, agent accountability, commission splits, multi-branch reporting | kvCORE/BoldTrail (mass onboarding, action plans), Reapit, Propertybase/Salesforce |
| Builders & developers (residential, societies, towers) | Developer, sales head, project manager | Inventory without double booking, bookings, payment plans, recovery, construction progress, transfers/possession | Zameen CRM, HysabOne, CloudREMS, Intellisoft ERP (PK); Buildertrend/Procore (construction) |
| Landlords & property managers | Building owner, PM company | Rent collection, leases, maintenance, owner statements, tenant portal | AppFolio, Buildium, Yardi, MRI |
| Investors & portfolio managers | Individual investor, fund | Returns, cash flow, valuations, partner statements | Spreadsheets, Yardi/MRI (enterprise), Stessa-like tools |
| Associations & networks | Dealer association, real estate board | Members, dues, renewals, events, directory, disputes | GrowthZone, Rapattoni, RAMCO, netFORUM (US) |
| Service providers | Contractors, vendors, architects, legal | Receive work orders, submit progress and invoices | Portals inside PM/construction tools |

## 2. Findings from external research (E)

1. **Lead routing + action plans are the core of agent CRMs.** Follow Up Boss is consistently described as the
   lead-routing/action-plan specialist (sequences that create tasks, emails, stage changes, tags); kvCORE/BoldTrail
   adds IDX websites and brokerage-wide rollout ("onboard 40 agents with consistent action plans"); Lofty bundles
   website, IDX, dialer and AI. → Stateown needs routing rules, sequences (action plans) and a website, all of which
   partly exist; sequences are the main gap.
2. **Property management buyers expect three portals**: tenant (pay, request maintenance, communicate), owner
   (statements, documents, performance) and staff. AppFolio and Buildium both now market **agentic AI** that triages
   maintenance requests and dispatches vendors. → Stateown has tenant portal + maintenance; owner statements and AI
   triage are gaps.
3. **Pakistani developer software competes on booking + installments + recovery + transfer/NOC/possession**
   (Zameen CRM, HysabOne from PKR 3,499/month, CloudREMS, Intellisoft). Unit lock to prevent double booking,
   demand letters and payment schedules are table stakes. → Stateown already has units, holds, bookings, payment
   plans, file register/transfers; recovery workflows and demand letters are partial.
4. **Construction tools centre on daily logs, change orders, schedules, budgets and client portals**
   (Buildertrend for home builders; Procore for large GC/commercial with RFIs and submittals). Buildertrend markets AI
   that turns daily logs into client progress updates. → Stateown has project milestones/progress only; daily site
   reports, contractors and change orders are gaps.
5. **Association management systems** (GrowthZone, Rapattoni, RAMCO, netFORUM) cover member records, dues with
   instalment options, renewals, events with registration/check-in, chapters, and member IDs. → New module for
   Stateown (no current coverage).
6. Most 2026 comparison content is vendor-authored; pricing varies widely (e.g. Follow Up Boss quoted at $49–69 per
   user/month by different sources). Stateown pricing must be validated locally.

## 3. Customer-brief findings (C)

* One platform for every stakeholder, sold as SaaS, white-labelled, controlled from a Super Admin panel (done in
  v3.0, see [SYSTEM_ARCHITECTURE](../architecture/SYSTEM_ARCHITECTURE.md)).
* AI assistant on **Mistral** that executes work through permission-checked tools with human approval.
* Pakistan-first (PKR, marla/kanal, files, token/bayana, transfers, possession, Urdu) but configurable per country.
* Builder/developer operations are the main differentiator.

## 4. Product judgements (J)

1. **Breadth through configuration, not menus.** Each tenant switches on the modules it uses (licence + flags +
   permissions); navigation hides the rest. A solo agent must never see construction or association screens.
2. **Shared primitives beat per-module features**: one task engine, one approval engine, one document store, one
   activity timeline, one ledger, one notification system — used by every module and by the AI.
3. **AI is a user of the same API**, never a back door: tools call services with the user's auth context; writes
   become proposals or approval requests.
4. **Pakistan specifics are data**: area units, document templates, workflow templates and terminology are
   configurable; legal/tax rules are tenant/admin settings, never hard-coded claims of compliance.
5. **Do not rebuild an accounting ERP.** Keep an auditable operational ledger with export/integration hooks.

## 5. Gaps, assumptions, dependencies

| Item | Type | Note |
| --- | --- | --- |
| No customer interviews in this cycle | Assumption | Personas in the matrix are desk research + brief; validate with 5–10 users per segment |
| Payment gateways, SMS, WhatsApp BSP, e-signature | Dependency | Need accounts/contracts the owner must open; code is integration-ready, not "active" |
| Mistral OCR/audio/embeddings | Dependency | Require a Mistral key and cost approval; architecture is provider-neutral |
| Regulatory content (FBR tax, society bylaws, registry) | Assumption | Admin-configurable templates only; no compliance claims |
| International markets | Assumption | Localization framework yes; market-specific workflows (MLS/IDX in US, RERA in UAE) are future |

## 6. Sources

* Lofty vs Follow Up Boss — https://www.luxurypresence.com/blogs/lofty-vs-follow-up-boss/
* Follow Up Boss vs Lofty 2026 — https://ustechautomations.com/resources/blog/follow-up-boss-vs-lofty-for-solo-agents-workflow-2026
* G2 BoldTrail vs Follow Up Boss — https://www.g2.com/compare/boldtrail-vs-follow-up-boss
* Lofty comparison (vendor) — https://prerelease4.lofty.com/compare
* Buildium vs AppFolio (vendor) — https://www.buildium.com/blog/buildium-vs-appfolio
* AppFolio 2026 comparison (vendor) — https://www.appfolio.com/blog/best-property-management-softwares-compared-2026
* Capterra Buildium / AppFolio — https://www.capterra.com/p/47428/Buildium-Property-Management-Software/ , https://capterra.com/p/92228/AppFolio-Property-Manager/
* Zameen CRM (marketing) — https://issuu.com/zameencrm986/docs/best_real_estate_software_in_pakistan
* CloudREMS — https://dev.to/bazil_taha_3ef27087963853/how-we-built-cloudrems-a-cloud-based-erp-for-real-estate-in-pakistan-and-the-gcc-4kem
* HysabOne real estate — https://hysabone.com/industries/real-estate/
* Intellisoft real estate ERP — https://isoftsol.pages.dev/industries/real-estate
* Developer CRM features — https://devtechnosys.com/insights/crm-for-property-developers/
* Buildertrend — https://buildertrend.com/project-management/ ; Procore vs Buildertrend — https://www.selecthub.com/construction-management-software/procore-vs-buildertrend/
* GrowthZone real estate AMS — https://growthzone.com/who-we-serve/real-estate-association-software
* Rapattoni Cloud AMS — https://www.rapattoni.com/rapattoni-magic-cloud-ams
* NAR technology for associations — https://www.nar.realtor/ae/manage-your-association/technology-for-associations
