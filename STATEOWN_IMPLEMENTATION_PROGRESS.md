# Stateown — Implementation Progress

## Phase 3 — Leads, Inventory, Negotiation, Plans, Automation ✅ (13 Nov 2026)

### Features implemented
- **Lead management:** expanded sources, campaign attribution, buying timeline, configurable lead scoring (score + per-factor explanation), HOT/WARM/COLD (automatic or manual override), first-response time, status and assignment history, lost reasons, assignment with notification, unassigned inbox, lead report (sources, conversion, aging, lost reasons), Excel import with template.
- **Property inventory:** 17 property types in 4 categories, acre unit, Pakistan attributes (phase, sector, unit/file no., possession, development, construction, furnishing, facing, corner, main road, park facing, amenities), lifecycle statuses under negotiation / on hold / expired, availability expiry, price history, duplicate-plot detection, co-owners and listing agents (API), floor price hidden without permission (API and offline sync), inventory aging report.
- **Deal negotiation:** 11-stage pipeline, offers and counter-offers (accept → agreed price and stage), initial asking price snapshot, token amount, closing checklist with custom items. Works offline on Android.
- **Subscriptions:** Starter / Professional / Business / Enterprise plans with module entitlements and user/branch/storage limits, 14-day full trial for new businesses, past-due grace period, read-only when expired, upgrade requests, billing history, platform-admin console (PLATFORM_ADMIN_EMAILS).
- **Automation:** hot lead not contacted, lead going cold, listing re-verification, listing expiry (auto-expire + warning), deal stuck in negotiation, agreement expiring; per-business on/off and thresholds; alerts de-duplicated; periodic lead rescoring.

### Database changes (MongoDB, migration `004-phase3`)
- `clients`: campaign, buyingTimeline, temperature, temperatureOverride, leadScore, leadScoreReasons, leadScoredAt, firstContactedAt, responseMinutes, lostReason, lostNote, convertedAt, statusHistory, assignmentHistory (+2 indexes).
- `properties`: phase, sector, unitNumber, possessionStatus, developmentStatus, constructionStatus, furnishing, facing, corner, mainRoad, parkFacing, amenities, availabilityExpiresAt, coOwnerIds, agentIds, priceHistory (+2 indexes).
- `deals`: initialAskingPrice, offers, tokenAmount, checklist.
- `businesses`: subscription {plan, status, cycle, trialEndsAt, currentPeriodEnd, history}.
- `settings`: leadScoring, automation, sqftPerUnit.ACRE.
- `notifications`: dedupeKey (unique per user when set).
- Migration: existing businesses → ENTERPRISE/ACTIVE (no behaviour change); members with properties:update get properties:view_floor_price; open deals get the default checklist.

### APIs created / modified
New: `POST /clients/:id/assign`, `POST /clients/import`, `GET /clients/import/template`, `GET /reports/leads`, `GET /reports/inventory`, `GET /properties/duplicates`, `POST /deals/:id/offers`, `POST /deals/:id/offers/:offerId/respond`, `POST /deals/:id/checklist`, `GET /subscription`, `POST /subscription/request`, `GET /platform/businesses`, `PATCH /platform/businesses/:id/subscription`.
Modified: client/property/deal create/update and list filters, `PATCH /settings` (leadScoring, automation, ACRE), `GET /auth/me` (+entitlements, platformAdmin), `GET /sync/pull` (floor price redaction), every CRM route (entitlement guard).

### Web changes
Lead score column, temperature filter, source/unassigned filters, Import dialog; lead panel on client detail (score gauge, reasons, temperature override, assignment, history); new client fields; Pakistan details section in property form and detail with price history; duplicate-plot confirmation; Negotiation and Checklist tabs on deals; Leads and Inventory reports; Settings → Automation & scoring and Subscription; Platform admin page; navigation hides modules outside the plan; English + Urdu strings.

### Android changes
New enums (types, units, statuses, stages, sources), buying timeline in client form, lead score card on client detail, offers/counter-offers and closing checklist on deal detail (offline via outbox), Urdu/English strings.

### Tests
Server 227 passed (20 new Phase 3 tests) · Web 38 passed · Flutter 79 passed (1 new) · typecheck/analyze clean. Details in `STATEOWN_TEST_REPORT.md`.

### Outstanding dependencies
Payment gateway, WhatsApp Business API, AI provider key, Google Maps key (optional). See gap analysis.

## Phase 4 — Verification, sensitive data, inventory tools, approvals ✅ (14 Nov 2026)

### Features implemented
- **Property verification workflow:** submit (with note) → assign to a verification officer → 8-item checklist (identity, ownership proof, NOC, tax, dues, possession, site inspection, price) → approve / reject / send back with remarks; four-eyes rule (the submitter cannot approve their own submission, owners/admins excepted); verified by/at, next verification date (default 6 months), full history, missing-document detection by category, documents expiring within 30 days; verification queue page; notifications to officers/submitters; disclaimer on every screen that this is an internal check, not a government confirmation of ownership.
- **Sensitive data protection:** new document categories (CNIC, registry, allotment letter, transfer letter, society NOC, property tax, dues record, possession); identity/title documents and owners' CNIC numbers visible only with `documents:read_sensitive` (API, sync and download); CNIC masked (12345-*******-1) otherwise and never written to the audit log in clear text; every download of a sensitive document is audited; document expiry dates with reminders.
- **Inventory tools:** property Excel import (template, owner matched by mobile or created, duplicate plots and invalid rows reported), property QR code (PNG), map view of listings (OpenStreetMap, configurable tiles), saved list views (private or shared with the team) for clients and properties, Android property form with Pakistan attributes.
- **Roles:** six new permission templates — Branch manager, Sales manager, Property manager, Verification officer, Finance manager, Marketing manager; new permissions `verification:submit`, `verification:decide`, `documents:read_sensitive`, `deals:approve`.
- **Deal approval workflow:** optional setting — closing a deal as won by an agent becomes a request that members with `deals:approve` approve or reject (also when the agent closes it offline on Android).
- **Automation:** new rule "Re-verification & document expiry".

