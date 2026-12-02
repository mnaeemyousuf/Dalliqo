# Product roadmap and implementation tracker

Updated after every stage. Owner instruction (2 Dec 2026): run all stages without per-stage approval; deploy to
**dalliqo.naiqlabs.com (Hostinger)** after stages.

## Cycle v3.1 — stages

| Stage | Scope | Status |
|---|---|---|
| 1 Audit & research | INDUSTRY_RESEARCH, PERSONA_AND_WORKFLOW_MATRIX, COMPETITIVE_FEATURE_ANALYSIS, MASTER_PRODUCT_REQUIREMENTS | ✅ done |
| 2 Design | PERMISSION_ARCHITECTURE, WORKFLOW_ENGINE, AI_ARCHITECTURE, this roadmap | ✅ done |
| 3 Core SaaS foundation | Tenant role templates; webhooks; (platform v3.0 already delivered) | ✅ done |
| 4 Industry modules | Tasks & action plans; approvals engine; construction; investment portfolio; associations | ✅ done |
| 5 AI | Mistral provider; 10 new tools; tool audit; propose-only writes; injection rule | ✅ done |
| 6 Mobile & portals | Tasks & approvals screens on mobile; association public directory + online application | ✅ done |
| 7 Testing | server + web suites, security scripts | ✅ see PRODUCTION_READINESS_REPORT |
| 8 Deploy | Hostinger build + live verification | ✅ see PRODUCTION_READINESS_REPORT |

## Tracker

| # | Item | Stage | Status | Evidence |
|---|---|---|---|---|
| 1 | Mistral provider | 5 | ✅ | `server/src/services/ai/providers/mistral.ts`, `tests/mistral.test.ts` |
| 2 | Research documents | 1 | ✅ | `docs/product/*` |
| 3 | Tasks, action plans, approvals | 4 | ✅ | `server/src/modules/work`, `tests/operations.test.ts`, web Tasks/Approvals, mobile |
| 4 | Construction (site reports, contractors, change orders) | 4 | ✅ | `modules/construction` |
| 5 | Investment portfolio | 4 | ✅ | `modules/portfolio` |
| 6 | Associations | 4 | ✅ | `modules/association` |
| 7 | Webhooks | 3 | ✅ | `modules/integrations/webhooks.ts` |
| 8 | Tenant role templates | 3 | ✅ | `modules/roles` |
| 9 | AI tools + audit | 5 | ✅ | `services/ai/assistantService.ts` |
| 10 | Migration 011 | 3 | ✅ | `migrations/011-operating-modules.ts` |

## Later (P1/P2, not in v3.1)

Owner statements; land acquisition register; procurement & purchase orders; preventive maintenance; document OCR &
RAG (Mistral OCR + embeddings); voice; visual workflow builder; custom report builder & scheduled reports; internal
chat; calendar sync; payment gateway, SMS and e-signature providers (need accounts); broker network across tenants;
franchise groups; elections in associations.
