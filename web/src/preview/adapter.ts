import { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { PREVIEW_RELEASE } from './config';

type Fixtures = Record<string, unknown> & { __recordedAt: string };
let loaded: Promise<Fixtures> | null = null;
// Loaded as text so the type checker does not have to infer a type for the whole file.
const fixtures = () => (loaded ??= import('./fixtures.json?raw').then((m) => JSON.parse(m.default) as Fixtures));

const SIGNED_IN = 'stateown.preview.signedIn';
export const previewSession = {
  active: () => sessionStorage.getItem(SIGNED_IN) === '1',
  set: (on: boolean) => (on ? sessionStorage.setItem(SIGNED_IN, '1') : sessionStorage.removeItem(SIGNED_IN)),
};

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
/** Moves every recorded timestamp forward so "today", "overdue" and "this week" stay true on any day. */
function shift<T>(value: T, ms: number): T {
  if (typeof value === 'string') return (ISO.test(value) ? new Date(Date.parse(value) + ms).toISOString() : value) as T;
  if (Array.isArray(value)) return value.map((v) => shift(v, ms)) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shift(v, ms)])) as T;
  return value;
}

const OBJECT_ID = /[0-9a-f]{24}/g;
function pathOf(config: InternalAxiosRequestConfig): { path: string; key: string } {
  const url = new URL((config.url ?? '').replace(/^\/api/, ''), 'http://x');
  const params = new URLSearchParams(url.search);
  for (const [k, v] of Object.entries(config.params ?? {})) if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  const qs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
  return { path: url.pathname, key: qs ? `${url.pathname}?${qs}` : url.pathname };
}

function find(all: Fixtures, method: string, path: string, key: string): unknown {
  const exact = all[`${method} ${key}`] ?? all[`${method} ${path}`];
  if (exact) return exact;
  // Same endpoint with other filters: the recording whose filters match best. Date filters match
  // whenever both have them (the dates themselves moved with the calendar).
  const want = new URLSearchParams(key.split('?')[1] ?? '');
  let best: string | undefined;
  let bestScore = -Infinity;
  for (const k of Object.keys(all)) {
    if (!k.startsWith(`${method} ${path}?`)) continue;
    const have = new URLSearchParams(k.split('?')[1]);
    let score = 0;
    for (const name of new Set([...want.keys(), ...have.keys()])) {
      const a = want.get(name), b = have.get(name);
      if (a === null || b === null) score -= 1;
      else if (a === b) score += 2;
      else if (ISO.test(a) && ISO.test(b)) score += 1;
      else score -= 2;
    }
    if (score > bestScore) [best, bestScore] = [k, score];
  }
  if (best) return all[best];
  // A record that was not opened while recording: use another record of the same kind.
  const shape = path.replace(OBJECT_ID, ':id');
  if (shape !== path) {
    const like = Object.keys(all).find((k) => k.replace(OBJECT_ID, ':id').replace(/\?.*/, '') === `${method} ${shape}`);
    if (like) return all[like];
  }
  return undefined;
}

function reply(config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse {
  return { data, status, statusText: String(status), headers: new AxiosHeaders({ 'content-type': 'application/json' }), config, request: {} };
}

function fail(config: InternalAxiosRequestConfig, status: number, code: string, message: string): never {
  const response = reply(config, status, { success: false, code, message });
  throw new AxiosError(message, String(status), config, {}, response);
}

/** Serves the app's API calls from the recorded sample data; nothing is sent anywhere. */
export const previewAdapter: AxiosAdapter = async (config) => {
  const all = await fixtures();
  const method = (config.method ?? 'get').toUpperCase();
  const { path, key } = pathOf(config);
  // Whole calendar days (Pakistan time) since recording, so times of day stay as recorded.
  const day = (t: number) => Math.floor((t + 5 * 3_600_000) / 86_400_000);
  const ms = (day(Date.now()) - day(Date.parse(all.__recordedAt))) * 86_400_000;
  await new Promise((r) => setTimeout(r, 120)); // feels like a real network, keeps loaders visible briefly

  if (method === 'POST' && path === '/auth/login') {
    previewSession.set(true);
    return reply(config, 200, shift({ ...(all['POST /auth/login'] as object), data: { ...(all['POST /auth/login'] as { data: object }).data, accessToken: 'preview' } }, ms));
  }
  if (method === 'POST' && (path === '/auth/logout' || path === '/auth/logout-all')) {
    previewSession.set(false);
    return reply(config, 200, { success: true, data: null });
  }
  if (method === 'PATCH' && path === '/auth/me') {
    // Language/theme choice: kept on this device only.
    const me = (all['GET /auth/me'] as { data: { user: object } }).data.user;
    return reply(config, 200, { success: true, data: { ...me, ...(typeof config.data === 'string' ? JSON.parse(config.data) : config.data) } });
  }
  if (method !== 'GET') {
    fail(config, 403, 'PREVIEW_READ_ONLY', `This is preview release ${PREVIEW_RELEASE} with sample data, so changes are not saved. Saving is switched on in release 3.`);
  }
  const found = find(all, method, path, key);
  if (found === undefined) fail(config, 404, 'NOT_FOUND', 'Not part of this preview release.');
  return reply(config, 200, shift(found, ms));
};
