import type {
  ApprovalAuthority,
  ApprovalType,
  MaintenanceCategory,
  MaintenanceChargeTo,
  MaintenancePriority,
  MaintenanceReporter,
  MaintenanceStatus,
  PartnerLeadStatus,
  PartnerPayoutStatus,
  PartnerStatus,
  PremiumKind,
  ProjectApprovalStatus,
  ProjectStatus,
  ProjectType,
  SizeUnit,
  TransferStatus,
  UnitCategory,
  UnitStatus,
} from '@recrm/shared';
import { api, apiPage, clean } from './client';

type Params = Record<string, unknown>;
type Body = Record<string, unknown>;
type Ref = string | { _id: string; fullName?: string; name?: string; mobileNumber?: string; propertyId?: string; society?: string; block?: string; code?: string };

/* ───────────── Types ───────────── */

export interface ProjectApproval { _id: string; authority: ApprovalAuthority; type: ApprovalType; status: ProjectApprovalStatus; referenceNo?: string | null; issuedAt?: string | null; expiresAt?: string | null; notes?: string | null }
export interface UnitType { _id: string; name: string; category: UnitCategory; size: number; sizeUnit: SizeUnit; bedrooms?: number | null; bathrooms?: number | null; basePrice: number }
export interface Premium { _id: string; name: string; kind: PremiumKind; value: number }
export interface PaymentPlanTemplate { _id: string; name: string; downPct: number; possessionPct: number; months: number; everyMonths: number }
export interface Milestone { _id: string; title: string; plannedDate?: string | null; completedAt?: string | null; progressPct: number; weight: number; shared: boolean; updates: { _id: string; date: string; note: string; progressPct: number; photoUrls: string[] }[] }
export interface ProjectStats { total: number; available: number; held: number; sold: number; blocked: number; bookedValue: number }

export interface Project {
  _id: string;
  code: string;
  name: string;
  type: ProjectType;
  status: ProjectStatus;
  developerName?: string | null;
  city?: string | null;
  address?: string | null;
  description?: string | null;
  launchDate?: string | null;
  possessionDate?: string | null;
  coverUrl?: string | null;
  galleryUrls: string[];
  amenities: string[];
  approvals: ProjectApproval[];
  unitTypes: UnitType[];
  premiums: Premium[];
  paymentPlans: PaymentPlanTemplate[];
  milestones: Milestone[];
  progressPct: number;
  escrow?: { bankName?: string | null; accountTitle?: string | null; accountNumber?: string | null } | null;
  holdHours: number;
  partnerCommissionPct: number;
  partnerSlabs: { minBookings: number; pct: number }[];
  leadProtectionDays: number;
  published: boolean;
  slug?: string | null;
  stats: ProjectStats;
  standing?: 'APPROVED' | 'PENDING' | 'WARNING';
  blocks?: string[];
  updatedAt: string;
}

export interface UnitTransfer { _id: string; transferNo: string; fromClientId: Ref; toClientId: Ref; status: TransferStatus; requestedAt: string; completedAt?: string | null; fee: number; price?: number | null; ndcIssued: boolean; documentsChecked: { cnic: boolean; biometric: boolean; affidavit: boolean; originalFile: boolean }; notes?: string | null }

export interface ProjectUnit {
  _id: string;
  projectId: string;
  unitNo: string;
  block?: string | null;
  floor?: string | null;
  unitTypeId?: string | null;
  size?: number | null;
  sizeUnit?: SizeUnit | null;
  premiumIds: string[];
  basePrice: number;
  premiumAmount: number;
  priceOverride?: number | null;
  totalPrice: number;
  status: UnitStatus;
  fileNo?: string | null;
  hold?: { clientId?: Ref | null; partnerId?: string | null; until: string; note?: string | null } | null;
  booking?: { clientId: Ref; partnerId?: Ref | null; bookedAt: string; bookingAmount: number; agreedPrice: number; installmentPlanId?: string | null } | null;
  holderId?: Ref | null;
  allotment?: { letterNo: string; date: string } | null;
  possession?: { date: string; note?: string | null } | null;
  partnerCommission?: { partnerId: string; pct: number; amount: number; status: PartnerPayoutStatus; paidAt?: string | null } | null;
  transfers: UnitTransfer[];
  history?: { _id: string; at: string; from?: UnitStatus | null; to: UnitStatus; note?: string | null }[];
  notes?: string | null;
  project?: Pick<Project, '_id' | 'name' | 'code' | 'unitTypes' | 'premiums' | 'paymentPlans' | 'holdHours'>;
  plan?: { _id: string; planNo: string; totalAmount: number; paidTotal: number; outstanding: number; overdueAmount: number; nextDueDate?: string | null; status: string } | null;
}

