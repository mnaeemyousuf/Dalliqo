import type { NextFunction, Request, Response } from 'express';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import mongoose from 'mongoose';

/**
 * Lightweight in-process metrics for the platform's System screen and the /health/ready probe:
 * request counts and latency per minute (last 60 minutes), 5xx errors, event-loop delay, memory,
 * database pool state. Per instance: with several instances each reports its own numbers (behind a
 * load balancer, scrape every instance or use the host's metrics).
 */
interface Minute {
  minute: number;
  count: number;
  errors: number;
  clientErrors: number;
  totalMs: number;
  buckets: number[];
}

const BOUNDS = [25, 50, 100, 250, 500, 1000, 2500, Infinity];
const minutes: Minute[] = [];
const loop = monitorEventLoopDelay({ resolution: 20 });
loop.enable();
const started = Date.now();

function current(): Minute {
  const m = Math.floor(Date.now() / 60_000);
  let last = minutes[minutes.length - 1];
  if (!last || last.minute !== m) {
    last = { minute: m, count: 0, errors: 0, clientErrors: 0, totalMs: 0, buckets: BOUNDS.map(() => 0) };
    minutes.push(last);
    while (minutes.length > 60) minutes.shift();
  }
  return last;
}

function percentile(buckets: number[], p: number): number | null {
  const total = buckets.reduce((s, n) => s + n, 0);
  if (!total) return null;
  let seen = 0;
  for (let i = 0; i < buckets.length; i++) {
    seen += buckets[i];
    if (seen / total >= p) return BOUNDS[i] === Infinity ? 5000 : BOUNDS[i];
  }
  return null;
}

export const metrics = {
  middleware(req: Request, res: Response, next: NextFunction) {
    if (!req.path.startsWith('/api')) return next();
    const t0 = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      const m = current();
      m.count++;
      m.totalMs += ms;
      if (res.statusCode >= 500) m.errors++;
      else if (res.statusCode >= 400) m.clientErrors++;
      m.buckets[BOUNDS.findIndex((b) => ms <= b)]++;
    });
    next();
  },

  snapshot() {
    current();
    const last5 = minutes.slice(-5);
    const sum = (k: 'count' | 'errors' | 'clientErrors' | 'totalMs', rows = minutes) => rows.reduce((s, m) => s + m[k], 0);
    const buckets = BOUNDS.map((_, i) => last5.reduce((s, m) => s + m.buckets[i], 0));
    const mem = process.memoryUsage();
    const pool = (mongoose.connection.getClient() as unknown as { topology?: { s?: { servers?: Map<string, { pool?: { totalConnectionCount?: number; availableConnectionCount?: number } }> } } })?.topology?.s?.servers;
    let connections: number | null = null;
    if (pool) for (const s of pool.values()) connections = (connections ?? 0) + (s.pool?.totalConnectionCount ?? 0);
    return {
      uptimeSeconds: Math.round((Date.now() - started) / 1000),
      requests: {
        lastHour: sum('count'),
        last5Minutes: sum('count', last5),
        perMinute: minutes.map((m) => ({ at: new Date(m.minute * 60_000).toISOString(), count: m.count, errors: m.errors })),
        serverErrorsLastHour: sum('errors'),
        clientErrorsLastHour: sum('clientErrors'),
        avgMsLast5Minutes: sum('count', last5) ? Math.round(sum('totalMs', last5) / sum('count', last5)) : null,
        p95MsLast5Minutes: percentile(buckets, 0.95),
        p99MsLast5Minutes: percentile(buckets, 0.99),
      },
      eventLoopDelayMs: { mean: Math.round(loop.mean / 1e6), p99: Math.round(loop.percentile(99) / 1e6), max: Math.round(loop.max / 1e6) },
      memoryMb: { rss: Math.round(mem.rss / 1_048_576), heapUsed: Math.round(mem.heapUsed / 1_048_576), heapTotal: Math.round(mem.heapTotal / 1_048_576) },
      databaseConnections: connections,
      node: process.version,
      pid: process.pid,
    };
  },
};
