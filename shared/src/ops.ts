/**
 * v3.1 operating modules: tasks & task templates, approvals, construction (daily site reports,
 * contractors, change orders), investment portfolio, associations, webhooks.
 */

/* ── Tasks ── */
export const TASK_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_RECURRENCES = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type TaskRecurrence = (typeof TASK_RECURRENCES)[number];
/** Records a task can be linked to. */
export const TASK_LINK_TYPES = ['client', 'property', 'deal', 'project', 'unit', 'lease', 'ticket', 'holding', 'member', 'contractor'] as const;
export type TaskLinkType = (typeof TASK_LINK_TYPES)[number];

/* ── Approvals ── */
export const APPROVAL_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type ApprovalRequestStatus = (typeof APPROVAL_REQUEST_STATUSES)[number];
/** What is being approved. GENERIC covers anything a tenant routes by hand or the AI prepares. */
export const APPROVAL_KINDS = ['DISCOUNT', 'BOOKING', 'REFUND', 'PAYOUT', 'CHANGE_ORDER', 'EXPENSE', 'CONTRACT', 'AI_ACTION', 'GENERIC'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

/* ── Construction ── */
export const WEATHER_CONDITIONS = ['CLEAR', 'CLOUDY', 'RAIN', 'STORM', 'HEAT', 'COLD', 'DUST'] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];
export const CONTRACTOR_TRADES = ['CIVIL', 'STRUCTURE', 'ELECTRICAL', 'PLUMBING', 'HVAC', 'FINISHING', 'PAINT', 'ROADS', 'LANDSCAPING', 'SECURITY', 'OTHER'] as const;
export type ContractorTrade = (typeof CONTRACTOR_TRADES)[number];
export const CHANGE_ORDER_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'DONE'] as const;
export type ChangeOrderStatus = (typeof CHANGE_ORDER_STATUSES)[number];

/* ── Investment portfolio ── */
export const HOLDING_STATUSES = ['HELD', 'UNDER_CONSTRUCTION', 'SOLD'] as const;
export type HoldingStatus = (typeof HOLDING_STATUSES)[number];
export const HOLDING_ENTRY_TYPES = ['INCOME', 'EXPENSE'] as const;
export type HoldingEntryType = (typeof HOLDING_ENTRY_TYPES)[number];

export interface HoldingFigures {
  /** Acquisition cost + capital costs (stamp duty, transfer fee, improvements). */
  totalInvested: number;
  /** Latest valuation, or the cost when never valued. */
  currentValue: number;
  /** Income − operating expenses over the selected period. */
  netOperatingIncome: number;
  /** currentValue − totalInvested (unrealised; realised when sold). */
  capitalGain: number;
  /** NOI ÷ totalInvested over the last 12 months, percent. */
  cashYieldPct: number | null;
  /** (NOI over the whole holding + capital gain) ÷ totalInvested, percent. */
  totalReturnPct: number | null;
}

/**
 * Transparent return figures for a holding. Figures are arithmetic on the user's own entries — not
 * forecasts. `incomeAll` / `expenseAll` cover the whole holding period, `income12` / `expense12` the last 12 months.
 */
export function holdingFigures(x: { acquisitionCost: number; capitalCosts: number; latestValuation: number | null; salePrice: number | null; income12: number; expense12: number; incomeAll: number; expenseAll: number }): HoldingFigures {
  const totalInvested = x.acquisitionCost + x.capitalCosts;
  const currentValue = x.salePrice ?? x.latestValuation ?? totalInvested;
  const noi12 = x.income12 - x.expense12;
  const noiAll = x.incomeAll - x.expenseAll;
  const capitalGain = currentValue - totalInvested;
  const pct = (v: number) => (totalInvested > 0 ? Math.round((v / totalInvested) * 10_000) / 100 : null);
  return { totalInvested, currentValue, netOperatingIncome: noiAll, capitalGain, cashYieldPct: pct(noi12), totalReturnPct: pct(noiAll + capitalGain) };
}

/* ── Associations ── */
export const ASSOCIATION_MEMBER_TYPES = ['INDIVIDUAL', 'FIRM'] as const;
export type AssociationMemberType = (typeof ASSOCIATION_MEMBER_TYPES)[number];
export const ASSOCIATION_MEMBER_STATUSES = ['APPLIED', 'ACTIVE', 'LAPSED', 'SUSPENDED', 'REJECTED'] as const;
export type AssociationMemberStatus = (typeof ASSOCIATION_MEMBER_STATUSES)[number];
export const DUES_STATUSES = ['DUE', 'PAID', 'WAIVED'] as const;
export type DuesStatus = (typeof DUES_STATUSES)[number];
export const COMPLAINT_STATUSES = ['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

/* ── Webhooks ── */
/** Events a tenant can subscribe a URL to. Payloads carry ids and summary fields, never documents in full. */
export const WEBHOOK_EVENTS = ['client.created', 'property.created', 'deal.created', 'transaction.created', 'task.completed', 'approval.decided', 'association.member.activated', 'construction.report.submitted'] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