export interface ProjectReport {
  project: Pick<Project, '_id' | 'name' | 'code' | 'progressPct' | 'stats' | 'standing'>;
  byType: { _id: string | null; name: string; total: number; sold: number; available: number; listValue: number; soldValue: number }[];
  byMonth: { _id: string; units: number; value: number }[];
  byPartner: { _id: string; units: number; value: number; commission: number; paid: number; partner: { name: string; firmName?: string | null } | null }[];
  collections: { total: number; paid: number; outstanding: number; overdue: number };
}

export interface Partner {
  _id: string;
  partnerNo: string;
  name: string;
  firmName?: string | null;
  mobileNumber: string;
  email?: string | null;
  city?: string | null;
  registrationNo?: string | null;
  status: PartnerStatus;
  commissionPct?: number | null;
  projectIds: (string | { _id: string; name: string; code: string })[];
  notes?: string | null;
  hasPortal?: boolean;
  portalLastOpenedAt?: string | null;
  stats?: { units: number; value: number; due: number; paid: number };
  activeLeads?: number;
  leads?: { _id: string; name: string; mobileNumber: string; status: PartnerLeadStatus; protectedUntil: string; projectId: Ref; createdAt: string; notes?: string | null }[];
  units?: { _id: string; projectId: Ref; unitNo: string; block?: string | null; status: UnitStatus; fileNo?: string | null; holderId?: Ref | null; booking?: { bookedAt: string; agreedPrice: number } | null; partnerCommission?: ProjectUnit['partnerCommission'] }[];
}

export interface Vendor { _id: string; name: string; companyName?: string | null; trades: MaintenanceCategory[]; mobileNumber: string; email?: string | null; city?: string | null; areas: string[]; active: boolean; rating?: number | null; ratingCount: number; jobsDone: number; notes?: string | null }

export interface Ticket {
  _id: string;
  ticketNo: string;
  propertyId?: Ref | null;
  projectUnitId?: string | null;
  leaseId?: Ref | null;
  title: string;
  description?: string | null;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  reportedBy: MaintenanceReporter;
  reporterName?: string | null;
  reporterPhone?: string | null;
  reporterClientId?: Ref | null;
  assigneeId?: Ref | null;
  vendorId?: Ref | null;
  scheduledAt?: string | null;
  dueAt: string;
  estimatedCost?: number | null;
  actualCost?: number | null;
  chargeTo: MaintenanceChargeTo;
  resolvedAt?: string | null;
  closedAt?: string | null;
  vendorRating?: number | null;
  comments: { _id: string; at: string; text: string; public: boolean; by?: string | null; byName?: string | null }[];
  history?: { _id: string; at: string; from?: MaintenanceStatus | null; to: MaintenanceStatus }[];
  createdAt: string;
}

export interface MaintenanceSummary { open: number; overdue: number; resolved: number; closed90d: number; avgResolutionHours: number | null }

export const refName = (v: unknown, k: 'fullName' | 'name' | 'propertyId' = 'fullName') => (v && typeof v === 'object' && k in v ? String((v as Record<string, unknown>)[k] ?? '') : '');
export const refId = (v: unknown) => (v && typeof v === 'object' && '_id' in v ? String((v as { _id: string })._id) : String(v ?? ''));
export const unitLabel = (u: Pick<ProjectUnit, 'unitNo' | 'block'>) => (u.block ? `${u.block}-${u.unitNo}` : u.unitNo);

/* ───────────── Calls ───────────── */

export const projectApi = {
  list: (params: Params) => apiPage<Project>('/projects', params),
  get: (id: string) => api<Project>({ url: `/projects/${id}` }),
  create: (body: Body) => api<Project>({ method: 'POST', url: '/projects', data: clean(body) }),
  update: (id: string, body: Body) => api<Project>({ method: 'PATCH', url: `/projects/${id}`, data: body }),
  remove: (id: string) => api<{ deleted: boolean }>({ method: 'DELETE', url: `/projects/${id}` }),
  priceList: (id: string, body: Body) => api<{ project: Project; repriced: number }>({ method: 'PUT', url: `/projects/${id}/price-list`, data: body }),
  saveApproval: (id: string, body: Body) => api<Project>({ method: 'POST', url: `/projects/${id}/approvals`, data: body }),
  removeApproval: (id: string, approvalId: string) => api<Project>({ method: 'DELETE', url: `/projects/${id}/approvals/${approvalId}` }),
  saveMilestone: (id: string, body: Body) => api<Project>({ method: 'POST', url: `/projects/${id}/milestones`, data: clean(body) }),
  removeMilestone: (id: string, milestoneId: string) => api<Project>({ method: 'DELETE', url: `/projects/${id}/milestones/${milestoneId}` }),
  progress: (id: string, milestoneId: string, body: Body) => api<Project>({ method: 'POST', url: `/projects/${id}/milestones/${milestoneId}/progress`, data: clean(body) }),
  report: (id: string) => api<ProjectReport>({ url: `/projects/${id}/report` }),
  file: (id: string, fileNo: string) => api<{ unitId: string; unitNo: string; status: UnitStatus; holder: Ref | null; bookedAt?: string | null; transfers: UnitTransfer[] }>({ url: `/projects/${id}/files`, params: { fileNo } }),
  units: (id: string, params: Params) => apiPage<ProjectUnit>(`/projects/${id}/units`, params),
  addUnit: (id: string, body: Body) => api<ProjectUnit>({ method: 'POST', url: `/projects/${id}/units`, data: clean(body) }),
  generate: (id: string, body: Body) => api<{ created: number; skipped: number }>({ method: 'POST', url: `/projects/${id}/units/generate`, data: clean(body) }),
};

