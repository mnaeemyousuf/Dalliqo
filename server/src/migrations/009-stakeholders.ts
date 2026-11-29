import mongoose from 'mongoose';
import { ROLES } from '@recrm/shared';
import { BusinessMember } from '../models/BusinessMember';

/**
 * Developers & property management (projects, units, channel partners, maintenance):
 * members get the new permissions that match what they could already do, once — so a permission
 * a manager later removes is not handed back on the next start.
 *  - properties:update  → projects:read, units:book
 *  - rentals:manage     → maintenance:read, maintenance:manage
 *  - rentals:read       → maintenance:read
 *  - members:manage or settings:manage → projects:manage, partners:manage
 *  - any read permission → projects:read
 */
export async function migrateStakeholders(): Promise<{ skipped?: boolean; updated: number }> {
  const done = await mongoose.connection.collection('migrations').findOne({ name: '009-stakeholders' });
  if (done) return { skipped: true, updated: 0 };
  const skip = { skipTenantGuard: true } as never;
  const base = { role: { $ne: ROLES.OWNER }, 'permissions.0': { $exists: true } };
  const steps: [Record<string, unknown>, string[]][] = [
    [{ permissions: 'properties:update' }, ['projects:read', 'units:book']],
    [{ permissions: 'rentals:manage' }, ['maintenance:read', 'maintenance:manage']],
    [{ permissions: 'rentals:read' }, ['maintenance:read']],
    [{ permissions: { $in: ['members:manage', 'settings:manage'] } }, ['projects:read', 'projects:manage', 'partners:manage', 'units:book']],
    [{ permissions: 'properties:read' }, ['projects:read']],
  ];
  let updated = 0;
  for (const [filter, add] of steps) {
    const r = await BusinessMember.updateMany({ ...base, ...filter }, { $addToSet: { permissions: { $each: add } } }).setOptions(skip);
    updated += r.modifiedCount;
  }
  return { updated };
}
