import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createGunzip, createGzip } from 'node:zlib';
import mongoose from 'mongoose';
type Db = mongoose.mongo.Db;

const { EJSON } = mongoose.mongo.BSON;

export interface BackupManifest {
  format: 'stateown-backup';
  version: 1;
  createdAt: string;
  database: string;
  /** Set for a single-tenant export: only documents of this business (and the business itself). */
  businessId: string | null;
  collections: { name: string; documents: number; sha256: string; file: string }[];
}

/** Collections never backed up (transient: rate buckets, socket relay, job leases are rebuilt). */
const SKIP = new Set(['rateBuckets', 'socketEvents']);

const sha256File = (path: string) =>
  new Promise<string>((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(path).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });

/**
 * Logical backups that do not need mongodump: one gzip'd file per collection with one Extended JSON
 * (canonical, so ObjectIds, dates and decimals survive) document per line, and a manifest with counts
 * and SHA-256 checksums. Restore verifies the checksums first. Atlas continuous backups remain the
 * primary disaster-recovery mechanism; this is for portable copies, tenant exports and restore drills.
 */
export const backupService = {
  async backup(dir: string, opts: { db?: Db; businessId?: string } = {}): Promise<BackupManifest> {
    const db = opts.db ?? mongoose.connection.db!;
    mkdirSync(dir, { recursive: true });
    const tenant = opts.businessId ? new mongoose.Types.ObjectId(opts.businessId) : null;
    const manifest: BackupManifest = { format: 'stateown-backup', version: 1, createdAt: new Date().toISOString(), database: db.databaseName, businessId: opts.businessId ?? null, collections: [] };
    const names = (await db.listCollections().toArray()).map((c: { name: string }) => c.name).filter((n: string) => !SKIP.has(n) && !n.startsWith('system.')).sort();
    for (const name of names) {
      const filter = !tenant ? {} : name === 'businesses' ? { _id: tenant } : { businessId: tenant };
      const file = `${name}.ndjson.gz`;
      let documents = 0;
      const cursor = db.collection(name).find(filter, { batchSize: 1000 });
      async function* lines() {
        for await (const doc of cursor) {
          documents++;
          yield EJSON.stringify(doc, { relaxed: false }) + '\n';
        }
      }
      await pipeline(Readable.from(lines()), createGzip(), createWriteStream(join(dir, file)));
      if (tenant && !documents) continue;
      manifest.collections.push({ name, documents, sha256: await sha256File(join(dir, file)), file });
    }
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    return manifest;
  },

  /**
   * Restores a backup into a database. Refuses a non-empty target collection unless `drop` is set
   * (full restore into a fresh database is the documented procedure). Checksums are verified first.
   */
  async restore(dir: string, opts: { db?: Db; drop?: boolean } = {}): Promise<{ collections: number; documents: number }> {
    const db = opts.db ?? mongoose.connection.db!;
    const path = join(dir, 'manifest.json');
    if (!existsSync(path)) throw new Error(`No manifest.json in ${dir}`);
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as BackupManifest;
    if (manifest.format !== 'stateown-backup' || manifest.version !== 1) throw new Error('Not a Stateown backup (format/version)');
    for (const c of manifest.collections) {
      if ((await sha256File(join(dir, c.file))) !== c.sha256) throw new Error(`Checksum mismatch for ${c.file}; the backup is damaged`);
    }
    let documents = 0;
    for (const c of manifest.collections) {
      const col = db.collection(c.name);
      if (opts.drop) await col.deleteMany({});
      else if (await col.estimatedDocumentCount()) throw new Error(`Collection ${c.name} is not empty; restore into an empty database or pass --drop`);
      let batch: Record<string, unknown>[] = [];
      const rl = createInterface({ input: createReadStream(join(dir, c.file)).pipe(createGunzip()), crlfDelay: Infinity });
      let count = 0;
      for await (const line of rl) {
        if (!line) continue;
        batch.push(EJSON.parse(line, { relaxed: false }) as Record<string, unknown>);
        if (batch.length >= 1000) {
          await col.insertMany(batch, { ordered: false });
          count += batch.length;
          batch = [];
        }
      }
      if (batch.length) {
        await col.insertMany(batch, { ordered: false });
        count += batch.length;
      }
      if (count !== c.documents) throw new Error(`${c.name}: restored ${count} documents, manifest says ${c.documents}`);
      documents += count;
    }
    return { collections: manifest.collections.length, documents };
  },
};
