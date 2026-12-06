import mongoose from 'mongoose';
import { Business } from '../models/Business';
import { Plan, PlatformSettings } from '../platform/models';

const DAY = 86_400_000;
const OLD = 14;
const NEW = 30;

/**
 * Free trial becomes 30 days (December 2026), run once:
 *  - plans and the sign-up setting still on the old 14-day default move to 30
 *    (values staff changed to anything else are kept);
 *  - businesses currently in a 14-day trial get the same 30 days, counted from the day the trial started.
 */
export async function migrateTrial30Days(): Promise<{ skipped?: boolean; plans: number; settings: number; trials: number }> {
  const done = await mongoose.connection.collection('migrations').findOne({ name: '012-trial-30-days' });
  if (done) return { skipped: true, plans: 0, settings: 0, trials: 0 };
  const plans = (await Plan.updateMany({ trialDays: OLD }, { $set: { trialDays: NEW } })).modifiedCount;
  const settings = (await PlatformSettings.updateMany({ signupTrialDays: OLD }, { $set: { signupTrialDays: NEW } })).modifiedCount;
  let trials = 0;
  const now = Date.now();
  const rows = await Business.find({ 'subscription.status': 'TRIAL', 'subscription.trialEndsAt': { $gt: new Date(now) } })
    .select('subscription')
    .setOptions({ skipTenantGuard: true } as never)
    .lean();
  for (const b of rows) {
    const s = b.subscription!;
    const started = [...(s.history ?? [])].reverse().find((h) => h.type === 'TRIAL_STARTED')?.at;
    if (!started || !s.trialEndsAt) continue;
    const length = (new Date(s.trialEndsAt).getTime() - new Date(started).getTime()) / DAY;
    if (Math.abs(length - OLD) > 0.5) continue; // only the old default length, never a trial staff set by hand
    const trialEndsAt = new Date(new Date(started).getTime() + NEW * DAY);
    const r = await Business.updateOne({ _id: b._id, 'subscription.status': 'TRIAL' }, { $set: { 'subscription.trialEndsAt': trialEndsAt } }).setOptions({ skipTenantGuard: true } as never);
    trials += r.modifiedCount;
  }
  return { plans, settings, trials };
}
