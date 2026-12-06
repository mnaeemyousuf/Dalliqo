import { Schema, model } from 'mongoose';
import { logger } from '../config/logger';
import { migrateBranches } from './001-branches';
import { migrateFinanceCategories } from './002-finance-categories';
import { migrateAgreementTemplates } from './003-agreement-templates';
import { migratePhase3 } from './004-phase3';
import { migratePhase4 } from './005-phase4';
import { migrateRentals } from './006-rentals';
import { migrateMarketing } from './007-marketing';
import { migrateSubdomains } from './008-subdomains';
import { migrateStakeholders } from './009-stakeholders';
import { migratePlatform } from './010-platform';
import { migrateOperatingModules } from './011-operating-modules';
import { migrateTrial30Days } from './012-trial-30-days';

/** One row per migration run (history; every migration is also idempotent on its own). */
const MigrationRun = model(
  'MigrationRun',
  new Schema({ name: { type: String, required: true }, result: Schema.Types.Mixed, ranAt: { type: Date, default: () => new Date() } }, { versionKey: false }),
  'migrations',
);

const MIGRATIONS: { name: string; run: () => Promise<unknown> }[] = [
  { name: '001-branches', run: migrateBranches },
  { name: '002-finance-categories', run: migrateFinanceCategories },
  { name: '003-agreement-templates', run: migrateAgreementTemplates },
  { name: '004-phase3', run: migratePhase3 },
  { name: '005-phase4', run: migratePhase4 },
  { name: '006-rentals', run: migrateRentals },
  { name: '007-marketing', run: migrateMarketing },
  { name: '008-subdomains', run: migrateSubdomains },
  { name: '009-stakeholders', run: migrateStakeholders },
  { name: '010-platform', run: migratePlatform },
  { name: '011-operating-modules', run: migrateOperatingModules },
  { name: '012-trial-30-days', run: migrateTrial30Days },
];

/**
 * Runs every migration. Called at API start-up (after the database connects) and by
 * `npm run migrate -w @recrm/server`. Safe to run any number of times.
 */
export async function runMigrations(): Promise<Record<string, unknown>> {
  const results: Record<string, unknown> = {};
  for (const m of MIGRATIONS) {
    const result = await m.run();
    results[m.name] = result;
    await MigrationRun.create({ name: m.name, result });
    logger.info({ migration: m.name, result }, 'Migration finished');
  }
  return results;
}
