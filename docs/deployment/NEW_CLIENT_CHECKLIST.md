# Before giving Stateown to a new client

Live system: https://dalliqo.naiqlabs.com (Hostinger). Free trial: 30 days.
Manuals: `docs/user-manuals/` (one PDF per role, plus the Control Center manual for NaiqLabs staff only).

## A. Once, before the first client

| # | Check | How | Why |
| --- | --- | --- | --- |
| 1 | You can open the Control Center | Sign in on the live site, open `/platform`. If it says "Only Stateown platform administrators…", add your e-mail to `PLATFORM_ADMIN_EMAILS` in Hostinger → Node.js → Environment variables (add one variable; never replace the whole list) and restart. | You create tenants, trials and plans here. |
| 2 | Plans show 30 trial days | Control Center → Plans: Starter, Professional, Business, Enterprise show "Trial 30 days"; Settings → "Trial days for new sign-ups" = 30. | Set by the December 2026 update (migration 012). |
| 3 | Database backups | MongoDB Atlas → your cluster → Backup is on; do one test restore to a spare cluster. | Trial clients put real data in. |
| 4 | E-mail works | Use "Forgot password" on the live site with your own address; the e-mail must arrive. | Invitations, password resets and trial reminders are e-mails. |
| 5 | Photos and documents survive a deploy | Upload a test photo to a property, redeploy, check the photo still opens. If it is gone, set `STORAGE_DRIVER=cloudinary` with the `CLOUDINARY_*` keys. | Uploads default to the server's own disk. |
| 6 | AI assistant (if you offer it) | Set `AI_PROVIDER=mistral` and `MISTRAL_API_KEY` (or Anthropic). Ask the assistant a question. | Without a key the assistant screen says it is not configured. |
| 7 | Background jobs run | Hostinger → Cron jobs: the every-minute job calling `/api/internal/jobs` shows recent successful runs. | Reminders, overdue alerts, trial expiry, webhook retries. |
| 8 | Android app | Add the `ANDROID_KEYSTORE_*` secrets in GitHub so builds are release-signed; download the APK from the latest `apk-build-N` release; set "Latest build" in Control Center → Settings → Mobile app versions. | Debug-signed APKs work for testing only; Play Store needs the release key. |
| 9 | Terms and privacy | A short terms of service, privacy policy and trial terms (what happens to data after the trial). | The client is putting customer data in your system. |
| 10 | Remove leftovers | Control Center → Tenants: suspend or purge test businesses you no longer need. | Keeps figures and announcements clean. |

## B. For every new client

1. **Collect**: business name, owner's name, e-mail and mobile, preferred web address (e.g. `alnoor` → `alnoor.dalliqo.naiqlabs.com`), which modules they need (projects, rentals, construction, association…), number of users, branches.
2. **Create the tenant**: Control Center → Tenants → New tenant → plan (Enterprise if they should try everything), status Trial, trial days 30, send invitation. Or let the client sign up themselves at `/register` (they get 30 days automatically).
3. **Their web address**: on Hostinger add `<name>.dalliqo.naiqlabs.com` to the website (no wildcard DNS) and issue SSL for it, then open it once to check. Until then they use `https://dalliqo.naiqlabs.com`.
4. **First sign-in with the owner** (screen share or visit): set password, business profile (currency PKR, time zone, units), branches, client categories, approval rules, users with the right role templates.
5. **Bring their data**: clients, properties, owners, projects/units from Excel (Clients → Import). Check a few records with them.
6. **Hand over**: the role manuals (owner, manager, agent, operator, accountant, read-only — never the Control Center manual), the APK link for phones, and the support contacts (connect@naiqlabs.com, +92 303 0361644).
7. **Training**: one session for the owner/manager (setup, approvals, reports), one for agents (clients, matches, follow-ups, phone app).
8. **During the trial**: check in after week 1 and week 3; watch Control Center → Tenants for their activity; answer questions within the support hours you promised.
9. **Before day 30**: the owner gets automatic reminders 7, 3 and 1 days before; agree the plan and price. Then Control Center → tenant → Subscription: set the plan, status Active and the paid-until date. If they do not continue, the account becomes read-only (they can still export their data).
