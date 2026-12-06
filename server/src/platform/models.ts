import { Schema, model, type Types } from 'mongoose';
import { ANNOUNCEMENT_LEVELS, MODULES, PLATFORM_ROLES, type AnnouncementLevel, type Module, type PlanLimits, type PlatformRole } from '@recrm/shared';

/**
 * Platform-level collections. These hold no tenant data and are not tenant-scoped (no businessId
 * guard): only the platform layer reads and writes them, behind platform permissions.
 */

const limitsSchema = {
  users: { type: Number, default: null },
  branches: { type: Number, default: null },
  storageMb: { type: Number, default: null },
  properties: { type: Number, default: null },
  clients: { type: Number, default: null },
  projects: { type: Number, default: null },
  apiRequestsPerDay: { type: Number, default: null },
  aiCallsPerMonth: { type: Number, default: null },
};

/* ───────────── Plans (dynamic licensing) ───────────── */

export interface AddOnDoc {
  key: string;
  name: string;
  priceMonthly: number;
  modules: Module[];
  /** Added on top of the plan's limits (e.g. +5 users). */
  limits: Partial<Record<keyof PlanLimits, number>>;
}

export interface PlanDoc {
  _id: Types.ObjectId;
  key: string;
  name: string;
  description?: string | null;
  modules: Module[];
  limits: PlanLimits;
  priceMonthly: number;
  priceAnnual: number;
  currency: string;
  trialDays: number;
  graceDays: number;
  /** Allows custom branding and a custom domain. */
  whiteLabel: boolean;
  /** Shown to businesses choosing a plan (hidden plans are assigned by staff). */
  isPublic: boolean;
  active: boolean;
  sortOrder: number;
  addOns: AddOnDoc[];
  createdAt: Date;
  updatedAt: Date;
}

const planSchema = new Schema<PlanDoc>(
  {
    key: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 40 },
    name: { type: String, required: true, maxlength: 80 },
    description: { type: String, maxlength: 500, default: null },
    modules: { type: [{ type: String, enum: MODULES }], default: [] },
    limits: limitsSchema,
    priceMonthly: { type: Number, min: 0, default: 0 },
    priceAnnual: { type: Number, min: 0, default: 0 },
    currency: { type: String, default: 'PKR', maxlength: 3 },
    trialDays: { type: Number, min: 0, max: 365, default: 30 },
    graceDays: { type: Number, min: 0, max: 90, default: 7 },
    whiteLabel: { type: Boolean, default: false },
    isPublic: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 100 },
    addOns: {
      type: [
        {
          _id: false,
          key: { type: String, required: true, maxlength: 40 },
          name: { type: String, required: true, maxlength: 80 },
          priceMonthly: { type: Number, min: 0, default: 0 },
          modules: { type: [{ type: String, enum: MODULES }], default: [] },
          limits: { type: Schema.Types.Mixed, default: {} },
        },
      ],
      default: [],
    },
  },
  { timestamps: true, versionKey: false },
);
planSchema.index({ active: 1, sortOrder: 1 });
export const Plan = model<PlanDoc>('Plan', planSchema, 'plans');

/* ───────────── Platform staff ───────────── */

export interface PlatformAdminDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  role: PlatformRole;
  active: boolean;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}
const adminSchema = new Schema<PlatformAdminDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    role: { type: String, enum: PLATFORM_ROLES, required: true },
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, versionKey: false },
);
export const PlatformAdmin = model<PlatformAdminDoc>('PlatformAdmin', adminSchema, 'platformAdmins');

/* ───────────── Platform audit ───────────── */

export interface PlatformAuditDoc {
  _id: Types.ObjectId;
  actorUserId: Types.ObjectId;
  actorEmail: string;
  action: string;
  businessId?: Types.ObjectId | null;
  businessName?: string | null;
  /** What changed (never secrets: passwords and tokens are left out by the callers). */
  details?: Record<string, unknown> | null;
  ip?: string | null;
  at: Date;
}
const auditSchema = new Schema<PlatformAuditDoc>(
  {
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorEmail: { type: String, required: true },
    action: { type: String, required: true, maxlength: 80 },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', default: null },
    businessName: { type: String, default: null },
    details: { type: Schema.Types.Mixed, default: null },
    ip: { type: String, default: null },
    at: { type: Date, default: () => new Date() },
  },
  { versionKey: false },
);
auditSchema.index({ at: -1 });
auditSchema.index({ businessId: 1, at: -1 });
auditSchema.index({ action: 1, at: -1 });
export const PlatformAudit = model<PlatformAuditDoc>('PlatformAudit', auditSchema, 'platformAuditLogs');

/* ───────────── Feature flags ───────────── */

