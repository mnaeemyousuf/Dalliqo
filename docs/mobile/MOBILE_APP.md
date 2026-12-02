# Stateown mobile app (Flutter)

One app for every user category, shaped at run time by **tenant licence (modules)**, **member permissions** and
**white-label branding**. It uses the same API, permission checks, licensing engine and workflow services as the web
app; no business rule is implemented only on the phone. Source: `mobile/` (≈ 100 screens).

## 1. Architecture

| Layer | Implementation |
| --- | --- |
| Feature modules | `lib/features/<area>/` — auth, dashboard (My Day), clients, properties, owners, matches, followups, deals, agreements, finance, installments, rentals, projects & stakeholders, **ops (construction, portfolio, association)**, **work (tasks, approvals)**, **portal (customers)**, ai, notifications, settings, more (admin, reports, marketing, tools) |
| Design system | `lib/core/theme` (brand tokens, light/dark, Urdu Nastaliq typography), `lib/core/widgets` (cards, chips, empty/loading/error states, form sheets) |
| API client | `lib/core/network/api_client.dart` (Dio, bearer + refresh rotation in the OS keystore, typed errors, uploads with progress) |
| Auth & session | `features/auth/auth_controller.dart` — tokens in `flutter_secure_storage`, PIN/biometric lock (`local_auth`), session restore, licence modules + branding + announcements from `/auth/me` |
| Offline store & sync | `core/database` (sqflite), `core/sync/sync_engine.dart` — queue, push/pull deltas, conflict states, exponential backoff with jitter |
| Realtime & push | Socket.IO change notices → delta pull; FCM push + local reminders (exact alarms) |
| Routing | `go_router` with auth-state redirects; deep links `https://<host>/portal/<token>` |
| Localisation | `assets/i18n/en.json`, `ur.json` (RTL) |

## 2. Role-based experience

Navigation is built from three checks, so a solo agent never sees construction or association screens:
`permission held` × `module in licence` (`AuthState.hasModule`) × `data scope on the server`.

| Category | What they get on the phone |
| --- | --- |
| Agents, dealers, brokers | My Day (follow-ups, matches), leads/clients with requirements & matching, properties with camera media, map & GPS search, brochures/sharing, follow-ups, visits, deals & commission, WhatsApp templates, AI assistant, tasks |
| Brokerage owners / admins | Team dashboards, members & permissions, branches, approvals queue, reports (PDF/Excel share), automation & scoring settings, subscription |
| Builders, developers, project managers | Projects, unit inventory, holds/bookings/transfers, installment plans & overdue, channel partners, **construction: daily site reports with camera photos, change orders → approvals**, approvals |
| Building owners, landlords, property managers | Leases & rent collection, maintenance tickets, vendors, rental reports |
| Finance teams | Income/expense, vouchers, installments, collections, commission, reports |
| Investors (internal staff) | **Portfolio**: holdings, invested vs value, yield and total return with formulas, add income/expense |
| Association admins | **Association**: members by status, activate/renew/reject, dues paid, events, complaints |
| Sales teams / support | Tasks, approvals, clients, inquiries, notifications |
| **Buyers, sellers, owners, tenants** (no staff account) | **Customer portal** from the login screen or a portal link: their units, payment schedules (installments), leases and next dues, deals, properties, requests; send a message; report a maintenance problem |
| Association members, contractors, vendors (external) | Today: web portals / links (association directory & application on the website; vendor work via the agency). Native member/vendor logins are roadmap |
| Custom tenant roles | Whatever their role template's permissions unlock |

## 3. AI assistant on mobile

Same backend assistant (`POST /ai/assistant`, Mistral or Anthropic): same tools filtered by the member's
permissions; confirmable proposals for follow-ups, notes, **tasks and approval requests**; tool use audited. Reachable
from the More menu and from client screens (AI actions). Voice: the text field accepts the phone keyboard's voice
dictation (Gboard / iOS dictation); native speech mode and cross-device conversation history are roadmap.

## 4. Mobile-native capabilities

| Capability | Status |
| --- | --- |
| Push notifications (FCM) + local exact reminders | ✅ |
| Camera & gallery uploads (compressed to 2048 px JPEG) for listings and **site reports** | ✅ |
| Documents upload / download & share sheet | ✅ |
| GPS, map picker, map browsing | ✅ (needs `MAPS_API_KEY`) |
| Biometric / PIN app lock, secure token storage | ✅ |
| Deep links: customer portal links | ✅ Android (intent filter on `DEEP_LINK_HOST`); iOS needs Associated Domains (with the Apple account) |
| Offline access, offline create/update, background sync, network recovery | ✅ (below) |
| App version management (force / offer update) | ✅ Control Center → Settings → Mobile app versions; app checks `/api/public/app-version` |
| White-label: tenant colour & name at run time; separately branded store builds | ✅ (see MOBILE_RELEASE.md) |
| Calls, WhatsApp, e-mail, maps intents | ✅ |
| QR scanning, document scanning (edge detection), contact import, calendar sync, native voice | ⏳ roadmap (need extra plugins and device testing) |
| Crash reporting & analytics SDK | ⏳ roadmap (choose Firebase Crashlytics or Sentry; needs project keys) |

## 5. Offline-first

* Synced entities (clients, properties, owners, follow-ups, notes, deals, branches, categories…) live in sqflite with a
  per-record `sync_status`.
* Local creates/updates go to a queue with a client UUID (idempotent on the server) and the record's base version.
* Push results: `applied`, `applied_with_conflict` (server kept newer fields, user is told), `conflict` (record
  marked, shown in Sync screen for the user to resolve), `rejected` (e.g. permission or licence — the server is
  authoritative, nothing bypasses it).
* Pull: delta since the last cursor; realtime notices trigger a pull; full bootstrap after sign-in on a new phone.
* Retries with exponential backoff (2 s … 5 min, jitter); sync status visible in Settings → Sync.
* Online-only modules (construction, portfolio, association, tasks, approvals, platform) show a clear error state
  offline and recover on retry.

## 6. Testing

`mobile/test/*` (unit & widget tests: sync engine, finance, deals, filters, branches, admin, parity, **portal links,
version policy, licence-aware menus, white-label colours**) run on every push to `build-apk` together with
`flutter analyze` and the release build. Results: see the readiness report.
