# Backup and disaster recovery

## 1. Objectives

| Target | Value | How |
| --- | --- | --- |
| RPO (max data loss) | ≤ 1 minute in production | Atlas continuous cloud backup (oplog point-in-time restore) |
| RTO (time to restore service) | ≤ 1 hour | Restore Atlas snapshot / PIT to a new cluster, point `MONGO_URI` at it, redeploy |
| Portable copy | daily | Logical backup with `npm run backup` (independent of Atlas) |
| Tenant export | on demand | `npm run backup -- --tenant <id>` before purging or on request |

## 2. Layers

1. **Atlas continuous backup** (enable on the cluster: *Backup → Continuous Cloud Backup*, retention 7 days PIT,
   daily snapshots kept 30 days, monthly 12 months). This is the primary recovery path.
2. **Logical backups** with the built-in tool (no `mongodump` needed):
   * one gzip file per collection, one canonical Extended JSON document per line (ObjectIds, dates, decimals
     survive exactly), and `manifest.json` with document counts and SHA-256 of every file;
   * restore verifies every checksum first, refuses to write into non-empty collections unless `--drop`, and
     checks the restored count against the manifest;
   * transient collections (`rateBuckets`, `socketEvents`) are skipped.
3. **Files** live in Cloudinary (its own redundancy); keep Cloudinary backups on for paid plans.
4. **Code and configuration**: Git (GitHub) and `render.yaml`; secrets in Render (export them to your password
   manager).

## 3. Commands

```bash
# Whole database (uses MONGO_URI)
npm run backup -w @recrm/server -- --out ./backups/2026-12-02

# One tenant (its business document + every document with its businessId)
npm run backup -w @recrm/server -- --out ./exports/acme --tenant 6b0f172cc7797c76dc91a261

# Restore into an EMPTY database (set MONGO_URI to the new database first)
npm run restore -w @recrm/server -- --from ./backups/2026-12-02
# Restore over existing data (replaces the collections in the backup)
npm run restore -w @recrm/server -- --from ./backups/2026-12-02 --drop
```

Schedule the daily logical backup from a machine or CI runner that can reach Atlas and store the folder in
object storage (e.g. a nightly GitHub Action with the Atlas URI as a secret uploading to S3/R2). Encrypt at rest;
the files contain personal data.

## 4. Restore runbooks

**A. Accidental deletion / bad data in one tenant**
1. Atlas → restore a snapshot or PIT to a **new temporary cluster** (never over production).
2. `MONGO_URI=<temp> npm run backup -- --out ./tenant-x --tenant <id>`.
3. Inspect, then restore the needed documents into production (for a whole tenant that was purged: restore the
   export into an empty database and copy collections, or restore with `--drop` into a scratch DB and copy).

**B. Cluster loss / region outage**
1. Atlas → restore the latest snapshot / PIT to a new cluster (other region if needed).
2. Render → `stateown-api` → Environment → update `MONGO_URI` → save (triggers a redeploy).
3. Verify `/api/health/ready`, sign in, check the Control Center dashboard numbers against the last known state.

**C. Bad release**
Render → Deploys → Rollback to the previous deploy. Migrations are additive, so no data rollback is needed.

## 5. Tested

`server/tests/backup.test.ts` (runs in CI):
* full round trip into a fresh database: counts match, `ObjectId` and `Date` types are preserved, restore
  refuses a non-empty target; then the live test database is wiped, restored with `--drop`, and the owner signs
  in and reads the restored client through the API;
* single-tenant export contains only that tenant's records and its business document;
* a tampered file is detected by checksum and nothing is restored.

Run a restore drill quarterly: restore last night's backup into a scratch database and run the readiness
checks against it.
