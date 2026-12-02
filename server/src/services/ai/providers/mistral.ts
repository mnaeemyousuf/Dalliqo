import { ERROR_CODES } from '@recrm/shared';
import { env } from '../../../config/env';
import { logger } from '../../../config/logger';
import { AppError } from '../../../utils/AppError';
import type { AiProvider, ReportCall } from './types';

/**
 * Mistral chat completions (https://docs.mistral.ai/api/endpoint/chat): function calling with
 * `tools`, structured output with `response_format: { type: 'json_schema' }`. Plain HTTPS (fetch) so
 * no SDK is needed; the key stays on the server. Usage is metered through `report` like every provider.
 */

interface ToolCall { id: string; type?: 'function'; function: { name: string; arguments: string | Record<string, unknown> } }
interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
}
interface ChatResponse {
  model?: string;
  choices: { message: ChatMessage; finish_reason: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export type MistralFetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

let fetcher: MistralFetch | null = null;
/** Tests only: replace the HTTP call (null = real fetch). */
export function useMistralFetch(f: MistralFetch | null) {
  fetcher = f;
}
let keyOverride: string | null | undefined;
/** Tests only: pretend a key is (or is not) configured. */
export function useMistralKey(k: string | null | undefined) {
  keyOverride = k;
}
const apiKey = () => (keyOverride !== undefined ? keyOverride : env.MISTRAL_API_KEY ?? null);

async function chat(body: Record<string, unknown>, report: ReportCall): Promise<ChatResponse> {
  const key = apiKey();
  if (!key) throw new AppError(503, ERROR_CODES.INTEGRATION_NOT_CONFIGURED, 'AI is not set up on this server yet. Ask your administrator to add a Mistral API key.');
  const model = env.MISTRAL_MODEL;
  const doFetch = fetcher ?? (fetch as unknown as MistralFetch);
  let res: Awaited<ReturnType<MistralFetch>>;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await doFetch(`${env.MISTRAL_BASE_URL.replace(/\/$/, '')}/v1/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ model, ...body }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (err) {
      if (attempt < 2) continue;
      await report({ model, inputTokens: 0, outputTokens: 0, outcome: 'ERROR' });
      logger.warn({ err: (err as Error).message }, 'Mistral request failed');
      throw new AppError(502, ERROR_CODES.AI_UNAVAILABLE, 'The AI service is not responding right now. Please try again.');
    }
    // Retry transient overload / server errors with a short backoff.
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      continue;
    }
    break;
  }
  if (!res.ok) {
    await report({ model, inputTokens: 0, outputTokens: 0, outcome: 'ERROR' });
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    if (res.status === 429) throw new AppError(429, ERROR_CODES.AI_UNAVAILABLE, 'The AI service is busy. Please try again in a minute.');
    if (res.status === 401 || res.status === 403) {
      logger.error({ status: res.status }, 'Mistral credentials rejected');
      throw new AppError(503, ERROR_CODES.INTEGRATION_NOT_CONFIGURED, 'The AI service rejected this server’s credentials. Ask your administrator to check the API key.');
    }
    logger.warn({ status: res.status, detail }, 'Mistral API error');
    throw new AppError(502, ERROR_CODES.AI_UNAVAILABLE, 'The AI service could not handle this request.');
  }
  const data = (await res.json()) as ChatResponse;
  await report({ model: data.model ?? model, inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0, outcome: 'OK' });
  if (!data.choices?.length) throw new AppError(502, ERROR_CODES.AI_UNAVAILABLE, 'The AI returned no answer. Please try again.');
  return data;
}

const argsOf = (c: ToolCall): Record<string, unknown> => {
  const a = c.function.arguments;
  if (a && typeof a === 'object') return a;
  try {
    return a ? (JSON.parse(a) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export const mistralProvider: AiProvider = {
  name: 'mistral',
  configured: () => !!apiKey(),
  model: () => env.MISTRAL_MODEL,

  async generateJson<T>(req: Parameters<AiProvider['generateJson']>[0], report: ReportCall): Promise<T> {
    const res = await chat(
      {
        max_tokens: req.maxTokens,
        temperature: 0.2,
        response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: req.schema, strict: true } },
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.prompt },
        ],
      },
      report,
    );
    try {
      return JSON.parse(res.choices[0].message.content ?? '') as T;
    } catch {
      throw new AppError(502, ERROR_CODES.AI_UNAVAILABLE, 'The AI returned an unreadable answer. Please try again.');
    }
  },

  async runTools(req, report) {
    const tools = req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } }));
    const messages: ChatMessage[] = [
      { role: 'system', content: `${req.system}\n\n${req.context}` },
      ...req.history.map((m) => ({ role: m.role, content: m.content })),
    ];
    for (let step = 0; step < req.maxSteps; step++) {
      const res = await chat({ max_tokens: req.maxTokens, temperature: 0.3, tools, tool_choice: 'auto', messages }, report);
      const msg = res.choices[0].message;
      const calls = msg.tool_calls ?? [];
      if (!calls.length) return { text: (msg.content ?? '').trim(), exhausted: false };
      messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: calls });
      // Every tool goes through the app's own permission checks (req.runTool); the model never touches data directly.
      for (const c of calls) {
        const r = await req.runTool(c.function.name, argsOf(c));
        messages.push({ role: 'tool', name: c.function.name, tool_call_id: c.id, content: r.isError ? `ERROR: ${r.content}` : r.content });
      }
    }
    return { text: '', exhausted: true };
  },
};
