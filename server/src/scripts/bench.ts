/**
 * Per-endpoint latency micro-benchmark (audit, Dec 2026). Starts the compiled API against an in-memory
 * MongoDB, signs up one tenant with some data, then times each endpoint sequentially (pure service time)
 * and at a fixed concurrency (throughput).  Run after `npm run build`:  npx tsx src/scripts/bench.ts
 */
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const PORT = 4950;
const base = `http://127.0.0.1:${PORT}/api`;

async function main() {
  const { MongoMemoryReplSet } = await import('mongodb-memory-server');
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const env = { ...process.env, MONGO_URI: repl.getUri('recrm_bench'), PORT: String(PORT), NODE_ENV: 'development', LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn', RATE_LIMIT_ENABLED: 'false', JOBS_ENABLED: 'false', JWT_SECRET: 'bench-access-secret-0123456789-abcdefghijkl', JWT_REFRESH_SECRET: 'bench-refresh-secret-0123456789-abcdefghijk', CORS_ORIGINS: 'http://localhost:5173' };
  const child = spawn(process.execPath, [join(__dirname, '../../dist/server.js')], { env, stdio: ['ignore', 'inherit', 'inherit'] });
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(`${base}/health`)).ok) break; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  const j = async (method: string, path: string, token?: string, body?: unknown) => {
    const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'X-Client-Type': 'mobile', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: (await r.json().catch(() => ({}))) as { data?: { accessToken?: string } } };
  };
  let t = performance.now();
  const reg = await j('POST', '/auth/register', undefined, { fullName: 'Bench Owner', email: `bench_${Date.now()}@example.com`, password: 'Bench12345', businessName: 'Bench Agency', mobileNumber: '03001234567' });
  console.log(`register: ${(performance.now() - t).toFixed(0)} ms (${reg.status})`);
  const token = reg.json.data!.accessToken!;
  t = performance.now();
  for (let i = 0; i < 30; i++) await j('POST', '/clients', token, { fullName: `Client ${i}`, mobileNumber: `0300${String(1000000 + i)}`, purchaseOrRental: 'PURCHASE' });
  console.log(`create client: ${((performance.now() - t) / 30).toFixed(1)} ms avg`);

  const routes: [string, string?][] = [['/health'], ['/auth/me', token], ['/clients', token], ['/properties', token], ['/dashboard', token], ['/tasks', token]];
  for (const [p, tok] of routes) {
    const n = 100;
    const ms: number[] = [];
    for (let i = 0; i < n; i++) { const s = performance.now(); await j('GET', p, tok); ms.push(performance.now() - s); }
    ms.sort((a, b) => a - b);
    const c = 20, per = 25;
    const s2 = performance.now();
    await Promise.all(Array.from({ length: c }, async () => { for (let i = 0; i < per; i++) await j('GET', p, tok); }));
    const rps = (c * per) / ((performance.now() - s2) / 1000);
    console.log(`${p.padEnd(12)} sequential p50 ${ms[n / 2].toFixed(1)} ms p95 ${ms[Math.floor(n * 0.95)].toFixed(1)} ms | c=20 ${rps.toFixed(0)} req/s`);
  }
  child.kill();
  await repl.stop();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
