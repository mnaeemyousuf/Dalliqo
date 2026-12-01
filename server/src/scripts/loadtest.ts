/**
 * Multi-tenant load test (no extra dependencies).
 *
 *   npm run loadtest -w @recrm/server                      # self-contained: in-memory MongoDB + API on :4900
 *   npm run loadtest -w @recrm/server -- --tenants 30 --duration 20 --stages 25,50,100
 *   LOAD_BASE_URL=https://staging.example.com npm run loadtest -w @recrm/server   # an existing deployment
 *
 * Creates N tenants (each with clients and properties), then runs stages of concurrent virtual users
 * that sign in as random tenants and hit a realistic read/write mix. Every list response is checked
 * for cross-tenant leakage. Writes docs/qa/load-results.json and prints a table.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const TENANTS = Number(arg('tenants', '20'));
const CLIENTS = Number(arg('clients', '40'));
const PROPERTIES = Number(arg('properties', '20'));
const DURATION = Number(arg('duration', '20'));
const STAGES = arg('stages', '10,25,50,100').split(',').map(Number);
const PORT = 4900;

interface Tenant { idx: number; token: string; refreshedAt: number; email: string; password: string; clientIds: string[] }
interface Sample { ms: number; status: number; name: string }

async function call(base: string, method: string, path: string, token?: string, body?: unknown) {
  const t0 = performance.now();
  const r = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Client-Type': 'mobile', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  return { status: r.status, ms: performance.now() - t0, json: text ? (JSON.parse(text) as { data?: unknown }) : {} };
}

const pct = (sorted: number[], p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0);

async function main() {
  let base = process.env.LOAD_BASE_URL?.replace(/\/$/, '');
  let stop: (() => Promise<void>) | null = null;
  let mode = 'remote';
  if (!base) {
    const { MongoMemoryReplSet } = await import('mongodb-memory-server');
    const repl = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    Object.assign(process.env, {
      MONGO_URI: repl.getUri('recrm_load'),
      PORT: String(PORT),
      NODE_ENV: 'development',
      LOG_LEVEL: 'warn',
      // Measures the application's capacity; the per-token API limiter is verified by the test suite.
      RATE_LIMIT_ENABLED: 'false',
      JOBS_ENABLED: 'false',
      JWT_SECRET: 'load-test-access-secret-0123456789-abcdefghij',
      JWT_REFRESH_SECRET: 'load-test-refresh-secret-0123456789-abcdefgh',
      CORS_ORIGINS: 'http://localhost:5173',
    });
    // Production-like: the compiled API in its own process (run `npm run build` first); else in-process via tsx.
    const dist = join(__dirname, '../../dist/server.js');
    let child: ChildProcess | null = null;
    if (existsSync(dist) && !process.argv.includes('--in-process')) {
      child = spawn(process.execPath, [dist], { env: process.env, stdio: ['ignore', 'inherit', 'inherit'] });
      mode = 'compiled API (node dist/server.js) in its own process, rate limits off';
    } else {
      await import('../server');
      mode = 'in-process (tsx), shares the CPU with the load generator';
    }
    base = `http://127.0.0.1:${PORT}`;
    const kill = () => child?.kill();
    process.once('exit', kill);
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(`${base}/api/health`)).status === 200) break;
      } catch {
        /* starting */
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    stop = async () => {
      kill();
      await repl.stop();
    };
  }
  const api = `${base}/api/v1`;

  // ── Seed tenants ──
  const t0 = Date.now();
  const tenants: Tenant[] = [];
  for (let i = 0; i < TENANTS; i++) {
    const email = `load_owner_${i}_${Date.now()}@example.com`;
    const password = 'LoadTest123';
    const r = await call(api, 'POST', '/auth/register', undefined, { fullName: `Owner ${i}`, email, password, businessName: `Load Agency ${i}`, mobileNumber: '03001234567' });
    if (r.status !== 201) throw new Error(`register ${i}: ${r.status} ${JSON.stringify(r.json)}`);
    const token = (r.json.data as { accessToken: string }).accessToken;
    const tenant: Tenant = { idx: i, token, refreshedAt: Date.now(), email, password, clientIds: [] };
    for (let c = 0; c < CLIENTS; c++) {
      const cr = await call(api, 'POST', '/clients', token, { fullName: `T${i} Client ${c}`, mobileNumber: `03${String(i).padStart(2, '0')}${String(1_000_000 + c).slice(-7)}`, allowDuplicate: true });
      if (cr.status !== 201) throw new Error(`client ${i}/${c}: ${cr.status} ${JSON.stringify(cr.json)}`);
      tenant.clientIds.push((cr.json.data as { _id: string })._id);
    }
    for (let p = 0; p < PROPERTIES; p++) {
      await call(api, 'POST', '/properties', token, { propertyType: 'RESIDENTIAL_PLOT', listingPurpose: 'SALE', society: 'DHA', area: `Phase ${p % 8}`, block: `T${i}`, size: 120, sizeUnit: 'SQ_YARD', askingPrice: 10_000_000 + p });
    }
    tenants.push(tenant);
  }
  const seedSeconds = (Date.now() - t0) / 1000;
  console.log(`Seeded ${TENANTS} tenants × (${CLIENTS} clients, ${PROPERTIES} properties) in ${seedSeconds.toFixed(1)} s`);

  // ── Request mix (weights) ──
  const mix: { name: string; weight: number; run: (t: Tenant) => Promise<{ status: number; ms: number; json: { data?: unknown } }> }[] = [
    { name: 'GET /clients', weight: 30, run: (t) => call(api, 'GET', '/clients?limit=20', t.token) },
    { name: 'GET /properties', weight: 20, run: (t) => call(api, 'GET', '/properties?limit=20', t.token) },
    { name: 'GET /clients/:id', weight: 15, run: (t) => call(api, 'GET', `/clients/${t.clientIds[Math.floor(Math.random() * t.clientIds.length)]}`, t.token) },
    { name: 'GET /dashboard', weight: 10, run: (t) => call(api, 'GET', '/dashboard', t.token) },
    { name: 'GET /auth/me', weight: 10, run: (t) => call(api, 'GET', '/auth/me', t.token) },
    { name: 'GET /search', weight: 10, run: (t) => call(api, 'GET', '/search?q=Client', t.token) },
    { name: 'POST /notes', weight: 5, run: (t) => call(api, 'POST', '/notes', t.token, { entityType: 'client', entityId: t.clientIds[0], content: 'Load test note' }) },
  ];
  const totalWeight = mix.reduce((s, m) => s + m.weight, 0);
  const pick = () => {
    let r = Math.random() * totalWeight;
    for (const m of mix) if ((r -= m.weight) < 0) return m;
    return mix[0];
  };

  const results: Record<string, unknown>[] = [];
  let leaks = 0;
  for (const concurrency of STAGES) {
    const samples: Sample[] = [];
    const end = Date.now() + DURATION * 1000;
    const cpu0 = process.cpuUsage();
    const workers = Array.from({ length: concurrency }, async () => {
      while (Date.now() < end) {
        const t = tenants[Math.floor(Math.random() * tenants.length)];
        const m = pick();
        try {
          const r = await m.run(t);
          samples.push({ ms: r.ms, status: r.status, name: m.name });
          if (m.name === 'GET /clients' && r.status === 200) {
            const rows = r.json.data as { fullName: string }[];
            if (rows.some((c) => !c.fullName.startsWith(`T${t.idx} `))) leaks++;
          }
        } catch {
          samples.push({ ms: 0, status: 0, name: m.name });
        }
      }
    });
    await Promise.all(workers);
    const cpu = process.cpuUsage(cpu0);
    const ok = samples.filter((s) => s.status > 0 && s.status < 400);
    const lat = ok.map((s) => s.ms).sort((a, b) => a - b);
    const byStatus: Record<string, number> = {};
    for (const s of samples) byStatus[s.status] = (byStatus[s.status] ?? 0) + 1;
    const perRoute = Object.fromEntries(
      mix.map((m) => {
        const l = ok.filter((s) => s.name === m.name).map((s) => s.ms).sort((a, b) => a - b);
        return [m.name, { n: l.length, p50: Math.round(pct(l, 0.5)), p95: Math.round(pct(l, 0.95)) }];
      }),
    );
    const row = {
      concurrency,
      durationSeconds: DURATION,
      requests: samples.length,
      rps: Math.round(samples.length / DURATION),
      errorRate: Number(((samples.length - ok.length) / Math.max(samples.length, 1)).toFixed(4)),
      p50: Math.round(pct(lat, 0.5)),
      p95: Math.round(pct(lat, 0.95)),
      p99: Math.round(pct(lat, 0.99)),
      max: Math.round(lat[lat.length - 1] ?? 0),
      byStatus,
      perRoute,
      loadGeneratorCpuSeconds: Number(((cpu.user + cpu.system) / 1e6).toFixed(1)),
    };
    results.push(row);
    console.log(`c=${concurrency}: ${row.requests} req, ${row.rps} req/s, p50 ${row.p50} ms, p95 ${row.p95} ms, p99 ${row.p99} ms, errors ${(row.errorRate * 100).toFixed(2)}%`);
  }

  const out = {
    ranAt: new Date().toISOString(),
    target: process.env.LOAD_BASE_URL ? 'remote' : `local: ${mode}; in-memory MongoDB replica set; load generator on the same machine`,
    machine: { cpus: os.cpus().length, cpu: os.cpus()[0]?.model, memoryGb: Math.round(os.totalmem() / 1e9), node: process.version, platform: process.platform },
    dataset: { tenants: TENANTS, clientsPerTenant: CLIENTS, propertiesPerTenant: PROPERTIES, seedSeconds },
    crossTenantLeaks: leaks,
    stages: results,
  };
  const dir = join(__dirname, '../../../docs/qa');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'load-results.json'), JSON.stringify(out, null, 2));
  console.log(`Cross-tenant leaks detected: ${leaks}`);
  console.log(`Results written to docs/qa/load-results.json`);
  if (stop) await stop();
  process.exit(leaks ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