### Database changes (migration `005-phase4`)
- `properties.verification` {status, assignedTo, submittedBy/At, checklist[], decision, remarks, verifiedBy/At, nextVerificationAt, history[]} + 2 indexes.
- `propertyOwners.cnic`; `propertyDocuments.expiresAt`; `deals.approval`; `settings.commission.closeApprovalRequired`; new collection `savedViews`.
- Migration keeps behaviour for existing members: property editors get `verification:submit`, document uploaders keep `documents:read_sensitive`, commission managers get `deals:approve`.

### APIs
New: `GET /properties/:id/verification`, `POST /properties/:id/verification/{submit,assign,checklist,decide}`, `GET /verifications`, `GET /properties/import/template`, `POST /properties/import`, `GET /properties/:id/qr`, `GET|POST /saved-views`, `DELETE /saved-views/:id`, `POST /deals/:id/approval`. Modified: owners (cnic, masking), documents (categories, expiry, sensitive filtering), sync pull (owner CNIC), deal stage change (approval), settings (closeApprovalRequired).

### Tests
Server 236 passed (9 new) · Web 38 passed · Flutter 79 passed · typecheck/analyze clean.

## Phase 5A — Rental management ✅ (14 Nov 2026)

### Features implemented
- Leases linking property, landlord (owner), tenant (client) and optionally the signed rent agreement; lease numbers `LS-000001`.
- Monthly rent schedule generated from the term with due day, yearly escalation, grace days and late fees (fixed or % of rent); the first month is never due before the lease starts; back-dated months never get a late fee.
- Rent payments allocated to the oldest unpaid months, partial payments, advances kept as credit, idempotent payment ids (safe retries from the phone), optional agency fee (% of rent) recorded automatically as income in "Rent collection fee".
- Waive a month (with reason, audited), move-in / routine / move-out inspections, renewal (extends the schedule, optional new rent), end or terminate (future months removed, deposit refund tracked, property back on the market), property marked RENTED on activation.
- Rent roll: active leases, monthly rent roll, due and collected this month, overdue, deposits held, leases ending in 60 days.
- Automation: "Rent due reminder" and "Rent overdue" rules; hourly job marks overdue months and charges late fees.
- Web: Rentals list with rent-roll tiles and filters, lease detail (schedule, payments, inspections, record rent, renew, end, waive). Android: Rentals list and lease detail with rent recording (online).
- Plans: `rentals` module (Business and Enterprise); permissions `rentals:read`, `rentals:manage`; demo data includes two leases.

### Database / APIs
- New collection `leases` (schedule, payments, inspections embedded; 7 indexes); migration `006-rentals` (permissions); transaction source `RENTAL`.
- `GET /leases`, `GET /leases/rent-roll`, `POST /leases`, `GET /leases/:id`, `POST /leases/:id/{payments,waive,inspections,renew,end}`.

### Tests
Server 242 passed (6 new rental tests: schedule maths, allocation, summary, full lease lifecycle, scheduled overdue refresh, permissions) · Web 38 · Flutter 79.

## Phase 5B — Installments, commission lifecycle, finance reports ✅ (14 Nov 2026)

### Features implemented
- **Installment plans** for buyers: booking, down payment, monthly / quarterly / half-yearly / yearly installments (remainder on the last one) and an on-possession payment; or a custom list of items. The items must add up to the total. Plan numbers `IP-000001`.
- Payments go to the oldest unpaid installment first, with partial payments, advances kept as credit and safe retries. A plan is marked COMPLETED when nothing is left. Plans can be cancelled with a reason. An hourly job marks late installments, and the "Installment overdue" automation rule alerts the creator and managers.
- **Commission lifecycle:** Expected → Approved → Partly received → Received → Distributed → Fully paid.
  - Approval is an explicit, audited action.
  - Outside dealer, referral and other-branch shares (percent of the total commission, or a fixed amount) come off the top. Agents split what the agency keeps. Outside shares are earned in proportion to what has been received and can be paid and tracked.
- **Finance reports:**
  - 12-month cash flow (income, expense, net, cumulative) from the ledger.
  - Receivables and payables aging in five buckets (not yet due, 1–30, 31–60, 61–90, 90+ days). Receivables cover commission still due, late installments and late rent; payables cover agent shares and outside parties owed.
  - Agent commission statement, as JSON or PDF. Agents see only their own; managers with `deals:read_all` see anyone's.
- **Receipts:** a PDF receipt for any recorded payment (rent, installment or deal commission), with the amount in words in lakh/crore. Every receipt generated is audited.
- **Web:**
  - New Installments section: a list, a create drawer with a live schedule preview, and a detail page with the schedule, payments, receipts, record payment and cancel.
  - The Reports page gains Cash flow, Aging and Agent statement cards.
  - Deal detail gains the lifecycle badge, an Approve button, and an outside-shares card with an editor and a "pay owed" action.
  - Receipt buttons on lease, installment and deal payments.
- **Android:** commission maths mirror updated (outside shares and lifecycle); the deal screen shows the lifecycle and outside shares.

