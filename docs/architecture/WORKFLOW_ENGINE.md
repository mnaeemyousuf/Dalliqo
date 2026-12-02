# Workflow engine

Stateown's workflow layer is four cooperating, configurable pieces rather than one visual builder. Together they cover
the brief's lead-to-sale, booking, maintenance and recovery flows without code changes per tenant.

| Piece | Configured by | Code |
| --- | --- | --- |
| **Automation rules** (event/time triggers: hot lead not contacted, inactive lead, listing expiry, rent/installment overdue, stuck deals…) | Settings → Automation | `services/automationService.ts` (job every 10 min) |
| **Tasks** (assign, due, priority, recurring, linked to any record, overdue reminders) | Tasks page / API / AI proposals | `modules/work/service.ts` (`taskService`) |
| **Action plans** (task templates: N steps due D days after start, applied to a record) | Settings → Workflow | `taskTemplateService` |
| **Approvals** (requests, policies by kind & amount, 1–3 distinct approvers, segregation of duties, module callbacks) | Settings → Workflow → Approval rules | `approvalService` |
| **Webhooks** (signed events to other systems with retries) | Settings → Security → Webhooks | `modules/integrations/webhooks.ts` |

## Approval flow

```mermaid
sequenceDiagram
  participant R as Requester (or AI proposal confirmed by user)
  participant A as approvalService
  participant P as Policy
  participant D as Deciders (approvals:decide)
  participant M as Module handler
  R->>A: request(kind, amount, subject, requestKey)
  A->>P: requiredApprovals for kind ≥ amount
  A->>D: notify
  D->>A: decide(APPROVED/REJECTED) — not requester, once each
  alt enough approvals
    A->>M: onApproved (e.g. change order → APPROVED)
  else rejected / cancelled
    A->>M: onRejected
  end
  A-->>R: notification + webhook approval.decided
```

Modules register handlers with `registerApprovalHandler(subjectType, {onApproved, onRejected})`; construction change
orders are the first user. A handler failure is logged and never undoes the decision.

## Scenario coverage

| Brief scenario | How it runs today |
| --- | --- |
| Lead-to-sale | Website/WhatsApp intake → lead scoring & routing (automation) → matching → action plan "New buyer" (tasks) → AI drafts message / proposes tasks → inactive-lead automation escalates |
| Builder booking | Unit hold → booking with payment plan → discount request through approvals (policy by amount) → installment schedule → reminders |
| Rental maintenance | Tenant portal request → ticket → vendor assignment → close with cost and rating; AI summarises |
| Payment recovery | Installment/rent overdue automation → overdue_installments tool → AI proposes reminder tasks → collections report |

## Execution, retries and recovery

* Jobs run under MongoDB leases (once per tick across instances); every job is idempotent.
* Webhook deliveries: attempts at 0, 1, 5, 30, 120, 720 minutes, then FAILED; delivery log kept 30 days.
* Approvals: idempotent via `requestKey`; conflicting concurrent decisions rejected with 409.
* Manual intervention: cancel a request, reassign tasks, pause a webhook, re-send a test delivery.

## Not built (roadmap)

Visual drag-and-drop workflow builder; conditional branches inside action plans; SLA timers per stage; tenant-defined
AI workflows. The current pieces were chosen because they are testable and cover the stated scenarios.
