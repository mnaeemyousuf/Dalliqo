import { createServer } from 'node:http';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { env } from './config/env';
import { logger } from './config/logger';
import { startScheduler } from './jobs/scheduler';
import { runMigrations } from './migrations';
import { createSocketServer } from './sockets';
import { usageService } from './platform/usageService';
import { startWebhookBridge } from './modules/integrations/webhooks';

async function main(): Promise<void> {
  // Listen at once: some hosts (Hostinger) restart an app that has not called listen() within
  // a few seconds. Until the database and migrations are ready, requests get a short 503.
  let app: ReturnType<typeof createApp> | null = null;
  const httpServer = createServer((req, res) => {
    if (app) return void app(req, res);
    res.writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': '5' });
    res.end(JSON.stringify({ success: false, code: 'STARTING', message: 'The service is starting, try again in a few seconds' }));
  });
  await new Promise<void>((resolve) => httpServer.listen(env.PORT, resolve));
  logger.info({ port: env.PORT }, 'Port open, starting up');

  await connectDatabase();
  // Idempotent data migrations (e.g. default branch + branch backfill) before serving requests.
  await runMigrations();

  app = createApp();
  startWebhookBridge();
  const io = createSocketServer(httpServer);

  const stopJobs = env.JOBS_ENABLED ? startScheduler() : () => undefined;
  if (!env.JOBS_ENABLED && !env.CRON_SECRET) logger.warn('Background jobs are off: set JOBS_ENABLED=true, or CRON_SECRET and a cron calling POST /api/internal/jobs');
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'API listening');

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');
    const force = setTimeout(() => process.exit(1), 15_000);
    force.unref();
    stopJobs();
    io.close();
    httpServer.close(async () => {
      await usageService.flush().catch(() => undefined);
      usageService.stop();
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => logger.error({ err }, 'Unhandled promise rejection'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start API');
  process.exit(1);
});
