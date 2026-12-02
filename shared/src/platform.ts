/**
 * The SaaS platform layer: platform staff (super admins), licensing defaults, feature flags,
 * announcements and white-label branding. Tenant (business) permissions live in permissions.ts;
 * these are a separate, platform-wide set that no tenant role can ever hold.
 */
import type { Module, PlanLimits } from './plans';

/* ───────────── Platform staff ───────────── */

export const PLATFORM_ROLES = ['SUPER_ADMIN', 'OPERATIONS', 'BILLING', 'SUPPORT', 'VIEWER'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const PLATFORM_PERMISSIONS = {
  DASHBOARD: 'platform:dashboard',
  TENANTS_READ: 'platform:tenants:read',
  /** Create (provision), edit, brand, suspend and reactivate tenants. */
  TENANTS_MANAGE: 'platform:tenants:manage',
  /** Close tenants and purge closed tenants' data. */
  TENANTS_DELETE: 'platform:tenants:delete',
  /** Reset tenant users' passwords, change the tenant owner. */
  TENANT_USERS_MANAGE: 'platform:tenant-users:manage',
  /** Plans, licences, subscriptions, payments. */
  BILLING_MANAGE: 'platform:billing:manage',
  FLAGS_MANAGE: 'platform:flags:manage',
  ANNOUNCEMENTS_MANAGE: 'platform:announcements:manage',
  SETTINGS_MANAGE: 'platform:settings:manage',
  /** Add or remove platform staff. */
  STAFF_MANAGE: 'platform:staff:manage',
  AUDIT_READ: 'platform:audit:read',
  SYSTEM_READ: 'platform:system:read',
} as const;
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[keyof typeof PLATFORM_PERMISSIONS];
export const ALL_PLATFORM_PERMISSIONS = Object.freeze(Object.values(PLATFORM_PERMISSIONS)) as readonly PlatformPermission[];

const PP = PLATFORM_PERMISSIONS;
export const PLATFORM_ROLE_PERMISSIONS: Record<PlatformRole, readonly PlatformPermission[]> = {
  SUPER_ADMIN: ALL_PLATFORM_PERMISSIONS,
  OPERATIONS: [PP.DASHBOARD, PP.TENANTS_READ, PP.TENANTS_MANAGE, PP.TENANT_USERS_MANAGE, PP.FLAGS_MANAGE, PP.ANNOUNCEMENTS_MANAGE, PP.AUDIT_READ, PP.SYSTEM_READ],
  BILLING: [PP.DASHBOARD, PP.TENANTS_READ, PP.BILLING_MANAGE, PP.AUDIT_READ],
  SUPPORT: [PP.DASHBOARD, PP.TENANTS_READ, PP.TENANT_USERS_MANAGE, PP.AUDIT_READ, PP.SYSTEM_READ],
  VIEWER: [PP.DASHBOARD, PP.TENANTS_READ, PP.AUDIT_READ],
};

/* ───────────── Tenants ───────────── */

/** ACTIVE: normal. SUSPENDED: nobody can sign in (data kept). CLOSED: off-boarded, data kept until purged. */
export const TENANT_STATUSES = ['ACTIVE', 'SUSPENDED', 'CLOSED'] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

/** The plan new self-service sign-ups start on when platform settings don't say otherwise. */
export interface PlanSeed {
  key: string;
  name: string;
  description: string;
  modules: Module[];
  limits: PlanLimits;
  priceMonthly: number;
  priceAnnual: number;
  trialDays: number;
  graceDays: number;
  whiteLabel: boolean;
  isPublic: boolean;
  sortOrder: number;
}

const ALL_MODULES: Module[] = ['crm', 'matching', 'deals', 'reports', 'agreements', 'finance', 'branches', 'automation', 'marketing', 'rentals', 'projects', 'ai', 'api', 'portfolio', 'association'];

/** Created once on a new installation (never overwrites a plan staff have edited). */
export const DEFAULT_PLAN_SEEDS: readonly PlanSeed[] = [
  { key: 'FREE', name: 'Free', description: 'One agent getting started.', modules: ['crm', 'matching'], limits: { users: 1, branches: 1, storageMb: 512, properties: 100, clients: 200, projects: 0, apiRequestsPerDay: 0, aiCallsPerMonth: 0 }, priceMonthly: 0, priceAnnual: 0, trialDays: 0, graceDays: 0, whiteLabel: false, isPublic: true, sortOrder: 0 },
  { key: 'STARTER', name: 'Starter', description: 'Small agency: clients, listings and matching.', modules: ['crm', 'matching'], limits: { users: 2, branches: 1, storageMb: 2_048, properties: 1_000, clients: 2_000, projects: 0, apiRequestsPerDay: 0, aiCallsPerMonth: 0 }, priceMonthly: 2_999, priceAnnual: 29_990, trialDays: 14, graceDays: 7, whiteLabel: false, isPublic: true, sortOrder: 10 },
  { key: 'PROFESSIONAL', name: 'Professional', description: 'Deals, commission, reports and agreements.', modules: ['crm', 'matching', 'deals', 'reports', 'agreements'], limits: { users: 10, branches: 1, storageMb: 10_240, properties: 10_000, clients: 20_000, projects: 0, apiRequestsPerDay: 0, aiCallsPerMonth: 0 }, priceMonthly: 7_999, priceAnnual: 79_990, trialDays: 14, graceDays: 7, whiteLabel: false, isPublic: true, sortOrder: 20 },
  { key: 'BUSINESS', name: 'Business', description: 'Finance, branches, rentals, marketing, projects and automation.', modules: ['crm', 'matching', 'deals', 'reports', 'agreements', 'finance', 'branches', 'automation', 'marketing', 'rentals', 'projects', 'portfolio'], limits: { users: 50, branches: 10, storageMb: 51_200, properties: null, clients: null, projects: 20, apiRequestsPerDay: 0, aiCallsPerMonth: 0 }, priceMonthly: 19_999, priceAnnual: 199_990, trialDays: 14, graceDays: 7, whiteLabel: false, isPublic: true, sortOrder: 30 },
  { key: 'ENTERPRISE', name: 'Enterprise', description: 'Everything, with AI and API access.', modules: ALL_MODULES, limits: { users: null, branches: null, storageMb: null, properties: null, clients: null, projects: null, apiRequestsPerDay: 50_000, aiCallsPerMonth: 3_000 }, priceMonthly: 49_999, priceAnnual: 499_990, trialDays: 14, graceDays: 7, whiteLabel: true, isPublic: true, sortOrder: 40 },
  { key: 'WHITE_LABEL', name: 'Custom white-label', description: 'Your brand, your domain, custom limits and pricing.', modules: ALL_MODULES, limits: { users: null, branches: null, storageMb: null, properties: null, clients: null, projects: null, apiRequestsPerDay: 200_000, aiCallsPerMonth: 10_000 }, priceMonthly: 0, priceAnnual: 0, trialDays: 30, graceDays: 14, whiteLabel: true, isPublic: false, sortOrder: 50 },
];

/** Licence overrides one tenant gets on top of its plan (custom licence / add-ons). */
export interface LicenseOverride {
  addModules?: Module[];
  removeModules?: Module[];
  limits?: Partial<Record<keyof PlanLimits, number | null>>;
  /** Agreed price for this tenant (informational: billing happens outside the app). */
  customPriceMonthly?: number | null;
  note?: string | null;
}

/* ───────────── Feature flags ───────────── */

/**
 * Switches read at run time (no redeploy). A flag has a global default; platform staff can turn it
 * on or off for single tenants. The keys below are wired into the code; staff can also create
 * others (for features being rolled out).
 */
export const FEATURE_FLAGS = {
  AI_ASSISTANT: 'ai_assistant',
  PUBLIC_PROJECTS: 'public_projects',
  PARTNER_PORTAL: 'partner_portal',
  BUYER_ALERTS: 'buyer_alerts',
  PORTAL_MAINTENANCE: 'portal_maintenance',
  SELF_SIGNUP: 'self_signup',
} as const;

export const DEFAULT_FLAGS: readonly { key: string; description: string; enabled: boolean }[] = [
  { key: FEATURE_FLAGS.AI_ASSISTANT, description: 'AI assistant, listing descriptions and lead briefs', enabled: true },
  { key: FEATURE_FLAGS.PUBLIC_PROJECTS, description: 'Developer project pages on agency websites', enabled: true },
  { key: FEATURE_FLAGS.PARTNER_PORTAL, description: 'Channel partner portal links', enabled: true },
  { key: FEATURE_FLAGS.BUYER_ALERTS, description: 'New-listing e-mail alerts for buyers', enabled: true },
  { key: FEATURE_FLAGS.PORTAL_MAINTENANCE, description: 'Repair requests from client and owner portals', enabled: true },
];

/* ───────────── Announcements ───────────── */

export const ANNOUNCEMENT_LEVELS = ['INFO', 'SUCCESS', 'WARNING', 'CRITICAL'] as const;
export type AnnouncementLevel = (typeof ANNOUNCEMENT_LEVELS)[number];

export interface AnnouncementView {
  _id: string;
  title: string;
  body: string;
  level: AnnouncementLevel;
  linkUrl?: string | null;
  linkLabel?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
}

/* ───────────── White-label branding ───────────── */

export interface Branding {
  /** Name shown instead of the business name (e.g. the white-label product name). */
  displayName?: string | null;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  /** #RRGGBB */
  primaryColor?: string | null;
  accentColor?: string | null;
  loginTitle?: string | null;
  loginSubtitle?: string | null;
  /** Sender name on e-mails (the address stays the platform's). */
  emailFromName?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  /** Hide "Powered by …" on the website, portals and PDFs. */
  hidePoweredBy?: boolean;
}

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** "#1D4ED8" → "29 78 216" (the format the web theme's CSS variables use). */
export function hexToRgbTriplet(hex: string): string | null {
  if (!HEX_COLOR.test(hex)) return null;
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/** Lightens (amount > 0) or darkens (amount < 0) a colour by mixing with white or black. */
export function shadeHex(hex: string, amount: number): string {
  if (!HEX_COLOR.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** Text colour that stays readable on a background (WCAG relative luminance). */
export function readableOn(hex: string): '#FFFFFF' | '#0F172A' {
  if (!HEX_COLOR.test(hex)) return '#FFFFFF';
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return (1.05 / (L + 0.05)) >= 4.5 ? '#FFFFFF' : '#0F172A';
}
