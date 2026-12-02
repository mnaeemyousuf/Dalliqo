import type { ApprovalKind, ApprovalRequestStatus, AssociationMemberStatus, ChangeOrderStatus, HoldingFigures, Permission, TaskLinkType, TaskPriority, TaskRecurrence, TaskStatus, WebhookEvent } from '@recrm/shared';
import { api, apiPage, clean } from './client';

type Body = Record<string, unknown>;
type Params = Record<string, unknown>;

export interface Task {
  _id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt?: string | null;
  assigneeId: { _id: string; fullName: string } | string;
  link?: { type: TaskLinkType; id: string; label?: string | null } | null;
  recurrence: TaskRecurrence;
  source: string;
  createdBy: string;
  completedAt?: string | null;
}
export interface TaskTemplate { _id: string; name: string; description?: string | null; active: boolean; steps: { title: string; description?: string | null; offsetDays: number; priority: TaskPriority }[] }
export interface Approval {
  _id: string;
  kind: ApprovalKind;
  title: string;
  description?: string | null;
  amount?: number | null;
  status: ApprovalRequestStatus;
  requiredApprovals: number;
  decisions: { userId: string; decision: 'APPROVED' | 'REJECTED'; note?: string | null; at: string }[];
  requestedBy: { _id: string; fullName: string } | string;
  viaAi: boolean;
  subjectType?: string | null;
  details?: Record<string, unknown> | null;
  createdAt: string;
}
export interface Contractor { _id: string; name: string; companyName?: string | null; trades: string[]; mobileNumber?: string | null; active: boolean }
export interface SiteReport { _id: string; projectId: string; date: string; weather: string; workDone: string; labourCount: number; issues?: string | null; safetyIncidents: number; progressPct?: number | null; photoUrls: string[] }
export interface ChangeOrder { _id: string; projectId: string; changeNo: string; title: string; description?: string | null; costImpact: number; timeImpactDays: number; status: ChangeOrderStatus; approvalId?: string | null; createdAt: string }
export interface Holding {
  _id: string;
  name: string;
  location?: string | null;
  status: 'HELD' | 'UNDER_CONSTRUCTION' | 'SOLD';
  acquisitionDate: string;
  acquisitionCost: number;
  capitalCosts: number;
  ownershipPct: number;
  partners: { name: string; sharePct: number }[];
  valuations: { _id: string; date: string; value: number; source?: string | null }[];
  salePrice?: number | null;
  figures: HoldingFigures & { yourShare: { totalInvested: number; currentValue: number; netOperatingIncome: number; capitalGain: number } };
  entries?: { _id: string; type: 'INCOME' | 'EXPENSE'; category: string; amount: number; date: string; note?: string | null }[];
}
export interface AssocMember {
  _id: string;
  memberNo?: string | null;
  type: 'INDIVIDUAL' | 'FIRM';
  name: string;
  firmName?: string | null;
  category: string;
  mobileNumber: string;
  city?: string | null;
  status: AssociationMemberStatus;
  expiresAt?: string | null;
  publicListing: boolean;
  source: string;
  dues?: { _id: string; period: string; amount: number; dueDate: string; status: string; paidAt?: string | null }[];
}
export interface AssocEvent { _id: string; title: string; startsAt: string; venue?: string | null; capacity?: number | null; fee: number; registrations: { memberId: string; checkedIn: boolean }[] }
export interface Complaint { _id: string; complaintNo: string; complainantName: string; againstName?: string | null; subject: string; description: string; status: string; resolution?: string | null; createdAt: string }
export interface RoleTemplate { _id: string; name: string; description?: string | null; permissions: Permission[]; members: number }
export interface Webhook { _id: string; url: string; events: WebhookEvent[]; active: boolean; description?: string | null; failureCount: number; lastStatus?: number | null; lastDeliveryAt?: string | null; secret?: string }

