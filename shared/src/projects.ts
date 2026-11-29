/**
 * Builders & developers: projects, their unit inventory, price lists, approvals, construction
 * progress, channel partners (outside brokers selling a project) and the file / transfer register.
 * Pure helpers here are shared by the API, the web app and the public website.
 */

export const PROJECT_TYPES = ['HOUSING_SOCIETY', 'APARTMENTS', 'COMMERCIAL', 'MIXED_USE', 'FARMHOUSES', 'VILLAS'] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const PROJECT_STATUSES = ['PLANNING', 'PRE_LAUNCH', 'LAUNCHED', 'UNDER_CONSTRUCTION', 'COMPLETED', 'ON_HOLD'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/** Who approves what — the main protection buyers have against illegal schemes. */
export const APPROVAL_AUTHORITIES = ['LDA', 'CDA', 'RDA', 'KDA', 'SBCA', 'PHATA', 'DHA', 'TMA', 'EPA', 'DISTRICT_COUNCIL', 'OTHER'] as const;
export type ApprovalAuthority = (typeof APPROVAL_AUTHORITIES)[number];
export const APPROVAL_TYPES = ['NOC', 'LAYOUT_PLAN', 'BUILDING_PLAN', 'ENVIRONMENT', 'LAND_TITLE', 'FIRE_SAFETY', 'COMPLETION', 'OTHER'] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];
export const PROJECT_APPROVAL_STATUSES = ['NOT_APPLIED', 'APPLIED', 'APPROVED', 'REJECTED', 'EXPIRED'] as const;
export type ProjectApprovalStatus = (typeof PROJECT_APPROVAL_STATUSES)[number];

export const UNIT_CATEGORIES = ['PLOT', 'APARTMENT', 'HOUSE', 'VILLA', 'SHOP', 'OFFICE', 'PENTHOUSE', 'OTHER'] as const;
export type UnitCategory = (typeof UNIT_CATEGORIES)[number];

/**
 * AVAILABLE → HELD (time-boxed reservation) → BOOKED → ALLOTTED → POSSESSION. BLOCKED is held back
 * by management (not for sale); CANCELLED bookings return the unit to AVAILABLE.
 */
export const UNIT_STATUSES = ['AVAILABLE', 'HELD', 'BOOKED', 'ALLOTTED', 'POSSESSION', 'BLOCKED'] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];
export const SOLD_UNIT_STATUSES: readonly UnitStatus[] = ['BOOKED', 'ALLOTTED', 'POSSESSION'];

export const PREMIUM_KINDS = ['PERCENT', 'FIXED'] as const;
export type PremiumKind = (typeof PREMIUM_KINDS)[number];

export const PARTNER_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export type PartnerStatus = (typeof PARTNER_STATUSES)[number];

export const PARTNER_LEAD_STATUSES = ['REGISTERED', 'VISITED', 'BOOKED', 'EXPIRED', 'REJECTED'] as const;
export type PartnerLeadStatus = (typeof PARTNER_LEAD_STATUSES)[number];

export const PARTNER_PAYOUT_STATUSES = ['DUE', 'APPROVED', 'PAID', 'CANCELLED'] as const;
export type PartnerPayoutStatus = (typeof PARTNER_PAYOUT_STATUSES)[number];

export const TRANSFER_STATUSES = ['REQUESTED', 'DOCUMENTS_PENDING', 'APPROVED', 'COMPLETED', 'REJECTED'] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

/** Default days a channel partner's registered lead is protected from other partners. */
export const DEFAULT_LEAD_PROTECTION_DAYS = 60;
/** Default hours a unit stays on hold before it is released automatically. */
export const DEFAULT_HOLD_HOURS = 48;

export interface PremiumCharge {
  _id?: string;
  name: string;
  kind: PremiumKind;
  value: number;
}

/** Unit price = base price + each premium (percent of the base, or a fixed amount), unless overridden. */
export function unitPrice(basePrice: number, premiums: readonly PremiumCharge[] = [], override?: number | null): { base: number; premium: number; total: number } {
  const base = Math.max(0, Math.round(basePrice || 0));
  const premium = premiums.reduce((sum, p) => sum + (p.kind === 'PERCENT' ? Math.round((base * (p.value || 0)) / 100) : Math.round(p.value || 0)), 0);
  const total = override != null && override > 0 ? Math.round(override) : base + premium;
  return { base, premium, total };
}

/** Channel-partner commission: the slab with the highest threshold the partner has reached applies. */
export function partnerCommissionPct(defaultPct: number, slabs: readonly { minBookings: number; pct: number }[] = [], bookingsSoFar = 0): number {
  const reached = [...slabs].filter((s) => bookingsSoFar + 1 >= s.minBookings).sort((a, b) => b.minBookings - a.minBookings)[0];
  return reached ? reached.pct : defaultPct;
}

export interface ApprovalLike {
  type: ApprovalType;
  status: ProjectApprovalStatus;
  expiresAt?: Date | string | null;
}

/**
 * How safe a project looks on paper, for buyers. "APPROVED" needs an approved NOC (and, for
 * buildings, an approved building plan) that has not expired; anything rejected or expired is a
 * warning; otherwise it is pending. This is a summary of what the developer entered, not a
 * government confirmation.
 */
