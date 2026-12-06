/** Free trial is 30 days (December 2026): new sign-ups, plan defaults and existing 14-day trials. */
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app';
import { Business } from '../src/models/Business';
import { migrateTrial30Days } from '../src/migrations/012-trial-30-days';
import { Plan, PlatformSettings } from '../src/platform/models';
import { registerOwner } from './support/helpers';

const app = createApp();
const DAY = 86_400_000;

describe('30-day free trial', () => {
  it('gives a new self-service sign-up 30 days', async () => {
    const owner = await registerOwner(app);
    const b = await Business.findById(owner.businessId).setOptions({ skipTenantGuard: true } as never).lean();
    expect(b!.subscription!.status).toBe('TRIAL');
    const days = (new Date(b!.subscription!.trialEndsAt!).getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
    for (const key of ['STARTER', 'PROFESSIONAL', 'BUSINESS', 'ENTERPRISE', 'WHITE_LABEL']) {
      expect((await Plan.findOne({ key }).lean())!.trialDays).toBe(30);
    }
  });

  it('moves old 14-day defaults and running 14-day trials to 30 days, once, keeping hand-set values', async () => {
    await Plan.updateOne({ key: 'STARTER' }, { $set: { trialDays: 14 } });
    await Plan.updateOne({ key: 'BUSINESS' }, { $set: { trialDays: 7 } });
    await PlatformSettings.updateOne({ _id: 'global' }, { $set: { signupTrialDays: 14 } }, { upsert: true });
    const a = await registerOwner(app);
    const c = await registerOwner(app);
    const started = new Date(Date.now() - 3 * DAY);
    const set = (id: string, len: number) =>
      Business.updateOne({ _id: id }, { $set: { 'subscription.trialEndsAt': new Date(started.getTime() + len * DAY), 'subscription.history': [{ _id: new mongoose.Types.ObjectId(), type: 'TRIAL_STARTED', plan: 'BUSINESS', periodEnd: null, at: started }] } }).setOptions({ skipTenantGuard: true } as never);
    await set(a.businessId, 14);
    await set(c.businessId, 10); // set by staff: keep
    await mongoose.connection.collection('migrations').deleteMany({ name: '012-trial-30-days' });

    const r = await migrateTrial30Days();
    expect(r).toMatchObject({ plans: 1, settings: 1, trials: 1 });
    expect((await Plan.findOne({ key: 'STARTER' }).lean())!.trialDays).toBe(30);
    expect((await Plan.findOne({ key: 'BUSINESS' }).lean())!.trialDays).toBe(7);
    expect((await PlatformSettings.findById('global').lean())!.signupTrialDays).toBe(30);
    const ends = async (id: string) => new Date((await Business.findById(id).setOptions({ skipTenantGuard: true } as never).lean())!.subscription!.trialEndsAt!).getTime();
    expect(Math.round((await ends(a.businessId) - started.getTime()) / DAY)).toBe(30);
    expect(Math.round((await ends(c.businessId) - started.getTime()) / DAY)).toBe(10);

    await mongoose.connection.collection('migrations').insertOne({ name: '012-trial-30-days', ranAt: new Date() });
    expect(await migrateTrial30Days()).toMatchObject({ skipped: true });
  });
});
