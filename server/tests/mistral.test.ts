import request from 'supertest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { AiUsage } from '../src/models/AiUsage';
import { useMistralFetch, useMistralKey, type MistralFetch } from '../src/services/ai/providers/mistral';
import { createClient, createProperty } from './support/crm';
import { addActiveMember, bearer, registerOwner } from './support/helpers';

const app = createApp();

interface Sent { url: string; headers: Record<string, string>; body: Record<string, unknown> }

function fakeMistral(replies: unknown[]) {
  const sent: Sent[] = [];
  const f: MistralFetch = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const r = replies.shift() as { status?: number; body?: unknown } | undefined;
    if (!r) throw new Error('no scripted reply');
    const status = r.status ?? 200;
    return { ok: status < 400, status, json: async () => r.body, text: async () => JSON.stringify(r.body ?? {}) };
  };
  return { f, sent };
}
const answer = (content: string, toolCalls?: unknown[]) => ({
  body: { model: 'mistral-large-2512', choices: [{ message: { role: 'assistant', content, tool_calls: toolCalls }, finish_reason: toolCalls ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 90, completion_tokens: 30 } },
});

describe('Mistral provider', () => {
  let prev: string;
  beforeEach(() => {
    prev = env.AI_PROVIDER;
    (env as { AI_PROVIDER: string }).AI_PROVIDER = 'mistral';
    useMistralKey('test-mistral-key');
  });
  afterEach(() => {
    (env as { AI_PROVIDER: string }).AI_PROVIDER = prev;
    useMistralFetch(null);
    useMistralKey(undefined);
  });

  it('runs the assistant through Mistral function calling with only permitted tools, and meters usage', async () => {
    const owner = await registerOwner(app);
    await createClient(app, owner, { fullName: 'Hamza Riaz', mobileNumber: '03451234567' });
    const viewer = await addActiveMember(app, owner, { permissions: ['clients:read'] });
    const { f, sent } = fakeMistral([
      answer('', [{ id: 'call_1', type: 'function', function: { name: 'search_clients', arguments: JSON.stringify({ query: 'Hamza', temperature: null }) } }]),
      // The model also tries a tool this member may not use: the app refuses it.
      answer('', [{ id: 'call_2', type: 'function', function: { name: 'collections', arguments: '{}' } }]),
      answer('Hamza Riaz is in your clients.'),
    ]);
    useMistralFetch(f);
    const r = (await request(app).post('/api/ai/assistant').set(bearer(viewer.accessToken)).send({ messages: [{ role: 'user', content: 'Who is Hamza?' }] }).expect(200)).body.data;
    expect(r.answer).toBe('Hamza Riaz is in your clients.');

    expect(sent[0].url).toBe('https://api.mistral.ai/v1/chat/completions');
    expect(sent[0].headers.Authorization).toBe('Bearer test-mistral-key');
    expect(sent[0].body.model).toBe(env.MISTRAL_MODEL);
    const tools = (sent[0].body.tools as { function: { name: string } }[]).map((t) => t.function.name);
    expect(tools).toEqual(['search_clients', 'get_client', 'my_tasks', 'propose_task', 'pending_approvals', 'propose_approval_request']);
    const toolMsg = (sent[1].body.messages as { role: string; tool_call_id?: string; content: string }[]).at(-1)!;
    expect(toolMsg).toMatchObject({ role: 'tool', tool_call_id: 'call_1' });
    expect(toolMsg.content).toContain('Hamza Riaz');
    const refused = (sent[2].body.messages as { role: string; content: string }[]).at(-1)!;
    expect(refused.content).toMatch(/^ERROR/);
    expect(await AiUsage.countDocuments({ businessId: owner.businessId, model: 'mistral-large-2512' })).toBe(3);
  });

  it('uses JSON-schema structured output for features and maps auth errors', async () => {
    const owner = await registerOwner(app);
    const p = await createProperty(app, owner);
    const { f, sent } = fakeMistral([
      { body: { model: 'mistral-large-2512', choices: [{ message: { role: 'assistant', content: JSON.stringify({ headline: 'Corner plot in Gulshan', description: 'A 120 sq yd plot.' }) }, finish_reason: 'stop' }], usage: { prompt_tokens: 50, completion_tokens: 20 } } },
      { status: 401, body: { message: 'Unauthorized' } },
    ]);
    useMistralFetch(f);
    const d = (await request(app).post(`/api/ai/properties/${p._id}/description`).set(bearer(owner.accessToken)).send({ language: 'en' }).expect(200)).body.data;
    expect(d).toMatchObject({ source: 'ai', headline: 'Corner plot in Gulshan' });
    expect((sent[0].body.response_format as { type: string; json_schema: { strict: boolean } }).type).toBe('json_schema');
    const bad = await request(app).post(`/api/ai/properties/${p._id}/description`).set(bearer(owner.accessToken)).send({ language: 'en' });
    expect(bad.status).toBe(503);
    expect(bad.body.code).toBe('INTEGRATION_NOT_CONFIGURED');
    const status = (await request(app).get('/api/ai/status').set(bearer(owner.accessToken)).expect(200)).body.data;
    expect(status).toMatchObject({ configured: true, provider: 'mistral', model: env.MISTRAL_MODEL });
  });
});
