import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { backupService } from '../src/platform/backupService';
import { createClient, createProperty } from './support/crm';
import { bearer, login, registerOwner } from './support/helpers';

const app = createApp();

describe('backup and restore', () => {
  const dirs: string[] = [];
  afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
  const tmp = () => {
    const d = mkdtempSync(join(tmpdir(), 'stateown-backup-'));
    dirs.push(d);
    return d;
  };

  it('round-trips the whole database into a fresh one, with types intact, and the app works on it', async () => {
    const owner = await registerOwner(app);
    const c = await createClient(app, owner, { fullName: 'Restored Client', mobileNumber: '03007770001' });
    await createProperty(app, owner);
    const dir = tmp();
    const manifest = await backupService.backup(dir);
    expect(manifest.collections.find((x) => x.name === 'clients')!.documents).toBe(1);

    const source = mongoose.connection.db!;
    const target = mongoose.connection.getClient().db(`${source.databaseName}_restore`);
    try {
      const r = await backupService.restore(dir, { db: target });
      expect(r.documents).toBe(manifest.collections.reduce((s, x) => s + x.documents, 0));
      const doc = await target.collection('clients').findOne({ fullName: 'Restored Client' });
      expect(doc!._id).toBeInstanceOf(mongoose.Types.ObjectId);
      expect(doc!.createdAt).toBeInstanceOf(Date);
      expect(String(doc!._id)).toBe(c._id);
      // Refuses to restore over data.
      await expect(backupService.restore(dir, { db: target })).rejects.toThrow(/not empty/);

      // Swap: wipe the live database, restore into it, sign in and read the data back through the API.
      await Promise.all((await source.collections()).map((col) => col.deleteMany({})));
      await backupService.restore(dir, { db: source, drop: true });
      const again = await login(app, owner.email, owner.password);
      const list = (await request(app).get('/api/clients').set(bearer(again.accessToken)).expect(200)).body.data;
      expect(list.map((x: { fullName: string }) => x.fullName)).toEqual(['Restored Client']);
    } finally {
      await target.dropDatabase();
    }
  });

  it('exports a single tenant only and detects a damaged backup', async () => {
    const a = await registerOwner(app);
    const b = await registerOwner(app);
    await createClient(app, a, { mobileNumber: '03007770002' });
    await createClient(app, b, { mobileNumber: '03007770003' });
    const dir = tmp();
    const m = await backupService.backup(dir, { businessId: a.businessId });
    expect(m.businessId).toBe(a.businessId);
    expect(m.collections.find((x) => x.name === 'clients')!.documents).toBe(1);
    expect(m.collections.find((x) => x.name === 'businesses')!.documents).toBe(1);

    writeFileSync(join(dir, 'clients.ndjson.gz'), 'tampered');
    const target = mongoose.connection.getClient().db(`${mongoose.connection.db!.databaseName}_bad`);
    await expect(backupService.restore(dir, { db: target })).rejects.toThrow(/Checksum mismatch/);
    await target.dropDatabase();
  });
});
