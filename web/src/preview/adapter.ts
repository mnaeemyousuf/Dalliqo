import { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { toast } from '@/store/toast';
import { CLIENT_EMAIL, PREVIEW_RELEASE, personaFor, type PersonaKey } from './config';
import links from './fixtures/links.json';

type Fixtures = Record<string, unknown> & { __recordedAt: string };
// Each persona's data is its own chunk, fetched on first use. Loaded as text so the type checker
// does not have to infer a type for the whole file.
const files = import.meta.glob<string>('./fixtures/*.json', { query: '?raw', import: 'default' });
const cache = new Map<string, Promise<Fixtures>>();
function fixtures(name: string): Promise<Fixtures> {
  if (!cache.has(name)) cache.set(name, (files[`./fixtures/${name}.json`]?.() ?? Promise.resolve('{"__recordedAt":"1970-01-01T00:00:00Z"}')).then((t) => JSON.parse(t) as Fixtures));
  return cache.get(name)!;
}

const SESSION = 'stateown.preview.persona';
export const previewSession = {
  persona: (): PersonaKey | null => sessionStorage.getItem(SESSION) as PersonaKey | null,
  set: (p: PersonaKey | null) => (p ? sessionStorage.setItem(SESSION, p) : sessionStorage.removeItem(SESSION)),
};

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
/** Moves every recorded timestamp forward so "today", "overdue" and "this week" stay true on any day. */
function shift<T>(value: T, ms: number): T {
  if (!ms) return value;
  if (typeof value === 'string') return (ISO.test(value) ? new Date(Date.parse(value) + ms).toISOString() : value) as T;
  if (Array.isArray(value)) return value.map((v) => shift(v, ms)) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shift(v, ms)])) as T;
  return value;
}
/** Whole calendar days (Pakistan time) since recording, so times of day stay as recorded. */
const dayShift = (recordedAt: string) => {
  const day = (t: number) => Math.floor((t + 5 * 3_600_000) / 86_400_000);
  return (day(Date.now()) - day(Date.parse(recordedAt))) * 86_400_000;
};

const OBJECT_ID = /[0-9a-f]{24}/g;
function pathOf(config: InternalAxiosRequestConfig): { path: string; key: string } {
  const raw = `${config.baseURL ?? ''}${config.url ?? ''}`.replace(/^https?:\/\/[^/]+/, '').replace(/^\/api/, '');
  const url = new URL(raw, 'http://x');
  const params = new URLSearchParams(url.search);
  for (const [k, v] of Object.entries(config.params ?? {})) if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  const qs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
  let path = url.pathname;
  // Any portal link opens the recorded portal of its kind.
  const portal = path.match(/^\/public\/(portal|partner)\/([^/]+)(.*)$/);
  if (portal && portal[2] !== links.clientPortal && portal[2] !== links.ownerPortal && portal[2] !== links.partnerPortal) {
    path = `/public/${portal[1]}/${portal[1] === 'partner' ? links.partnerPortal : links.clientPortal}${portal[3]}`;
  }
  return { path, key: qs ? `${path}?${qs}` : path };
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
  // A record that was not opened while recording: another record of the same kind.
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
  throw new AxiosError(message, String(status), config, {}, reply(config, status, { success: false, code, message }));
}

let lastNotice = 0;
function previewNotice() {
  if (Date.now() - lastNotice < 4000) return;
  lastNotice = Date.now();
  toast.info('Preview: not saved', `Release ${PREVIEW_RELEASE} shows the screens with sample data. Saving is switched on in release 3.`);
}
const fakeId = () => Array.from({ length: 24 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');

/** Serves the app's API calls from the recorded sample data; nothing is sent anywhere. */
export const previewAdapter: AxiosAdapter = async (config) => {
  const method = (config.method ?? 'get').toUpperCase();
  const { path, key } = pathOf(config);
  const body = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : (config.data ?? {});
  await new Promise((r) => setTimeout(r, 120)); // feels like a real network, keeps loaders visible briefly

  if (method === 'POST' && path === '/auth/login') {
    const email = String(body.email ?? '');
    if (email.toLowerCase() === CLIENT_EMAIL) fail(config, 401, 'INVALID_CREDENTIALS', 'Client accounts sign in on the property marketplace (Explore).');
    const persona = personaFor(email) ?? 'owner';
    const all = await fixtures(persona);
    const login = all['POST /auth/login'] as { data: object };
    previewSession.set(persona);
    return reply(config, 200, shift({ ...login, data: { ...login.data, accessToken: `preview-${persona}` } }, dayShift(all.__recordedAt)));
  }
  if (method === 'POST' && (path === '/auth/logout' || path === '/auth/logout-all')) {
    previewSession.set(null);
    return reply(config, 200, { success: true, data: null });
  }

  const isPublic = path.startsWith('/public/');
  if (method !== 'GET') {
    // Forms behave as if they worked (dialogs close, steps move on); nothing is stored.
    if (!isPublic) previewNotice();
    if (method === 'DELETE') return reply(config, 200, { success: true, data: null });
    const id = path.match(OBJECT_ID)?.at(-1) ?? fakeId();
    return reply(config, isPublic ? 201 : 200, { success: true, data: { ...body, _id: id, id }, message: isPublic ? 'Thank you — we will contact you shortly' : 'Saved' });
  }

  const persona = previewSession.persona() ?? 'owner';
  const sources = isPublic ? ['public'] : persona === 'owner' ? ['owner'] : [persona, 'owner'];
  for (const name of sources) {
    const all = await fixtures(name);
    const found = find(all, method, path, key);
    if (found !== undefined) return reply(config, 200, shift(found, dayShift(all.__recordedAt)));
  }
  fail(config, 404, 'NOT_FOUND', 'Not part of this preview release.');
};