export const taskApi = {
  list: (params: Params) => apiPage<Task>('/tasks', params),
  summary: () => api<{ open: number; overdue: number; dueNext24h: number }>({ url: '/tasks/summary' }),
  create: (body: Body) => api<Task>({ method: 'POST', url: '/tasks', data: clean(body) }),
  update: (id: string, body: Body) => api<Task>({ method: 'PATCH', url: `/tasks/${id}`, data: body }),
  complete: (id: string) => api<Task>({ method: 'POST', url: `/tasks/${id}/complete` }),
  remove: (id: string) => api<unknown>({ method: 'DELETE', url: `/tasks/${id}` }),
  templates: () => api<TaskTemplate[]>({ url: '/task-templates' }),
  saveTemplate: (id: string | null, body: Body) => api<TaskTemplate>({ method: id ? 'PUT' : 'POST', url: id ? `/task-templates/${id}` : '/task-templates', data: body }),
  removeTemplate: (id: string) => api<unknown>({ method: 'DELETE', url: `/task-templates/${id}` }),
  applyTemplate: (id: string, body: Body) => api<{ tasks: number }>({ method: 'POST', url: `/task-templates/${id}/apply`, data: clean(body) }),
};

export const approvalApi = {
  list: (params: Params) => apiPage<Approval>('/approvals', params),
  pendingCount: () => api<{ count: number }>({ url: '/approvals/pending-count' }),
  create: (body: Body) => api<Approval>({ method: 'POST', url: '/approvals', data: clean(body) }),
  decide: (id: string, decision: 'APPROVED' | 'REJECTED', note?: string) => api<Approval>({ method: 'POST', url: `/approvals/${id}/decide`, data: { decision, note: note || null } }),
  cancel: (id: string) => api<Approval>({ method: 'POST', url: `/approvals/${id}/cancel` }),
  policies: () => api<{ kind: ApprovalKind; minAmount: number; requiredApprovals: number }[]>({ url: '/approvals/policies' }),
  savePolicies: (policies: Body[]) => api<unknown>({ method: 'PUT', url: '/approvals/policies', data: { policies } }),
};

export const constructionApi = {
  contractors: () => api<Contractor[]>({ url: '/contractors' }),
  saveContractor: (id: string | null, body: Body) => api<Contractor>({ method: id ? 'PATCH' : 'POST', url: id ? `/contractors/${id}` : '/contractors', data: clean(body) }),
  reports: (params: Params) => apiPage<SiteReport>('/site-reports', params),
  createReport: (body: Body) => api<SiteReport>({ method: 'POST', url: '/site-reports', data: clean(body) }),
  changeOrders: (params: Params) => api<ChangeOrder[]>({ url: '/change-orders', params: clean(params) }),
  createChangeOrder: (body: Body) => api<ChangeOrder>({ method: 'POST', url: '/change-orders', data: clean(body) }),
  submitChangeOrder: (id: string) => api<ChangeOrder>({ method: 'POST', url: `/change-orders/${id}/submit` }),
  completeChangeOrder: (id: string) => api<ChangeOrder>({ method: 'POST', url: `/change-orders/${id}/complete` }),
  summary: (projectId: string) => api<{ lastReport: SiteReport | null; reportsLast30Days: number; avgLabourLast30Days: number; safetyIncidentsLast30Days: number; changeOrders: { total: number; pending: number; approvedCostImpact: number; approvedTimeImpactDays: number } }>({ url: `/construction/${projectId}/summary` }),
};

