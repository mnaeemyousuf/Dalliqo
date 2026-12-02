# Product roadmap and implementation tracker

Updated after every stage. Owner instruction (2 Dec 2026): run all stages without per-stage approval; deploy to
**dalliqo.naiqlabs.com (Hostinger)** after stages.

## Cycle v3.1 — stages

| Stage | Scope | Status |
|---|---|---|
| 1 Audit & research | INDUSTRY_RESEARCH, PERSONA_AND_WORKFLOW_MATRIX, COMPETITIVE_FEATURE_ANALYSIS, MASTER_PRODUCT_REQUIREMENTS | ✅ done |
| 2 Design | PERMISSION_ARCHITECTURE, WORKFLOW_ENGINE, AI_ARCHITECTURE, this roadmap | see tracker |
| 3 Core SaaS foundation | Tenant role templates; webhooks; (platform v3.0 already delivered) | see tracker |
| 4 Industry modules | Tasks & task templates; approvals engine; construction (daily reports, contractors, change orders); investment portfolio; associations | see tracker |
| 5 AI | Mistral provider; new tools; AI audit log; approvals for sensitive AI actions | see tracker |
| 6 Mobile & portals | Tasks/approvals on mobile; association public directory | see tracker |
| 7 Testing | unit/integration/security/load for new modules | see tracker |
| 8 Deploy | Hostinger build + live verification | see tracker |

## Tracker

| # | Item | Stage | Status | Evidence |
|---|---|---|---|---|
| 1 | Mistral provider | 5 | ✅ | `server/src/services/ai/providers/mistral.ts`, `tests/mistral.test.ts` |
| 2 | Research documents | 1 | ✅ | `docs/product/*` |

## Later (P1/P2, not in v3.1)

Owner statements; land acquisition register; procurement & purchase orders; preventive maintenance; document OCR &
RAG (Mistral OCR + embeddings); voice; visual workflow builder; custom report builder & scheduled reports; internal
chat; calendar sync; payment gateway, SMS and e-signature providers (need accounts); broker network across tenants;
franchise groups; elections in associations.