export const unitApi = {
  get: (id: string) => api<ProjectUnit>({ url: `/units/${id}` }),
  update: (id: string, body: Body) => api<ProjectUnit>({ method: 'PATCH', url: `/units/${id}`, data: body }),
  remove: (id: string) => api<{ deleted: boolean }>({ method: 'DELETE', url: `/units/${id}` }),
  hold: (id: string, body: Body) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/hold`, data: clean(body) }),
  release: (id: string, note?: string) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/release`, data: clean({ note }) }),
  book: (id: string, body: Body) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/book`, data: clean(body) }),
  cancel: (id: string, reason: string) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/cancel`, data: { reason } }),
  allot: (id: string, body: Body) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/allot`, data: clean(body) }),
  possession: (id: string, body: Body) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/possession`, data: clean(body) }),
  transfer: (id: string, body: Body) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/transfers`, data: clean(body) }),
  updateTransfer: (id: string, transferId: string, body: Body) => api<ProjectUnit>({ method: 'PATCH', url: `/units/${id}/transfers/${transferId}`, data: body }),
  completeTransfer: (id: string, transferId: string, body: Body = {}) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/transfers/${transferId}/complete`, data: body }),
  approvePayout: (id: string) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/payout/approve` }),
  payPayout: (id: string, body: Body) => api<ProjectUnit>({ method: 'POST', url: `/units/${id}/payout/pay`, data: clean(body) }),
};

export const partnerApi = {
  list: (params: Params) => apiPage<Partner>('/partners', params),
  get: (id: string) => api<Partner>({ url: `/partners/${id}` }),
  create: (body: Body) => api<Partner>({ method: 'POST', url: '/partners', data: clean(body) }),
  update: (id: string, body: Body) => api<Partner>({ method: 'PATCH', url: `/partners/${id}`, data: body }),
  remove: (id: string) => api<{ deleted: boolean }>({ method: 'DELETE', url: `/partners/${id}` }),
  registerLead: (id: string, body: Body) => api<{ duplicate: boolean }>({ method: 'POST', url: `/partners/${id}/leads`, data: clean(body) }),
  updateLead: (leadId: string, body: Body) => api<unknown>({ method: 'PATCH', url: `/partner-leads/${leadId}`, data: body }),
  portal: (id: string) => api<{ url: string }>({ method: 'POST', url: `/partners/${id}/portal` }),
  revokePortal: (id: string) => api<{ revoked: boolean }>({ method: 'DELETE', url: `/partners/${id}/portal` }),
};

export const maintenanceApi = {
  list: (params: Params) => apiPage<Ticket>('/maintenance', params),
  summary: () => api<MaintenanceSummary>({ url: '/maintenance/summary' }),
  get: (id: string) => api<Ticket>({ url: `/maintenance/${id}` }),
  create: (body: Body) => api<Ticket>({ method: 'POST', url: '/maintenance', data: clean(body) }),
  update: (id: string, body: Body) => api<Ticket>({ method: 'PATCH', url: `/maintenance/${id}`, data: body }),
  comment: (id: string, body: Body) => api<Ticket>({ method: 'POST', url: `/maintenance/${id}/comments`, data: body }),
  close: (id: string, body: Body) => api<Ticket>({ method: 'POST', url: `/maintenance/${id}/close`, data: clean(body) }),
  vendors: (params: Params) => apiPage<Vendor>('/vendors', params),
  createVendor: (body: Body) => api<Vendor>({ method: 'POST', url: '/vendors', data: clean(body) }),
  updateVendor: (id: string, body: Body) => api<Vendor>({ method: 'PATCH', url: `/vendors/${id}`, data: body }),
  removeVendor: (id: string) => api<{ deleted: boolean }>({ method: 'DELETE', url: `/vendors/${id}` }),
};