export const portfolioApi = {
  list: () => api<{ items: Holding[]; totals: { holdings: number; totalInvested: number; currentValue: number; netOperatingIncome: number; capitalGain: number }; formulas: Record<string, string> }>({ url: '/portfolio' }),
  get: (id: string) => api<Holding & { formulas: Record<string, string> }>({ url: `/portfolio/${id}` }),
  save: (id: string | null, body: Body) => api<Holding>({ method: id ? 'PATCH' : 'POST', url: id ? `/portfolio/${id}` : '/portfolio', data: clean(body) }),
  remove: (id: string) => api<unknown>({ method: 'DELETE', url: `/portfolio/${id}` }),
  addValuation: (id: string, body: Body) => api<Holding>({ method: 'POST', url: `/portfolio/${id}/valuations`, data: clean(body) }),
  addEntry: (id: string, body: Body) => api<Holding>({ method: 'POST', url: `/portfolio/${id}/entries`, data: clean(body) }),
  removeEntry: (id: string, entryId: string) => api<Holding>({ method: 'DELETE', url: `/portfolio/${id}/entries/${entryId}` }),
};

export const associationApi = {
  settings: () => api<{ categories: { key: string; name: string; annualFee: number }[]; memberNoPrefix: string; publicApplications: boolean }>({ url: '/association/settings' }),
  saveSettings: (body: Body) => api<unknown>({ method: 'PUT', url: '/association/settings', data: body }),
  summary: () => api<{ members: Record<string, number>; duesOutstanding: { count: number; amount: number }; upcomingEvents: number }>({ url: '/association/summary' }),
  members: (params: Params) => apiPage<AssocMember>('/association/members', params),
  member: (id: string) => api<AssocMember>({ url: `/association/members/${id}` }),
  createMember: (body: Body) => api<AssocMember>({ method: 'POST', url: '/association/members', data: clean(body) }),
  activate: (id: string) => api<AssocMember>({ method: 'POST', url: `/association/members/${id}/activate` }),
  setStatus: (id: string, status: string, note?: string) => api<AssocMember>({ method: 'POST', url: `/association/members/${id}/status`, data: { status, note: note || null } }),
  renew: (id: string) => api<AssocMember>({ method: 'POST', url: `/association/members/${id}/renew` }),
  payDues: (id: string, body: Body) => api<AssocMember>({ method: 'POST', url: `/association/dues/${id}/pay`, data: body }),
  events: () => api<AssocEvent[]>({ url: '/association/events' }),
  saveEvent: (body: Body) => api<AssocEvent>({ method: 'POST', url: '/association/events', data: clean(body) }),
  register: (eventId: string, memberId: string) => api<AssocEvent>({ method: 'POST', url: `/association/events/${eventId}/registrations`, data: { memberId } }),
  complaints: () => api<Complaint[]>({ url: '/association/complaints' }),
  createComplaint: (body: Body) => api<Complaint>({ method: 'POST', url: '/association/complaints', data: clean(body) }),
  updateComplaint: (id: string, body: Body) => api<Complaint>({ method: 'PATCH', url: `/association/complaints/${id}`, data: body }),
};

export const roleApi = {
  list: () => api<RoleTemplate[]>({ url: '/role-templates' }),
  save: (id: string | null, body: Body) => api<RoleTemplate>({ method: id ? 'PUT' : 'POST', url: id ? `/role-templates/${id}` : '/role-templates', data: body }),
  remove: (id: string) => api<unknown>({ method: 'DELETE', url: `/role-templates/${id}` }),
  apply: (id: string, memberIds: string[]) => api<{ applied: number }>({ method: 'POST', url: `/role-templates/${id}/apply`, data: { memberIds } }),
};

export const webhookApi = {
  list: () => api<Webhook[]>({ url: '/webhooks' }),
  create: (body: Body) => api<Webhook>({ method: 'POST', url: '/webhooks', data: clean(body) }),
  update: (id: string, body: Body) => api<Webhook>({ method: 'PATCH', url: `/webhooks/${id}`, data: body }),
  remove: (id: string) => api<unknown>({ method: 'DELETE', url: `/webhooks/${id}` }),
  test: (id: string) => api<{ status: string; responseStatus?: number | null; error?: string | null }>({ method: 'POST', url: `/webhooks/${id}/test` }),
};