### Database / APIs
- New collection `installmentPlans` (items and payments embedded; 6 indexes). Deals gain `externalShares[]`, `commissionApprovedAt` and `commissionApprovedBy`. These are additive, so no migration is needed.
- `GET|POST /installments`, `GET /installments/:id`, `POST /installments/:id/payments`, `POST /installments/:id/cancel`
- `POST /deals/:id/commission/approve`, `POST /deals/:id/external/:shareId/pay`
- `GET /reports/cash-flow`, `GET /reports/aging`, `GET /reports/agent-statement?userId=&format=json|pdf`
- `GET /receipts/:kind(lease|installment|deal)/:id/:paymentId` (PDF)
- Plan gating: installments, cash flow and aging belong to the `finance` module; the agent statement belongs to `deals`.

### Tests
- Server: 248 passed, 6 of them new (schedule maths, commission split and lifecycle, amounts in words and aging buckets, full installment flow with receipt PDF, approval with outside-dealer payment and statement permissions, cash flow).
- Web: 38. Flutter: 81 (2 new commission parity tests).

## Phase 6 — Website, inquiries, campaigns, portals, email, WhatsApp ✅ (14 Nov 2026)

### Features implemented
- **Agency website** at `/w/<address>`: listings page with search, filters, sorting and pages; a page per listing with photos, details, call and WhatsApp buttons and an inquiry form; about and contact sections. English/Urdu; works on phones.
  - Only published listings that are available, reserved or under negotiation appear.
  - Owner, plot / street / unit number, minimum price and the exact location are never sent. The map link is rounded to about 200 m.
  - Each listing counts its views and inquiries.
- **Inquiry → lead:** a website inquiry (or a WhatsApp message) matches an existing client by phone or creates a lead (source WEBSITE / WHATSAPP).
  - The lead is assigned to the listing's agent and gets a follow-up within the hour (one at a time; repeats don't pile up).
  - The assignee, or the owner and managers if nobody is assigned, is notified.
  - The raw inquiry is kept; an email acknowledgement goes out when an email was given.
  - Abuse protection: honeypot field and 10 submissions per 15 minutes per IP. IPs are stored only as salted hashes.
- **Campaigns and ROI:** channel, status, budget, spend and a link code (`?c=code`, carried from the site to the inquiry). Per campaign: leads, inquiries, wins, commission actually received, cost per lead, conversion, cost per win and ROI. The Reports page adds campaign and lead-source cards.
- **Client and owner portals:** private links with no account needed; only a hash of the token is stored. Links are valid for 7–365 days, can be revoked and count how often they were opened.
  - Clients see their deals, installment plans (schedule, payments) and leases (schedule, overdue), and can download their own receipts as PDFs.
  - Owners see their listings (status, verification, on the website, views and inquiries), leases (collected, overdue) and deal progress.
  - Both can message their agent: this records activity and notifies the agent. Expired or revoked links return 410.
- **Email notifications:** a per-user switch (Settings → Profile) emails a copy of every in-app notification, with a link back to the record. SMTP is required in production; in development mail goes to the dev outbox.
- **WhatsApp Business (Cloud API):**
  - Each business enters its phone number id; the deployment holds the Meta access token, app secret and verify token.
  - "Send WhatsApp" sends from the business number when connected, otherwise it opens wa.me with the text ready. Either way it is recorded as activity.
  - The webhook (verification handshake plus HMAC-SHA256 signature check) turns inbound messages into leads and inquiries. Meta's retries are de-duplicated by message id.
- **Web:** a new Marketing section (Inquiries, Campaigns, Website, WhatsApp); "Publish" on property detail; "Portal link" on client and owner detail (copy or send on WhatsApp); "Send WhatsApp" on client detail; the email switch in Profile; public pages for the site, listings and portal.
- **Android:** publish / unpublish from property detail; create and share portal links from client and owner detail (opens WhatsApp with the message, or the share sheet).
- **Permissions and plans:**
  - New `marketing:manage` (website, campaigns, WhatsApp settings). Migration `007-marketing` grants it to members who could manage settings and to managers / marketing managers.
  - Campaigns are in the `marketing` module (Business and Enterprise plans). The website, inquiries and portals work on every plan.
- **Demo data:** website `/w/yousuf-estate-demo` with 10 published listings, two campaigns (one with attributed leads and a won deal) and a website inquiry.

### Database / APIs
- **New collections:** `campaigns`, `inquiries` (unique per-business `externalId` for WhatsApp) and `portalLinks` (unique token hash).
- **New fields:**
  - Business: `website{enabled,slug(unique),tagline,about,phone,whatsapp,email,showAgents}` and `whatsapp{phoneNumberId,displayNumber}`.
  - Property: `publicListing{published,publishedAt,headline,views,inquiries}`.
  - Client: `campaignId`.
  - User: `preferences.emailNotifications`.
- **Signed in:**
  - `GET|PUT /website`, `POST /properties/:id/publish`
  - `GET /inquiries`, `PATCH /inquiries/:id`
  - `/campaigns` CRUD, `GET /reports/campaigns`
  - `POST|GET /portal-links`, `DELETE /portal-links/:id`
  - `GET|PUT /whatsapp`, `POST /whatsapp/send`
  - `PATCH /auth/me` accepts `preferences.emailNotifications`
- **Public, no sign-in:**
  - `GET /public/sites/:slug`, `GET /public/sites/:slug/listings`, `GET /public/sites/:slug/listings/:id`, `POST /public/sites/:slug/inquiries`
  - `GET /public/portal/:token`, `GET /public/portal/:token/receipts/:kind/:id/:paymentId`, `POST /public/portal/:token/requests`
  - `GET|POST /public/whatsapp/webhook`

