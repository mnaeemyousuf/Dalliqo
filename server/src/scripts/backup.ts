/**
 * Logical backup / restore of the database (or one tenant).
 *
 *   npm run backup -w @recrm/server -- --out ./backups/2026-12-01            # whole database
 *   npm run backup -w @recrm/server -- --out ./exports/acme --tenant <businessId>
 *   npm run restore -w @recrm/server -- --from ./backups/2026-12-01 [--drop]
 *
 * MONGO_URI selects the database (restore into a fresh database, then point the app at it).
 */
import { connectDatabase, disconnectDatabase } from '../config/database';
import { backupService } from '../platform/backupService';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const mode = process.argv[2];
  await connectDatabase();
  try {
    if (mode === 'backup') {
      const out = arg('out') ?? `./backups/${new Date().toISOString().replace(/[:.]/g, '-')}`;
      const m = await backupService.backup(out, { businessId: arg('tenant') });
      const docs = m.collections.reduce((s, c) => s + c.documents, 0);
      console.log(`Backup written to ${out}: ${m.collections.length} collections, ${docs} documents`);
    } else if (mode === 'restore') {
      const from = arg('from');
      if (!from) throw new Error('--from <backup folder> is required');
      const r = await backupService.restore(from, { drop: process.argv.includes('--drop') });
      console.log(`Restored ${r.documents} documents in ${r.collections} collections`);
    } else {
      throw new Error('Usage: backup.ts backup --out <dir> [--tenant <id>] | restore --from <dir> [--drop]');
    }
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
