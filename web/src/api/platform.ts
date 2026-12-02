import type { AnnouncementLevel, Entitlements, Module, PlanLimits, PlatformPermission, PlatformRole, SubscriptionStatus, TenantStatus } from '@recrm/shared';
import { api, apiPage, clean } from './client';

type Body = Record<string, unknown>;
type Params = Record<string, unknown>;

export interface TenantBranding {
  displayName?: string | null;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  loginTitle?: string | null;
  loginSubtitle?: string | null;
  emailFromName?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  hidePoweredBy?: boolean;
}

/** Branding the app applies at run time (white-label plans only; otherwise only the name). */
export interface PublicBranding {
  name: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string | null;
  accentColor: string | null;
  loginTitle: string | null;
  loginSubtitle: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  hidePoweredBy: boolean;
}

export interface CustomDomain {
  host: string;
  verified: boolean;
  verifiedAt?: string | null;
  record: { type: 'TXT'; name: string; value: string };
}

export interface Announcement {
  _id: string;
  title: string;
  body: string;
  level: AnnouncementLevel;
  linkUrl: string | null;
  linkLabel: string | null;
  startsAt: string | null;
  endsAt: string | null;
  plans?: string[];
  businessIds?: string[];
  active?: boolean;
  createdAt?: string;
}

export interface PlatformSupport {
  productName: string;
  supportEmail: string | null;
  supportPhone: string | null;
  maintenanceMessage: string | null;
}

export interface PlatformAccess {
  userId: string;
  email: string;
  role: PlatformRole;
  permissions: PlatformPermission[];
  bootstrap: boolean;
}

export type Limits = Partial<Record<keyof PlanLimits, number | null>>;

export interface Plan {
  _id: string;
  key: string;
  name: string;
  description?: string | null;
  modules: Module[];
  limits: Limits;
  priceMonthly: number;
  priceAnnual: number;
  currency: string;
  trialDays: number;
  graceDays: number;
  whiteLabel: boolean;
  isPublic: boolean;
  active: boolean;
  sortOrder?: number;
  addOns?: { key: string; name: string; priceMonthly: number; modules: Module[]; limits: Limits }[];
  tenants?: number;
}

export interface TenantRow {
  _id: string;
  name: string;
  displayName: string | null;
  subdomain: string | null;
  customDomain: string | null;
  url: string;
  city: string | null;
  status: TenantStatus;
  plan: string;
  planName?: string;
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  users: number;
  lastActiveAt: string | null;
  createdAt: string;
}

export interface EffectiveLicense extends Entitlements {
  limits: Required<PlanLimits>;
  tenantStatus: TenantStatus;
  graceDays: number;
  addOns: string[];
}

export interface PlatformAuditRow {
  _id: string;
  actorEmail?: string;
  action: string;
  businessId?: string | null;
  details?: Record<string, unknown>;
  ip?: string | null;
  at: string;
}

export interface TenantDetail {
  _id: string;
  name: string;
  subdomain: string | null;
  url: string;
  status: TenantStatus;
  statusReason: string | null;
  statusChangedAt: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  currency: string;
  timezone: string;
  createdAt: string;
  lastActiveAt: string | null;
  branding: TenantBranding;
  customDomain: CustomDomain | null;
  license: EffectiveLicense;
  licenseOverride: { addModules?: Module[]; removeModules?: Module[]; limits?: Limits; addOns?: string[]; customPriceMonthly?: number | null; note?: string | null };
  cycle: 'MONTHLY' | 'ANNUAL' | null;
  history: { _id: string; type: string; plan: string; cycle?: string | null; amount?: number | null; reference?: string | null; note?: string | null; periodEnd?: string | null; at: string }[];
  usage: Record<string, number>;
  requests: { day: string; count: number }[];
  members: { _id: string; role: string; status: string; user: { _id: string; fullName: string; email: string; status: string; lastLoginAt: string | null; mustChangePassword: boolean } | null }[];
  audit: PlatformAuditRow[];
}

export interface SystemInfo {
  database: { ok: boolean; pingMs: number };
  uptimeSeconds: number;
  requests: { lastHour: number; last5Minutes: number; perMinute: { at: string; count: number; errors: number }[]; serverErrorsLastHour: number; clientErrorsLastHour: number; avgMsLast5Minutes: number | null; p95MsLast5Minutes: number | null; p99MsLast5Minutes: number | null };
  eventLoopDelayMs: { mean: number; p99: number; max: number };
  memoryMb: { rss: number; heapUsed: number; heapTotal: number };
  databaseConnections: number | null;
  node: string;
  pid: number;
}

export interface PlatformDashboard {
  tenants: { total: number; byStatus: Record<string, number>; newLast30Days: number; activeLast7Days: number };
  subscriptions: { byStatus: Record<string, number>; byPlan: Record<string, number> };
  users: { total: number; activeLast30Days: number };
  revenue: { estimatedMonthly: number; currency: string; note: string };
  expiringSoon: { _id: string; name: string; plan: string; status: string; endsAt: string }[];
  topTenantsToday: { businessId: string; name: string; requests: number }[];
  system: SystemInfo;
}

export interface FeatureFlagRow {
  _id: string;
  key: string;
  description?: string | null;
  enabled: boolean;
  plans: string[];
  tenants: { businessId: string; enabled: boolean }[];
}

export interface PlatformSettings {
  productName: string;
  supportEmail: string | null;
  supportPhone: string | null;
  signupPlanKey: string;
  signupTrialDays: number;
  signupsOpen: boolean;
  renewalReminderDays: number[];
  maintenanceMessage: string | null;
  mobileMinBuild: number;
  mobileLatestBuild: number;
  mobileDownloadUrl: string | null;
  mobileReleaseNotes: string | null;
}