### Credentials needed for WhatsApp Business
`WHATSAPP_ACCESS_TOKEN` (permanent system-user token), `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN`, set on the API service. Then register the webhook `https://<api>/api/public/whatsapp/webhook` in the Meta app, and each business enters its phone number id under Marketing → WhatsApp. Without these, everything works with wa.me links.

### Tests
- Server: 10 new marketing tests; 258 passed + 1 skipped in total.
- Web: 38. Flutter: 81. `flutter analyze` clean; web build OK.

## Phase 7 — AI layer ✅ (15 Nov 2026)

### Features implemented
- **Assistant** (web → Assistant): ask in English, Urdu or Roman Urdu about clients, listings, deals, follow-ups and money.
  - It runs on Claude through the official Anthropic SDK, using model `claude-opus-5-5` (configurable).
  - It can only read, through 8 tools: search clients, client record, search listings, price estimate, my day, deal pipeline, collections, forecast.
  - **Permission-aware:** each tool runs as the signed-in user, so the same permissions, branch scope and own-deals-only rules apply. Tools the user isn't allowed are never offered, and a request for one is refused.
  - At most 6 lookups per question.
- **Listing descriptions:** "Write description" on a property drafts a headline and description in English or Urdu, which the user edits and then saves.
  - The AI only sees allow-listed listing facts: no owner, plot / unit number or minimum price.
  - Without a key, a built-in template writes it instead (readable units, no repeated place names, Urdu property types).
- **Lead brief:** a card on the client overview gives a summary, the next step, risks and a WhatsApp message ready to send (copy, or open in WhatsApp). Without a key, a rule-based brief is shown.
- **Forecast, no AI needed:** the next 6 months of commission from open deals, weighted by how likely each stage is to close (best case shown too), plus scheduled installments and rent still unpaid and the lead trend. It is a card on the Reports page and is also available to the assistant.
- **Price estimate, no AI needed:** an indicative range from comparable listings and recorded sales (price per sq ft; sold prices count double; outliers removed). It widens the area searched (block → society → area → city) until there are at least 3 comparables, and reports confidence, the basis used and where the asking price sits in the range. It is always labelled as an estimate, not a valuation.
- **Cost and safety:**
  - Server-side refusal fallbacks are on: if Claude declines, the API retries on a fallback model in the same call.
  - Refusals return a clear 422 AI_DECLINED.
  - Each business has a monthly allowance (`AI_MONTHLY_LIMIT`, default 3000 calls; 429 AI_LIMIT_REACHED when used up), plus 20 AI calls per minute per user.
  - Every call is metered in `aiUsage` (feature, model, tokens, outcome), kept for one year.
  - The fixed system prompt is cached.
  - Provider errors are mapped to clear messages (busy, credentials, unavailable).
- **Android:** a lead brief sheet on client detail (WhatsApp button) and a price-estimate dialog on property detail.
- **Plan:** `/ai` belongs to the `ai` module (Enterprise, which is also the trial plan).

### Database / APIs
- New collection `aiUsage`. No migration needed; uses existing permissions.
- `GET /ai/status`, `POST /ai/assistant`, `POST /ai/properties/:id/description`, `GET /ai/properties/:id/price-estimate`, `POST /ai/clients/:id/brief`, `GET /ai/forecast`.
- New dependency: `@anthropic-ai/sdk` 1.8.0 (server). The lockfile's Linux build entries were checked and are intact.

### Credentials needed
`ANTHROPIC_API_KEY` on the API service turns on the assistant and AI-written text. Optional: `AI_MODEL` and `AI_MONTHLY_LIMIT`. Without a key, every screen still works: descriptions use templates, briefs use rules, and forecast and price estimates don't need a key.

### Tests
- Server: 7 new AI tests using a fake Anthropic client (no paid calls); 265 passed + 1 skipped in total.
- Web: 38. Flutter: 81. `flutter analyze` clean; web build OK.

## Follow-ups batch ✅ (15 Nov 2026)

### Features implemented
- **Co-owners and listing agents** can be picked in the property form (web). Pickers show the chosen people as removable chips.
- **Campaign spend from the books:** an expense can be booked against a campaign (Income & expense form). A campaign's spend is now the amount typed on it plus the expenses booked against it, and ROI and cost per lead use that total. Only expenses can be linked; an income entry is refused.
- **Agent landing pages** at `/w/<site>/a/<agent>`:
  - A page shows the agent's name, call and WhatsApp buttons, their live listings and an inquiry form.
  - It exists only for active members who have a live listing, and only while the website shows agents.
  - The site home lists "Our agents", and listing pages link to the agent's page.
- **Role dashboards** (top of the dashboard):
  - Agents see their own commission (open deals, expected, earned, owed).
  - Managers see a team table for this month: leads, hot leads, overdue follow-ups, follow-ups done in 7 days, open deals, deals won, and each member's share of commission received. It respects branch scope.
  - Finance roles see collections: receivables, late installments, late rent, payables, and rent collected against rent due this month.
- **The assistant can suggest actions:** new `propose_follow_up` and `propose_note` tools return suggestions that appear as cards with a "Confirm & save" button. Nothing is written until the user confirms, and the confirmed save goes through the normal follow-up / note API under the user's own permissions.
- **WhatsApp templates:**
  - Each business enters its WhatsApp Business Account id, then "Sync from Meta" stores its approved templates (name, language, category, body, number of parameters).
  - The Send WhatsApp composer lets you pick a template, fill in its parameters with a live preview, and send it through the Cloud API. Templates work outside the 24-hour window.
