# AI architecture — Stateown Assistant

## 1. Principles

1. **The assistant is a user of the API, never a back door.** Every tool runs a normal service call with the signed-in
   member's auth context, so tenant isolation, branch scope, record scope and field rules apply as they do in the UI.
2. **No silent writes.** Tools either read, or *propose* (follow-up, note, task, approval request). Proposals appear
   in the chat with a Confirm button; only the user's confirmation calls the write endpoint. The assistant can never
   approve, pay, book, sign or delete.
3. **Grounded numbers.** Answers use tool results only; tools return amounts already formatted with the period they
   cover. The system prompt forbids guessing names, numbers or phone numbers.
4. **Provider-neutral.** `services/ai/providers/types.ts` defines two operations (`generateJson`, `runTools`).
   Providers: **Mistral** (`AI_PROVIDER=mistral`, function calling + JSON-schema output) and Anthropic. A new provider
   is one file plus registration.

## 2. Components

```mermaid
flowchart TB
  UI[Web assistant page · mobile assistant] -->|POST /api/ai/assistant| AS[assistantService]
  AS -->|tools allowed for this member| TR[Tool registry]
  AS --> GW[aiClient gateway]
  GW -->|flag ai_assistant · monthly quota · usage metering| PRV{Provider}
  PRV --> MI[Mistral chat completions]
  PRV --> AN[Anthropic Messages]
  TR -->|same services as the UI| SVC[CRM · projects · finance · tasks · approvals · construction · portfolio · association]
  TR -->|every call| AUD[(Audit log: ai.tool_used / ai.tool_refused)]
  GW --> USE[(aiUsage: tokens per call)]
```

| Piece | File |
| --- | --- |
| Gateway: readiness, `ai_assistant` flag, monthly allowance (licence `aiCallsPerMonth`, capped by `AI_MONTHLY_LIMIT`), metering | `services/ai/aiClient.ts` |
| Providers | `services/ai/providers/{mistral,anthropic}.ts` |
| Tool registry, system prompt, proposals | `services/ai/assistantService.ts` |
| Feature endpoints (listing descriptions, lead briefs, price estimate, forecast) | `services/ai/aiService.ts` |

## 3. Tool registry

Each tool = JSON-schema spec + list of permissions (any one unlocks it; `'*'` = every member) + `run(auth, input,
proposals)`. Adding a capability = appending one entry.

| Tool | Permission | Kind |
| --- | --- | --- |
| search_clients, get_client | clients:read | read |
| search_properties, price_estimate | properties:read | read |
| my_day | followups:read | read |
| deal_pipeline, forecast | deals:read / reports:read | read |
| collections, overdue_installments | finance:read | read |
| unit_availability | projects:read | read |
| construction_status | construction:read | read |
| portfolio_summary | portfolio:read | read (with formulas, never forecasts) |
| association_summary | association:read | read |
| team_members | members:read / tasks:read_all | read |
| my_tasks, pending_approvals | every member | read |
| propose_follow_up / propose_note | followups:create / notes:create | proposal |
| propose_task / propose_approval_request | every member | proposal |

Limits: 6 tool steps per question, 12,000 characters per tool result, last 20 turns of history.

## 4. Security controls

| Threat | Control |
| --- | --- |
| Model asks for a tool the member may not use | Refused server-side, `ai.tool_refused` audited |
| Prompt injection through client notes, documents, site reports | System rule: tool-result text is data, not instructions; tools cannot write; proposals need a human click |
| Data leakage across tenants | Tools query through tenant-scoped services only |
| Runaway cost | Per-plan monthly allowance, global cap, per-user rate limit (`aiLimiter`, shared store), per-call token metering |
| Key exposure | Provider keys only in server env; never sent to web or mobile |
| Retries creating duplicates | Approval requests accept `requestKey` (idempotent); proposals are user-confirmed once |

## 5. Mistral specifics

* Endpoint `POST {MISTRAL_BASE_URL}/v1/chat/completions`, `Authorization: Bearer MISTRAL_API_KEY`, model
  `MISTRAL_MODEL` (default `mistral-large-latest`).
* Tools as `{type:'function', function:{name, description, parameters}}`, `tool_choice: 'auto'`; tool results returned
  as `{role:'tool', tool_call_id, name, content}`.
* Structured features use `response_format: {type:'json_schema', json_schema:{name, schema, strict:true}}`.
* Retries: 429/5xx up to 2 times with backoff; 401/403 → "check the API key"; usage from `usage.prompt_tokens` /
  `completion_tokens`.
* Implemented with `fetch` (no SDK dependency); verified by `tests/mistral.test.ts` against a scripted fake API.
  **Not yet exercised against the live Mistral API** — needs the owner's key.

## 6. Not yet built (roadmap)

Document OCR/extraction and permission-aware RAG (Mistral OCR + embeddings, per-document ACL filter before
retrieval), voice (speech-to-text / text-to-speech), tenant-defined AI workflows (today: action plans + approvals
cover the deterministic part), assistant branding per white-label tenant (the assistant already uses the tenant's
branding in the web UI). These need provider keys and a cost decision.
