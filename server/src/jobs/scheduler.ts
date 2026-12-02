import { taskService } from '../modules/work/service';
import { webhookService } from '../modules/integrations/webhooks';
import { associationService } from '../modules/association';
import { licenseJobs } from '../platform/licenseJobs';
import { projectService } from '../services/projectService';
import { maintenanceService } from '../services/maintenanceService';
import { buyerToolsService } from '../services/buyerToolsService';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { logger } from '../config/logger';
import { JobLock } from '../models/SyncRecord';
import { automationService } from '../services/automationService';
import { followUpService } from '../services/followUpService';
import { leaseService } from '../services/leaseService';
import { installmentService } from '../services/installmentService';
import { retentionService } from '../services/retentionService';

const OWNER = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;

/**
 * Lease lock in MongoDB so that, with several API instances, each job runs on
 * exactly one of them per tick.
 */
/**
 * `reentrant`: the instance holding a lock may take it again (in-process timers already space
 * their ticks). Cron-triggered runs pass false, so a job runs only once its interval has passed.
 */
async function acquire(name: string, leaseMs: number, reentrant = true): Promise<boolean> {
  const now = new Date();
  try {
    const res = await JobLock.findOneAndUpdate(
      { _id: name, $or: reentrant ? [{ lockedUntil: { $lt: now } }, { owner: OWNER }] : [{ lockedUntil: { $lt: now } }] },
      { $set: { lockedUntil: new Date(now.getTime() + leaseMs), owner: OWNER } },
      { upsert: true, new: true },
    ).lean();
    return res?.owner === OWNER;
  } catch (err) {
    // Duplicate key on upsert = another instance holds the lock.
    if ((err as { code?: number }).code === 11000) return false;
    throw err;
  }
}

interface Job {
  name: string;
  everyMs: number;
  run: () => Promise<number>;
}

export const JOBS: Job[] = [
  { name: 'followup-reminders', everyMs: 60_000, run: () => followUpService.sendDueReminders() },
  { name: 'followup-overdue', everyMs: 5 * 60_000, run: () => followUpService.markOverdue() },
  { name: 'automation-rules', everyMs: 10 * 60_000, run: () => automationService.runAll() },
  { name: 'lead-rescore', everyMs: 30 * 60_000, run: () => automationService.rescoreStaleLeads() },
  { name: 'lease-refresh', everyMs: 60 * 60_000, run: () => leaseService.refreshAll() },
  { name: 'installment-refresh', everyMs: 60 * 60_000, run: () => installmentService.refreshAll() },
  { name: 'unit-holds', everyMs: 15 * 60_000, run: () => projectService.releaseExpiredHolds() },
  { name: 'maintenance-overdue', everyMs: 60 * 60_000, run: () => maintenanceService.alertOverdue() },
  { name: 'buyer-alerts', everyMs: 6 * 60 * 60_000, run: () => buyerToolsService.sendAlerts() },
  { name: 'license-expiry', everyMs: 60 * 60_000, run: () => licenseJobs.expire() },
  { name: 'license-reminders', everyMs: 6 * 60 * 60_000, run: () => licenseJobs.renewalReminders() },
  { name: 'task-overdue', everyMs: 15 * 60_000, run: () => taskService.notifyOverdue() },
  { name: 'webhook-retry', everyMs: 60_000, run: () => webhookService.retryDue() },
  { name: 'association-lapse', everyMs: 6 * 60 * 60_000, run: () => associationService.lapseExpired() },
  { name: 'data-retention', everyMs: 24 * 60 * 60_000, run: () => retentionService.purgeAll() },
];

/**
 * Runs every job whose interval has passed (the job lock doubles as "last run"). For hosts without
 * always-on timers a cron calls this every minute through POST /api/internal/jobs.
 */
export async function runDueJobs(): Promise<{ job: string; processed: number }[]> {
  const ran: { job: string; processed: number }[] = [];
  for (const job of JOBS) {
    try {
      if (await acquire(job.name, job.everyMs - 1_000, false)) ran.push({ job: job.name, processed: await job.run() });
    } catch (err) {
      logger.error({ err, job: job.name }, 'Job failed');
    }
  }
  return ran;
}

export function startScheduler(): () => void {
  const timers = JOBS.map((job) => {
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try {
        if (await acquire(job.name, job.everyMs - 1_000)) {
          const n = await job.run();
          if (n) logger.info({ job: job.name, processed: n }, 'Job ran');
        }
      } catch (err) {
        logger.error({ err, job: job.name }, 'Job failed');
      } finally {
        running = false;
      }
    };
    void tick();
    return setInterval(tick, job.everyMs);
  });
  logger.info({ jobs: JOBS.map((j) => j.name) }, 'Scheduler started');
  return () => timers.forEach(clearInterval);
}
