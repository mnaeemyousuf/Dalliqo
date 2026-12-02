import mongoose from 'mongoose';
import { ROLES } from '@recrm/shared';
import { BusinessMember } from '../models/BusinessMember';
import { Plan } from '../platform/models';

/**
 * v3.1 operating modules, run once:
 *  - members get the new permissions matching what they could already do
 *    (projects:manage → construction:read/manage; projects:read → construction:read;
 *     finance:read → portfolio:read; finance:create → portfolio:manage;
 *     deals:approve or members:manage → approvals:decide + tasks:read_all);
 *  - default plans gain the new modules: ENTERPRISE and WHITE_LABEL → portfolio + association,
 *    BUSINESS → portfolio (plans edited in the Control Center keep their other settings).
 */
export async function migrateOperatingModules(): Promise<{ skipped?: boolean; members: number; plans: number }> {
  const done = await mongoose.connection.collection('migrations').findOne({ name: '011-operating-modules' });
  if (done) return { skipped: true, members: 0, plans: 0 };
  const skip = { skipTenantGuard: true } as never;
  const base = { role: { $ne: ROLES.OWNER } };
  const steps: [Record<string, unknown>, string[]][] = [
    [{ permissions: 'projects:manage' }, ['construction:read', 'construction:manage']],
    [{ permissions: 'projects:read' }, ['construction:read']],
    [{ permissions: 'finance:read' }, ['portfolio:read']],
    [{ permissions: 'finance:create' }, ['portfolio:manage']],
    [{ permissions: { $in: ['deals:approve', 'members:manage'] } }, ['approvals:decide', 'tasks:read_all']],
  ];
  let members = 0;
  for (const [filter, add] of steps) {
    const r = await BusinessMember.updateMany({ ...base, ...filter }, { $addToSet: { permissions: { $each: add } } }).setOptions(skip);
    members += r.modifiedCount;
  }
  let plans = 0;
  for (const [key, mods] of [['ENTERPRISE', ['portfolio', 'association']], ['WHITE_LABEL', ['portfolio', 'association']], ['BUSINESS', ['portfolio']]] as const) {
    const r = await Plan.updateOne({ key }, { $addToSet: { modules: { $each: [...mods] } } });
    plans += r.modifiedCount;
  }
  return { members, plans };
}
