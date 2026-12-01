import { flagService } from '../platform/flagService';
import { licenseService } from '../platform/licenseService';
import { PlatformSettings } from '../platform/models';

/**
 * Enterprise platform layer: default plans (FREE ... WHITE_LABEL), feature flags and the global
 * platform settings document. Runs on every start and only inserts what is missing, so plans,
 * flags and settings edited in the Control Center are never overwritten.
 */
export async function migratePlatform(): Promise<{ plans: number; flags: number; settings: boolean }> {
  const plans = await licenseService.seedPlans();
  const flags = await flagService.seed();
  const r = await PlatformSettings.updateOne({ _id: 'global' }, { $setOnInsert: { _id: 'global' } }, { upsert: true });
  return { plans, flags, settings: r.upsertedCount > 0 };
}