- **Android:**
  - An Installments screen (list with an overdue filter, plan detail with the schedule, record payment with a retry-safe payment id).
  - An Assistant chat with suggested follow-ups and notes that you confirm.
  - Both are new tiles on the More screen.
- **Demo data:** the demo agent now handles half of the published listings, so the agent page and team table have data.

### Database / APIs
- **New fields (all additive):** Transaction `campaignId`; Business `whatsapp.businessAccountId`, `whatsapp.templates[]` and `whatsapp.templatesSyncedAt`.
- `GET /dashboard/team`
- `GET /public/sites/:slug/agents/:id`
- `POST /whatsapp/templates/sync`
- `POST /whatsapp/send` accepts `template {name, language, params[]}`
- The assistant response now includes `proposals[]`.

### Tests
- Server: 6 new tests (`server/tests/followups8.test.ts`); 271 passed + 1 skipped in total.
- Web: 38. Flutter: 81. `flutter analyze` clean; web build OK.

## Gap-closing batch ✅ (15 Nov 2026)

### Features implemented
- **Matching:** client requirements now take minimum bedrooms and bathrooms, possession and construction status, and must-have amenities. These score as a "features" factor (weight 15, configurable) that only counts when the client stated such preferences; scores are rescaled to 100, so existing clients score exactly as before. New reasons: "Has the features asked for", "Meets 2 of 3 preferences", "Has 2 bedrooms (wanted 4)".
- **Commission:**
  - Optional payout approval (Settings): a payout goes PENDING → APPROVED (`deals:approve`) → PAID, with history and approver recorded.
  - Commission adjustments (+ / −, with a reason) change the expected commission and are audited with old and new values.
  - Commission disputes can be opened and resolved, with a banner on the deal while one is open.
  - The Android commission maths includes adjustments.
- **Finance:**
  - Refunds on income entries: a separate REFUNDS expense linked to the income. The original entry is never edited; its refunded total is tracked and capped at the income amount.
  - Payment vouchers (PDF) for expenses and agent payouts.
  - Income statement by category and by branch with margin, printable.
  - Maintenance and other costs can be booked against a lease.
- **Rentals:** tenant notices (rent reminder, rent increase, renewal, vacate, maintenance, general), recorded with how they were delivered, printable on the letterhead, and sent through WhatsApp when chosen. The lease page gets a "Maintenance & costs" tab.
- **Lead assignment rules:** website and WhatsApp leads go to the listing's agent first (optional), otherwise round-robin between chosen agents or by source. The round-robin cursor is atomic and inactive members are skipped.
- **Portals** (controlled by seven agency switches):
  - Clients see their requirement and can change budget, areas and bedrooms. They see matched properties (public fields only) and can save favourites, mark "not interested" and request a site visit; a visit request becomes a PROPERTY_VISIT follow-up for their agent, and only properties they were matched with can be requested.
  - Owners confirm availability, which refreshes the listing's "availability confirmed" date. They can ask for a price change; this is never applied automatically — the agent is notified. They also see inquiries on their properties (first name only), offers on their deals, signed / sent agreements and maintenance costs.
  - Documents shared from the CRM appear in the portal; CNIC and title documents can never be shared. Downloads use signed links and are audited.
- **Reports:**
  - Business overview for a period with branch and property-type filters: listings, verified, unsold 90+ days, new leads, conversion, active and closed deals, value of deals closed, average days to close, commission received and outstanding, net profit.
  - Agent performance: leads, contacted, follow-ups done, site visits, negotiations, deals closed, commission share, conversion and average response time. It has date, branch and agent filters and Excel / PDF export; agents see only their own row.
  - Branch targets (monthly leads, deals won, commission) with progress bars.
- **Listing quality:** a 0–100 score with 10 checks and a fix list, shown under the price estimate.
- **Property page:** an "Inquiries & viewings" tab (website / WhatsApp inquiries and site-visit follow-ups).
- **Public listing:** Facebook, X, LinkedIn, WhatsApp and copy-link sharing.
- **Bug fixes found during the audit:**
  - The settings schema silently dropped the new matching weight and payout-approval flag; both are now stored.
  - Report ranges ending "today" excluded today's records; a date-only end date now means the end of that day.

### Database / APIs
- **New fields (additive):**
  - Client requirement: `bathroomsMin`, `constructionStatuses`, `possessionStatuses`, `amenities`.
  - Match `breakdown.features`.
  - Deal: `adjustments[]`, `dispute`; payouts gain `approvedBy`, `approvedAt` and `history`.
  - Transaction: `leaseId`, `refundOf`, `refundedAmount`.
  - Lease `notices[]`.
  - Branch `targets`.
  - Settings: `leadAssignment` (with an atomic cursor), `matching.weights.features`, `commission.payoutApprovalRequired`.
  - Business `portal` switches.
  - Document `sharedWithPortal`.
- **New categories:** REFUNDS and MAINTENANCE, seeded idempotently on start.
- **New endpoints:**
  - `POST /deals/:id/payouts/:payoutId/approve`, `POST /deals/:id/adjustments`, `POST /deals/:id/dispute`
  - `POST /transactions/:id/refund`, `GET /vouchers/:kind/:id[/:subId]`
  - `GET /reports/income-statement`, `/reports/agent-performance` (json | xlsx | pdf), `/reports/business-summary`, `/reports/branches`
  - `POST /leases/:id/notices`, `GET /leases/:id/notices/:noticeId/pdf`, `GET /leases/:id/expenses`
  - `GET /ai/properties/:id/quality`
  - `GET|PUT /portal-settings`
  - Public portal: `PATCH /public/portal/:token/preferences`, `POST …/matches/:matchId`, `POST …/visits`, `POST …/properties/:id/availability`, `GET …/documents/:docId`
