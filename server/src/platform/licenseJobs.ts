import { Types } from 'mongoose';
import { logger } from '../config/logger';
import { Business, type BusinessDoc } from '../models/Business';
import { BusinessMember } from '../models/BusinessMember';
import { User } from '../models/User';
import { auditService } from '../services/auditService';
import { mailService } from '../services/mailService';
import { notificationService } from '../services/notificationService';
import { licenseService } from './licenseService';
import { PlatformSettings } from './models';

const DAY = 86_400_000;

async function ownersOf(b: Pick<BusinessDoc, '_id' | 'ownerUserId'>): Promise<string[]> {
  const rows = await BusinessMember.find({ businessId: b._id, role: 'OWNER', status: 'ACTIVE' })
    .select('userId')
    .setOptions({ skipTenantGuard: true } as never)
    .lean<{ userId: Types.ObjectId }[]>();
  return rows.length ? rows.map((r) => String(r.userId)) : [String(b.ownerUserId)];
}

async function tell(b: BusinessDoc, title: string, body: string, dedupeKey: string) {
  const userIds = await ownersOf(b);
  const ctx = { businessId: String(b._id), userId: userIds[0] };
  await notificationService.notify(ctx as never, { userIds, category: 'SYSTEM', title, body, deepLink: '/settings?tab=subscription', dedupeKey });
  if (!mailService.configured()) return;
  const users = await User.find({ _id: { $in: userIds } }).select('email').lean<{ email?: string }[]>();
  for (const u of users) {
    if (!u.email) continue;
    await mailService
      .send({ to: u.email, subject: title, text: `${body}\n\nOpen Settings > Subscription to renew.`, from: mailService.fromFor(b.branding?.displayName || b.name) })
      .catch((err) => logger.warn({ err, businessId: String(b._id) }, 'Renewal e-mail failed'));
  }
}

/**
 * Licence lifecycle jobs (run by the scheduler or the cron endpoint; both idempotent):
 *  - renewal reminders N days before a trial or paid period ends (N from Platform settings,
 *    each N sent once per period; `remindersSent` is cleared when the period changes);
 *  - marking subscriptions EXPIRED once the trial, or the paid period plus the plan's grace days, has passed.
 * No payment is taken here: a renewal is recorded by platform billing staff (or a payment provider later).
 */
export const licenseJobs = {
  async renewalReminders(now = new Date()): Promise<number> {
    const settings = await PlatformSettings.findById('global').select('renewalReminderDays').lean();
    const days = [...new Set(((settings?.renewalReminderDays as number[] | undefined) ?? [7, 3, 1]).filter((d) => d > 0))].sort((a, b) => b - a);
    if (!days.length) return 0;
    const horizon = new Date(now.getTime() + days[0] * DAY);
    const rows = await Business.find({
      status: 'ACTIVE',
      $or: [
        { 'subscription.status': 'TRIAL', 'subscription.trialEndsAt': { $gt: now, $lte: horizon } },
        { 'subscription.status': 'ACTIVE', 'subscription.currentPeriodEnd': { $gt: now, $lte: horizon } },
      ],
    })
      .limit(500)
      .lean<BusinessDoc[]>();
    let sent = 0;
    for (const b of rows) {
      const s = b.subscription!;
      const end = new Date((s.status === 'TRIAL' ? s.trialEndsAt : s.currentPeriodEnd) as Date);
      const left = Math.ceil((end.getTime() - now.getTime()) / DAY);
      const due = days.filter((d) => left <= d && !(s.remindersSent ?? []).includes(d));
      if (!due.length) continue;
      const plan = await licenseService.plan(s.plan);
      const what = s.status === 'TRIAL' ? `Your ${plan.name} trial` : `Your ${plan.name} subscription`;
      const body = `${what} ends in ${left} day${left === 1 ? '' : 's'} (${end.toISOString().slice(0, 10)}).`;
      await Business.updateOne(
        { _id: b._id },
        {
          $addToSet: { 'subscription.remindersSent': { $each: due } },
          $push: { 'subscription.history': { _id: new Types.ObjectId(), type: 'RENEWAL_REMINDER', plan: s.plan, periodEnd: end, note: `${left} day(s) left`, at: now } },
        },
      );
      await tell(b, 'Subscription renewal', body, `renewal:${end.toISOString().slice(0, 10)}:${Math.min(...due)}`);
      sent++;
    }
    return sent;
  },

  async expire(now = new Date()): Promise<number> {
    const rows = await Business.find({
      $or: [
        { 'subscription.status': 'TRIAL', 'subscription.trialEndsAt': { $lte: now } },
        { 'subscription.status': { $in: ['ACTIVE', 'PAST_DUE'] }, 'subscription.currentPeriodEnd': { $lte: now } },
      ],
    })
      .limit(500)
      .lean<BusinessDoc[]>();
    let expired = 0;
    for (const b of rows) {
      const s = b.subscription!;
      if (s.status !== 'TRIAL') {
        const grace = (await licenseService.plan(s.plan)).graceDays ?? 7;
        if (new Date(s.currentPeriodEnd as Date).getTime() + grace * DAY > now.getTime()) continue;
      }
      const r = await Business.updateOne(
        { _id: b._id, 'subscription.status': s.status },
        {
          $set: { 'subscription.status': 'EXPIRED' },
          $push: { 'subscription.history': { _id: new Types.ObjectId(), type: 'EXPIRED', plan: s.plan, at: now } },
        },
      );
      if (!r.modifiedCount) continue;
      licenseService.forget(String(b._id));
      await auditService.record({ businessId: String(b._id), userId: String(b.ownerUserId) } as never, {
        action: 'subscription.expired',
        entityType: 'business',
        entityId: b._id as Types.ObjectId,
        entityLabel: b.name,
      });
      const plan = await licenseService.plan(s.plan);
      await tell(
        b,
        'Subscription expired',
        `Your ${plan.name} ${s.status === 'TRIAL' ? 'trial' : 'subscription'} has expired. Your data is safe and readable; renew to add or change records.`,
        `expired:${now.toISOString().slice(0, 10)}`,
      );
      expired++;
    }
    return expired;
  },
};