export interface StaffRow {
  _id: string;
  role: PlatformRole;
  active: boolean;
  userId: { _id: string; fullName: string; email: string; status: string } | null;
}

export const platformApi = {
  me: () => api<PlatformAccess>({ url: '/platform/me' }),
  dashboard: () => api<PlatformDashboard>({ url: '/platform/dashboard' }),
  system: () => api<SystemInfo>({ url: '/platform/system' }),

  tenants: (params: Params) => apiPage<TenantRow>('/platform/tenants', params),
  tenant: (id: string) => api<TenantDetail>({ url: `/platform/tenants/${id}` }),
  provision: (body: Body) => api<{ businessId: string; subdomain: string | null; url: string; ownerEmail: string; temporaryPassword: string; invited: boolean }>({ method: 'POST', url: '/platform/tenants', data: clean(body) }),
  updateTenant: (id: string, body: Body) => api<TenantDetail>({ method: 'PATCH', url: `/platform/tenants/${id}`, data: body }),
  setStatus: (id: string, status: TenantStatus, reason?: string) => api<TenantDetail>({ method: 'POST', url: `/platform/tenants/${id}/status`, data: { status, reason: reason || null } }),
  purge: (id: string, confirmName: string) => api<{ deleted: Record<string, number> }>({ method: 'POST', url: `/platform/tenants/${id}/purge`, data: { confirmName } }),
  setBranding: (id: string, body: TenantBranding) => api<TenantDetail>({ method: 'PUT', url: `/platform/tenants/${id}/branding`, data: body }),
  setDomain: (id: string, host: string | null) => api<unknown>({ method: 'PUT', url: `/platform/tenants/${id}/domain`, data: { host } }),
  verifyDomain: (id: string) => api<unknown>({ method: 'POST', url: `/platform/tenants/${id}/domain/verify` }),
  setLicense: (id: string, body: Body) => api<TenantDetail>({ method: 'PUT', url: `/platform/tenants/${id}/license`, data: body }),
  setSubscription: (id: string, body: Body) => api<unknown>({ method: 'PUT', url: `/platform/tenants/${id}/subscription`, data: body }),
  setTenantFlag: (id: string, key: string, enabled: boolean | null) => api<unknown>({ method: 'PUT', url: `/platform/tenants/${id}/flags/${key}`, data: { enabled } }),
  resetPassword: (id: string, userId: string) => api<{ temporaryPassword: string }>({ method: 'POST', url: `/platform/tenants/${id}/users/${userId}/reset-password` }),
  setMemberStatus: (id: string, memberId: string, active: boolean) => api<unknown>({ method: 'POST', url: `/platform/tenants/${id}/members/${memberId}/status`, data: { active } }),
  makeOwner: (id: string, memberId: string) => api<unknown>({ method: 'POST', url: `/platform/tenants/${id}/members/${memberId}/make-owner` }),

  plans: () => api<Plan[]>({ url: '/platform/plans' }),
  createPlan: (body: Body) => api<Plan>({ method: 'POST', url: '/platform/plans', data: body }),
  updatePlan: (key: string, body: Body) => api<Plan>({ method: 'PUT', url: `/platform/plans/${key}`, data: body }),
  deletePlan: (key: string) => api<unknown>({ method: 'DELETE', url: `/platform/plans/${key}` }),

  flags: () => api<FeatureFlagRow[]>({ url: '/platform/flags' }),
  saveFlag: (key: string, body: Body) => api<FeatureFlagRow>({ method: 'PUT', url: `/platform/flags/${key}`, data: body }),
  deleteFlag: (key: string) => api<unknown>({ method: 'DELETE', url: `/platform/flags/${key}` }),

  announcements: () => api<Announcement[]>({ url: '/platform/announcements' }),
  createAnnouncement: (body: Body) => api<Announcement>({ method: 'POST', url: '/platform/announcements', data: body }),
  updateAnnouncement: (id: string, body: Body) => api<Announcement>({ method: 'PUT', url: `/platform/announcements/${id}`, data: body }),
  deleteAnnouncement: (id: string) => api<unknown>({ method: 'DELETE', url: `/platform/announcements/${id}` }),

  settings: () => api<PlatformSettings>({ url: '/platform/settings' }),
  saveSettings: (body: Body) => api<PlatformSettings>({ method: 'PUT', url: '/platform/settings', data: body }),
  staff: () => api<{ staff: StaffRow[]; bootstrapEmails: string[] }>({ url: '/platform/staff' }),
  saveStaff: (body: Body) => api<{ staff: StaffRow[]; bootstrapEmails: string[] }>({ method: 'PUT', url: '/platform/staff', data: body }),
  audit: (params: Params) => apiPage<PlatformAuditRow>('/platform/audit', params),
};

/** Tenant side: own branding / domain and platform announcements. */
export const brandingApi = {
  get: () => api<{ whiteLabel: boolean; branding: TenantBranding; customDomain: CustomDomain | null }>({ url: '/branding' }),
  save: (body: TenantBranding) => api<{ whiteLabel: boolean; branding: TenantBranding; customDomain: CustomDomain | null }>({ method: 'PUT', url: '/branding', data: body }),
  setDomain: (host: string | null) => api<{ whiteLabel: boolean; branding: TenantBranding; customDomain: CustomDomain | null }>({ method: 'PUT', url: '/branding/domain', data: { host } }),
  verifyDomain: () => api<{ whiteLabel: boolean; branding: TenantBranding; customDomain: CustomDomain | null }>({ method: 'POST', url: '/branding/domain/verify' }),
  announcements: () => api<Announcement[]>({ url: '/announcements' }),
};