- **Modified:** `PATCH /settings` accepts `leadAssignment` and `commission.payoutApprovalRequired`; `PATCH /documents/:id` accepts `sharedWithPortal`; `PATCH /branches/:id` accepts `targets`.

### Tests
- Server: 7 new tests in `server/tests/phase9.test.ts`, plus 2 new feature-matching tests; 280 passed + 1 skipped in total.
- Web: 38. Flutter: 81. `flutter analyze` clean; web build OK.

## Final batch ✅ (15 Nov 2026) — configurable pipeline, pluggable AI provider

### Features implemented
- **Configurable deal pipeline.** Managers choose which middle stages the business uses, rename any stage in English and Urdu, and set each stage's chance to close (Settings → Matching & deals → Deal pipeline). The stage keys stay fixed, so reports, sync and commission are unaffected.
  - Inquiry, Won and Lost are always on.
  - Creating or moving a deal into a switched-off stage is refused (400).
  - Automatic moves from offers (to Negotiation / Offer) skip switched-off stages instead of failing.
  - Deals already sitting in a stage that is switched off keep it and still show it.
  - The commission forecast uses the business's own probabilities.
  - Web: the deals board, list filter, stage badges and the detail stepper follow the pipeline. Android: the stage chips and labels follow it (all stages when offline).