export interface FeatureFlagDoc {
  _id: Types.ObjectId;
  key: string;
  description?: string | null;
  /** Default for every tenant. */
  enabled: boolean;
  /** Tenant-specific values (businessId → on/off) override the default. */
  tenants: { businessId: Types.ObjectId; enabled: boolean }[];
  /** Only these plans get the flag (empty = all plans). */
  plans: string[];
  updatedAt: Date;
  createdAt: Date;
}
const flagSchema = new Schema<FeatureFlagDoc>(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 60 },
    description: { type: String, maxlength: 300, default: null },
    enabled: { type: Boolean, default: false },
    tenants: { type: [{ _id: false, businessId: { type: Schema.Types.ObjectId, ref: 'Business' }, enabled: Boolean }], default: [] },
    plans: { type: [String], default: [] },
  },
  { timestamps: true, versionKey: false },
);
export const FeatureFlag = model<FeatureFlagDoc>('FeatureFlag', flagSchema, 'featureFlags');

/* ───────────── Announcements ───────────── */

export interface AnnouncementDoc {
  _id: Types.ObjectId;
  title: string;
  body: string;
  level: AnnouncementLevel;
  linkUrl?: string | null;
  linkLabel?: string | null;
  /** Who sees it: everyone, or only these plans / tenants. */
  plans: string[];
  businessIds: Types.ObjectId[];
  startsAt?: Date | null;
  endsAt?: Date | null;
  active: boolean;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const announcementSchema = new Schema<AnnouncementDoc>(
  {
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, required: true, maxlength: 2000 },
    level: { type: String, enum: ANNOUNCEMENT_LEVELS, default: 'INFO' },
    linkUrl: { type: String, maxlength: 500, default: null },
    linkLabel: { type: String, maxlength: 60, default: null },
    plans: { type: [String], default: [] },
    businessIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Business' }], default: [] },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, versionKey: false },
);
announcementSchema.index({ active: 1, startsAt: 1, endsAt: 1 });
export const Announcement = model<AnnouncementDoc>('Announcement', announcementSchema, 'announcements');

/* ───────────── Global settings (one document) ───────────── */

export interface PlatformSettingsDoc {
  _id: string;
  /** Product name shown where no tenant branding applies. */
  productName: string;
  supportEmail?: string | null;
  supportPhone?: string | null;
  /** Plan and trial for self-service sign-ups. */
  signupPlanKey: string;
  signupTrialDays: number;
  signupsOpen: boolean;
  /** Days before the end of a trial / paid period when the owner is reminded. */
  renewalReminderDays: number[];
  /** Shown on the sign-in page of every tenant (planned maintenance etc.). */
  maintenanceMessage?: string | null;
  /** Mobile app versions (build numbers): below min the app must update; below latest it offers to. */
  mobileMinBuild: number;
  mobileLatestBuild: number;
  mobileDownloadUrl?: string | null;
  mobileReleaseNotes?: string | null;
  updatedBy?: Types.ObjectId | null;
  updatedAt?: Date;
}
const settingsSchema = new Schema<PlatformSettingsDoc>(
  {
    _id: { type: String, default: 'global' },
    productName: { type: String, default: 'Stateown', maxlength: 80 },
    supportEmail: { type: String, maxlength: 160, default: null },
    supportPhone: { type: String, maxlength: 40, default: null },
    signupPlanKey: { type: String, default: 'ENTERPRISE' },
    signupTrialDays: { type: Number, min: 0, max: 365, default: 30 },
    signupsOpen: { type: Boolean, default: true },
    renewalReminderDays: { type: [Number], default: [7, 3, 1] },
    maintenanceMessage: { type: String, maxlength: 500, default: null },
    mobileMinBuild: { type: Number, min: 0, default: 0 },
    mobileLatestBuild: { type: Number, min: 0, default: 0 },
    mobileDownloadUrl: { type: String, maxlength: 500, default: null },
    mobileReleaseNotes: { type: String, maxlength: 1000, default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: { createdAt: false, updatedAt: true }, versionKey: false },
);
export const PlatformSettings = model<PlatformSettingsDoc>('PlatformSettings', settingsSchema, 'platformSettings');

/* ───────────── Usage counters (per tenant, per day / month) ───────────── */

/**
 * Counters for quotas and the platform's per-tenant consumption view. Requests are aggregated in
 * memory and flushed in bulk (see usageService), so counting costs no extra write per request.
 */
export interface UsageCounterDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  /** e.g. "api:2026-12-01", "requests:2026-12-01", "ai:2026-12". */
  key: string;
  count: number;
  updatedAt: Date;
}
const usageSchema = new Schema<UsageCounterDoc>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    key: { type: String, required: true },
    count: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: false, updatedAt: true }, versionKey: false },
);
usageSchema.index({ businessId: 1, key: 1 }, { unique: true });
usageSchema.index({ key: 1 });
// Day counters are useless after ~400 days.
usageSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 400 * 86_400 });
export const UsageCounter = model<UsageCounterDoc>('UsageCounter', usageSchema, 'usageCounters');

/* ───────────── Distributed rate limit buckets ───────────── */

/** Shared by every app instance, so limits hold when the API runs on several machines. */
export interface RateBucketDoc {
  _id: string;
  hits: number;
  resetAt: Date;
}
const rateSchema = new Schema<RateBucketDoc>({ _id: String, hits: { type: Number, default: 0 }, resetAt: { type: Date, required: true } }, { versionKey: false });
rateSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });
export const RateBucket = model<RateBucketDoc>('RateBucket', rateSchema, 'rateBuckets');