export function approvalStanding(approvals: readonly ApprovalLike[], projectType: ProjectType, now = Date.now()): 'APPROVED' | 'PENDING' | 'WARNING' {
  const live = (a: ApprovalLike) => a.status === 'APPROVED' && (!a.expiresAt || new Date(a.expiresAt).getTime() > now);
  if (approvals.some((a) => a.status === 'REJECTED' || a.status === 'EXPIRED' || (a.status === 'APPROVED' && !live(a)))) return 'WARNING';
  const noc = approvals.some((a) => a.type === 'NOC' && live(a));
  const needsBuildingPlan = projectType === 'APARTMENTS' || projectType === 'COMMERCIAL' || projectType === 'MIXED_USE';
  const building = !needsBuildingPlan || approvals.some((a) => a.type === 'BUILDING_PLAN' && live(a));
  return noc && building ? 'APPROVED' : 'PENDING';
}

/** Overall construction progress: the average of milestone progress weighted by each milestone's weight. */
export function overallProgress(milestones: readonly { progressPct: number; weight?: number | null }[]): number {
  const total = milestones.reduce((s, m) => s + (m.weight && m.weight > 0 ? m.weight : 1), 0);
  if (!total) return 0;
  const done = milestones.reduce((s, m) => s + Math.min(100, Math.max(0, m.progressPct)) * (m.weight && m.weight > 0 ? m.weight : 1), 0);
  return Math.round(done / total);
}

/* ───────────── Buyer calculators (public website, portals, apps) ───────────── */

/** Monthly payment of a bank home loan (annuity). Rate is yearly %, term in years. */
export function mortgagePayment(principal: number, yearlyRatePct: number, years: number): { monthly: number; totalPaid: number; totalInterest: number } {
  const n = Math.max(1, Math.round(years * 12));
  const p = Math.max(0, principal);
  const r = yearlyRatePct / 100 / 12;
  const monthly = r === 0 ? p / n : (p * r) / (1 - Math.pow(1 + r, -n));
  const totalPaid = monthly * n;
  return { monthly: Math.round(monthly), totalPaid: Math.round(totalPaid), totalInterest: Math.round(totalPaid - p) };
}

/**
 * Developer instalment plan preview: down payment, equal instalments and a balloon on possession.
 * Percentages are of the price.
 */
export function installmentPreview(price: number, downPct: number, possessionPct: number, months: number, everyMonths = 1): { down: number; possession: number; installment: number; count: number } {
  const down = Math.round((price * downPct) / 100);
  const possession = Math.round((price * possessionPct) / 100);
  const count = Math.max(1, Math.floor(Math.max(1, months) / Math.max(1, everyMonths)));
  const installment = Math.max(0, Math.round((price - down - possession) / count));
  return { down, possession, installment, count };
}

/** How much a household can borrow if no more than `maxSharePct` of income goes to the instalment. */
export function affordability(monthlyIncome: number, existingEmis: number, yearlyRatePct: number, years: number, maxSharePct = 40): { maxInstallment: number; maxLoan: number } {
  const maxInstallment = Math.max(0, Math.round((monthlyIncome * maxSharePct) / 100 - existingEmis));
  const n = Math.max(1, Math.round(years * 12));
  const r = yearlyRatePct / 100 / 12;
  const maxLoan = r === 0 ? maxInstallment * n : (maxInstallment * (1 - Math.pow(1 + r, -n))) / r;
  return { maxInstallment, maxLoan: Math.round(maxLoan) };
}

/** Rental investment: gross yield, net yield after yearly costs, and years to pay back the price. */
export function rentalYield(price: number, monthlyRent: number, yearlyCosts = 0, vacancyPct = 0): { grossPct: number; netPct: number; paybackYears: number | null } {
  if (!price || price <= 0) return { grossPct: 0, netPct: 0, paybackYears: null };
  const yearly = monthlyRent * 12 * (1 - vacancyPct / 100);
  const net = yearly - yearlyCosts;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return { grossPct: round1(((monthlyRent * 12) / price) * 100), netPct: round1((net / price) * 100), paybackYears: net > 0 ? round1(price / net) : null };
}

/* ───────────── Maintenance (property management) ───────────── */

export const MAINTENANCE_CATEGORIES = ['PLUMBING', 'ELECTRICAL', 'CARPENTRY', 'PAINTING', 'AIR_CONDITIONING', 'APPLIANCES', 'CLEANING', 'PEST_CONTROL', 'SECURITY', 'STRUCTURAL', 'GAS', 'INTERNET', 'GENERAL'] as const;
export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number];
export const MAINTENANCE_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export type MaintenancePriority = (typeof MAINTENANCE_PRIORITIES)[number];
export const MAINTENANCE_STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CLOSED', 'CANCELLED'] as const;
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];
export const OPEN_MAINTENANCE_STATUSES: readonly MaintenanceStatus[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD'];
export const MAINTENANCE_REPORTERS = ['TENANT', 'OWNER', 'STAFF', 'BUYER'] as const;
export type MaintenanceReporter = (typeof MAINTENANCE_REPORTERS)[number];
export const MAINTENANCE_CHARGE_TO = ['OWNER', 'TENANT', 'AGENCY', 'DEVELOPER', 'NONE'] as const;
export type MaintenanceChargeTo = (typeof MAINTENANCE_CHARGE_TO)[number];

/** Hours to resolve, by priority (service level). */
export const MAINTENANCE_SLA_HOURS: Record<MaintenancePriority, number> = { URGENT: 24, HIGH: 72, NORMAL: 168, LOW: 336 };

export function maintenanceDueAt(priority: MaintenancePriority, from: Date = new Date()): Date {
  return new Date(from.getTime() + MAINTENANCE_SLA_HOURS[priority] * 3_600_000);
}

export const VENDOR_TRADES = MAINTENANCE_CATEGORIES;