- **Pluggable AI provider.** Features no longer call the Anthropic SDK directly. They use a provider-neutral interface (`generateJson` for structured answers, `runTools` for the assistant's tool loop), chosen with `AI_PROVIDER`.
  - The Anthropic adapter keeps everything it did before: server-side refusal fallbacks, structured output, the cached system prompt, error mapping.
  - Allowance and usage metering stay central, whichever provider is used.
  - Adding a provider means implementing two methods and registering it.

### Database / APIs
- `settings.dealPipeline.stages[] {stage, enabled, label, labelUr, probability}` (optional; missing stages use the defaults, so no migration is needed).
- **New:** `GET /deals/pipeline` (needs `deals:read`). **Modified:** `PATCH /settings` accepts `dealPipeline.stages` (only the changed stages; the rest are kept). `GET /ai/status` also returns `provider`.
- **Env:** `AI_PROVIDER` (default `anthropic`).

### Tests
- `server/tests/pipeline.test.ts` (2 tests), plus a provider-selection test in `server/tests/ai.test.ts` and a pipeline test in `mobile/test/deals_test.dart`.
- Server 283 passed + 1 skipped; web 38; Flutter 82; `flutter analyze` clean; web build OK.

## Second re-audit batch ✅ (15 Nov 2026) — API access, bulk actions, commission rules, retention

A second line-by-line pass over the brief found four items that were named in it but not built. All four are now implemented.

### Features implemented
- **API access keys (Enterprise "API access").** Settings → Security → API access. A manager creates a named key with chosen permissions and an optional expiry. The full key is shown once; only its hash is stored.
  - A key acts for the member who created it, with that member's branch scope, and never more than that member's own permissions.
  - Keys can only call record endpoints (clients, properties, owners, deals, follow-ups, reports and similar). Members, settings, billing, sign-in and key management are closed to keys.
  - Keys stop working when revoked, expired, when the member leaves, or when the plan no longer includes API access. Creation and revocation are in the audit log.
- **Bulk actions on lists.** The client and property tables have a tick-box column. With rows selected, a bar offers assign, change status and delete for all of them.
  - Each record goes through the normal single-record logic, so permissions, branch scope, audit entries and re-matching behave as usual.
  - Records that cannot be changed are reported; the rest still go through.
- **Custom commission rules.** Settings → Matching → Commission rules. Different default buyer / seller rates by listing purpose (sale / rent) and property type. The first fitting rule sets the defaults on a new deal; a commission entered on the deal still wins.
- **Data retention.** Settings → Security → Data retention. Each business chooses how long its audit log (minimum 12 months) and activity feed (minimum 6 months) are kept, or forever (the default). A daily job removes older entries. Business records are never removed by retention.

### Database / APIs
- **New collection:** `apiKeys` (unique index on `hash`; index on `businessId, createdAt`).
- **New settings fields:** `commission.rules[]`, `retention {auditLogMonths, activityMonths}` (optional, defaults applied — no migration needed).
- **New endpoints:** `GET/POST /api-keys`, `DELETE /api-keys/:id` (plan module `api` + `settings:manage`); `POST /clients/bulk`, `POST /properties/bulk` (up to 200 ids).
- **Modified:** `PATCH /settings` accepts `commission.rules` and `retention`. Bearer tokens starting with `so_live_` are treated as API keys.
- **New job:** `data-retention` (daily).

### Web / Android
- Web: `web/src/pages/AdminExtras.tsx` (selection + bulk bar, commission rules, retention, API keys), wired into Settings and the client / property lists.
- Android: no screen changes; these are administration features on the web. New deals created on Android get the rule-based default rates from the server.

### Tests
- `server/tests/final.test.ts` (5 tests). Server 288 passed + 1 skipped; web 38; Flutter 82; `flutter analyze` clean; web build OK.

## Rebrand, mobile parity and manuals ✅ (15 Nov 2026)

### Rebrand: Dalliqo → Stateown
- The product name is now **Stateown** everywhere: web, Android / iOS app name, e-mails, PDFs (reports, brochures, agreements, vouchers), notifications, the assistant's instructions, documents and manuals.
- New logo mark (a house with the lead dot) and "stateown" wordmark, generated from `shared/brand/stateown.tokens.json` by `tools/brand`: favicons, launcher icons, splash, web logos, PDF logo. Colours, typeface and tagline are unchanged.
- The four progress documents are renamed `STATEOWN_*.md`. API keys now start with `so_live_`.
- **Hosted address:** the app now runs at `https://stateown.onrender.com` (a new Render service `stateown`; the old service is still running at its old address until it is deleted in the Render dashboard). The APK build uses the new address by default.
- **Not changed on purpose:** the GitHub repository name and the Android application id (`com.recrm.real_estate_crm`), so existing installs keep updating.

### Mobile parity (Android)
Every web feature that the app did not have is now in the app, as screens that work with live data:
- **Reports** (More → Reports): business overview, leads, inventory, agent performance (Excel / PDF share), branches with targets, team, forecast, campaign results, income statement, cash flow, receivables and payables, agent commission statement (PDF), rent roll.
- **Marketing** (More → Marketing): inquiries (call, mark contacted / spam), campaigns (add, edit, delete, results), agency website settings, portal switches, WhatsApp Business settings and templates, who gets new leads.
- **Verification queue** and, on a property's ⋯ button, the verification workflow (checklist, submit, assign, decide, history), listing quality, AI description, QR code.
- **Deal tools** (⋯ on a deal): closing approval, checklist, payout approval and vouchers, receipts, other dealers' shares, adjustments, disputes, commission approval.
- **Entry tools** (⋯ on an income / expense entry): refund, payment voucher.
- **Lease tools** (⋯ on a lease): renew, end, inspection, tenant notice (PDF), waive rent, receipts, expenses. **New lease** from the list.
- **Installment tools**: receipts, cancel plan. **New installment plan** from the list.
- **Bulk actions** (More → Bulk actions): assign, change status or delete many clients or properties.
- **Administration** (More → Administration): business profile, subscription and plan requests, automation rules, lead scoring, deal pipeline, commission rules and approvals, data retention, API keys, Excel import (leads and properties), member password reset, sign out of all devices, platform administration.
- The app's text dictionary now includes every key the web has (391 were missing), in English and Urdu.

### User manuals
- All six role manuals rebuilt as **version 2.0, Rev. D** with the Stateown branding and every screenshot retaken.
- New chapters (shown only to roles that have the access): lead management, verification and listing tools, deals pipeline / negotiation / approvals, rental management, installments and finance reports, marketing, the assistant, management reports, and the newer business settings. The mobile chapter describes the new More menu.

### Database / APIs
- No schema changes. `GET /website` now also returns the public `url` of the agency site (used by the app).

### Tests
- New `mobile/test/more_test.dart` (4 tests): form sheet values and validation, report cards and bars, JSON helpers, and a check that every text key of the new screens exists in English and Urdu.
- Server 288 passed + 1 skipped; web 38; Flutter 86; `flutter analyze` clean.

## Parity and roles pass ✅ (16 Nov 2026)

### What was checked and fixed
- **Every role, on the phone.** A new test signs in as each of the 13 role templates and calls what the phone's menus would call for that role. It found the Team report offered to two roles that may not open it; the menus now follow the API's rule. Leads and Inventory reports, the agent statement and bulk "assign" also follow the exact permissions.
- **Every role, on the web.** A new script (`tools/manuals/roles-smoke.mjs`) signs in as each demo role, opens every page in the menu, the first record of each list with all its tabs, and every Settings tab. It found three real problems, now fixed:
  - the **Notes tab on deals and agreements was forbidden for everyone**, the owner included (the permission map only knew clients, properties, owners and follow-ups);
  - the accountant's Reports page asked for the member list without the right to;
  - the read-only user's dashboard asked for the receivables report without the right to.
- **Last web-only features, now on the phone:** saved views (shared with the web), lead filters (source, temperature, unassigned), portal link list / revoke, sending through WhatsApp Business, AI status and usage.
- **Prototype:** 18 more screens (78 in total): lead score, filters and saved views, verification queue, portal, automation, pipeline, commission rules, API keys and retention, subscription, import, WhatsApp Business, team, and a row showing what the owner, manager, agent, accountant, read-only user and portal visitor each see.

### Tests
- `server/tests/roles.mobile.test.ts` (15 tests), `mobile/test/extras_test.dart` (5 tests). Server 303 passed + 1 skipped; web 38; Flutter 91.

## Cross-check pass ✅ (18 Nov 2026)

### What was checked
- All 232 API routes against the web and Android code, then every feature of the brief against both apps and both prototypes (details in `STATEOWN_GAP_ANALYSIS.md`, "Cross-check").

### Fixed
- **Android:** duplicate-plot warning before saving a property (offline too); "Recalculate all" on Matches; price history and listing expiry on the property page and form; matching weights and square feet per marla in Business settings; local size filters follow the business's marla size.
- **Currency:** a business priced in another currency now sees it on the web, the phone, the public site and portals, and in PDFs, exports, brochures and activity messages. Web dates follow the business timezone.
- **Prototypes:** web — lead aging and lost reasons on Reports, favourites in the client portal, bulk bar labelled; mobile — units (marla, kanal …), minimum price, expiry and price history on the property screens, matching weights and marla size, theme, lead aging. `tools/manuals/proto-fit.mjs` checks that each phone screen fits its frame.

### Database / APIs
- No schema changes. The public site and portal responses now include the business `currency`.

### Tests
- Currency formatting inside and outside a request (server `unit.test.ts`), on the web (`format.test.ts`) and in Flutter (`format_test.dart`).
- Server 305 passed + 1 skipped; web 39. Flutter is not installed on this machine: the Android code is compiled by the APK build on GitHub Actions, and the Flutter tests were not run in this pass.

## Security, load and QA pass ✅ (21 Nov 2026)

- Hacker-style testing of the API, web and Android app (scripts in `tools/security`); details and results in `STATEOWN_TEST_REPORT.md`.
- Fixed: record-level access for notes, documents, activity and synced notes (`services/recordAccess.ts`); http(s)-only map links; per-route upload ceilings; request-id and download-name hardening; vulnerable dependencies replaced or upgraded; Android backup off.
- Android APK builds work again (Android Gradle Plugin 9.1.1); CI now runs analyze and the Flutter unit tests.
- Load: 100 simulated users with no errors; 5,000-record performance test passes; every role's web pages open without problems.
- Validation library upgraded to Zod 4 with plain-English field messages (details in the test report).

## SaaS on Hostinger ✅ (22 Nov 2026)

- **One installation, an address per agency.** With `TENANT_BASE_DOMAIN` set, each agency works at `https://<agency>.<domain>`: the sign-in page shows the agency's name, only its own staff can sign in there (others get "Incorrect email or password"), its tokens and refresh cookies work only there, and an unknown address shows "Agency not found". The bare domain stays the shared address for sign-up, platform administration and the phone app.
- Sign-up picks the address (suggested from the business name; reserved names refused; simultaneous same-name sign-ups get distinct addresses). Platform staff can change an agency's address. Existing businesses got one (migration 008).
- Links in e-mails, client and owner portals, QR codes and the public website use the agency's address. CORS and Socket.IO accept agency subdomains.
- Hostinger web/cloud hosting: live updates fall back to HTTP long-polling (no incoming WebSockets there) and background jobs can be run by a cron calling `POST /api/internal/jobs` with `CRON_SECRET`.
- Guide: `docs/deployment/HOSTINGER_SAAS.md` (VPS recommended; web hosting with its limits).
- User manuals rebuilt as version 2.1, Rev. E with every screenshot recaptured; prototypes updated (duplicate-plot warning, Recalculate on the phone, currency and attachment notes on the web).

## Every stakeholder: developers, channel partners, property management, buyers ✅ (29 Nov 2026)

Market research (developer CRMs in Pakistan, India and the UAE; Pakistani fraud and file-trading reports; brokerage and property-management software) showed the system served agencies well but not builders, outside brokers, tenants or buyers themselves. Added:

- **Builders & developers (Projects, plan module "projects" — Business and Enterprise):** projects with type, status, possession date, escrow account; price list (unit types, % / fixed premiums such as corner or park-facing, payment-plan templates) with re-pricing of unsold units; unit inventory generated by block and number range, shown as a colour grid; time-boxed holds (released automatically), atomic booking (no double-selling), booking creates the buyer's instalment plan from the template, file numbers, allotment letters, possession only when nothing is overdue (manager override), cancellation; approvals register (NOC, layout, building plan… with authority and reference) summarised as Approved / Pending / Warning; construction milestones with progress updates and photos; file register lookup; project report (sales by unit type, by month, by partner, collections).
- **File transfers:** checklist (CNIC, biometric, affidavit, original file), no-dues certificate refused while instalments are overdue, completion moves the file and the remaining instalments to the new holder and books the transfer fee as income.
- **Channel partners:** partner register, buyer registration with a protection period (another partner's claim is refused without revealing who holds it), automatic attribution at booking, commission % with volume slabs, approve → pay (booked as an expense, double-payment safe), private partner portal (available stock and prices, register buyers, see bookings and commission).
- **Property management (plan module "rentals"):** maintenance requests with category, priority and service-level due time, vendors with trades and ratings, status workflow, comments shown to the reporter, closing books the cost as a maintenance expense; overdue alerts; tenants, buyers and owners report repairs from their portal.
- **Buyers:** project pages on the agency website (approvals, progress, prices, payment plans, masked escrow account), book a visit (creates a site-visit follow-up at the chosen time), new-listing e-mail alerts with unsubscribe link, calculators (bank loan, developer instalments, affordability, rental yield); buyers see their unit, file and construction progress in their portal.
- **Owners / investors:** portfolio in the owner portal (value, rent, collected, maintenance, gross yield) and the repairs on their properties.
- **Permissions:** projects:read, projects:manage, units:book, partners:manage, maintenance:read, maintenance:manage (role presets updated; migration 009 grants matching ones to existing members once).
- **Jobs:** unit-holds (15 min), maintenance-overdue (hourly), buyer-alerts (6 h). Also run by the Hostinger cron endpoint.
- **Tests:** 14 new server tests (stakeholders.test.ts); server 333 passed, web 41 passed. Demo data: project Yousuf Residencia (64 units, 3 bookings, a partner, approvals, progress), two vendors and two repair requests.
- **Not yet:** these screens on the Android app (web and portals only for now).

## What is left
- **Old hosted service:** delete the old Render service in the dashboard once every phone has the new APK. Phones with an older APK still talk to the old address.
- **GitHub repository name** still contains the old name; renaming it is done in GitHub settings (Render follows the redirect).
Every item of the brief and the follow-ups is implemented, including configurable deal stages and a swappable AI provider. Live use of WhatsApp Business and the AI assistant needs the credentials listed above; device testing of the Android screens is still to be done on real phones.

- **Remaining ideas (not in the brief):** assistant proposals for deal updates; per-agent public profile photos; scheduled campaign spend import from bank statements.
