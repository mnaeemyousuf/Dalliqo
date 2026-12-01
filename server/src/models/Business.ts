import { Schema, model, type Types } from 'mongoose';
import { BILLING_CYCLES, MODULES, SUBSCRIPTION_STATUSES, SIZE_UNITS, TENANT_STATUSES, type BillingCycle, type Branding, type LicenseOverride, type PlanKey, type SizeUnit, type SubscriptionStatus } from '@recrm/shared';

export const BUSINESS_STATUSES = TENANT_STATUSES;

export const BILLING_EVENT_TYPES = ['TRIAL_STARTED', 'UPGRADE_REQUESTED', 'PLAN_CHANGED', 'PAYMENT_RECORDED', 'CANCELLED', 'LICENSE_CHANGED', 'EXPIRED', 'RENEWAL_REMINDER'] as const;

export interface BillingEvent {
  _id: Types.ObjectId;
  type: (typeof BILLING_EVENT_TYPES)[number];
  plan: PlanKey;
  cycle?: BillingCycle | null;
  amount?: number | null;
  reference?: string | null;
  note?: string | null;
  periodEnd?: Date | null;
  by?: Types.ObjectId | null;
  at: Date;
}

/** Public agency website (listings + inquiry form) at /w/<slug>. */
export interface WebsiteSettings {
  enabled: boolean;
  slug?: string | null;
  tagline?: string | null;
  about?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  /** Show the listing agents (name + WhatsApp) on listing pages. */
  showAgents: boolean;
}

/** WhatsApp Business Cloud API: the business's phone number registered under the platform's Meta app. */
export interface WhatsAppSettings {
  phoneNumberId?: string | null;
  displayNumber?: string | null;
  /** WhatsApp Business Account id — needed to read the approved message templates. */
  businessAccountId?: string | null;
  /** Approved templates, synced from Meta (needed to message someone outside the 24-hour window). */
  templates?: WhatsAppTemplate[];
  templatesSyncedAt?: Date | null;
}

export interface WhatsAppTemplate {
  name: string;
  language: string;
  category: string;
  body: string;
  /** Number of {{n}} placeholders in the body. */
  params: number;
}

/** What clients and owners can see / do in their portal (agency-controlled). */
export interface PortalSettings {
  showMatches: boolean;
  allowPreferenceUpdates: boolean;
  allowVisitRequests: boolean;
  showDocuments: boolean;
  showOwnerInquiries: boolean;
  showOwnerOffers: boolean;
  allowOwnerAvailabilityUpdates: boolean;
}
export const DEFAULT_PORTAL_SETTINGS: PortalSettings = { showMatches: true, allowPreferenceUpdates: true, allowVisitRequests: true, showDocuments: true, showOwnerInquiries: true, showOwnerOffers: true, allowOwnerAvailabilityUpdates: true };

export interface SubscriptionDoc {
  plan: PlanKey;
  status: SubscriptionStatus;
  cycle?: BillingCycle | null;
  trialEndsAt?: Date | null;
  currentPeriodEnd?: Date | null;
  /** Custom licence for this tenant: modules and limits on top of (or instead of) the plan's. */
  license?: LicenseOverride & { addOns?: string[] };
  /** Renewal reminders already sent for the current period (days-before values). */
  remindersSent?: number[];
  history: BillingEvent[];
}

/** The tenant. Its _id is the businessId stamped on every tenant document. */
export interface BusinessDoc {
  _id: Types.ObjectId;
  name: string;
  /** The agency's own address when sold as SaaS: <subdomain>.<TENANT_BASE_DOMAIN>. */
  subdomain?: string | null;
  ownerUserId: Types.ObjectId;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  country: string;
  currency: string;
  timezone: string;
  defaultSizeUnit: SizeUnit;
  status: (typeof BUSINESS_STATUSES)[number];
  statusReason?: string | null;
  statusChangedAt?: Date | null;
  subscription?: SubscriptionDoc;
  /** White-label identity (who may edit it depends on the plan). */
  branding?: Branding;
  /** The tenant's own domain (e.g. crm.agency.pk), served once its DNS record is verified. */
  customDomain?: { host: string; token: string; verifiedAt?: Date | null } | null;
  /** Seen from the last request of any member (platform usage view). */
  lastActiveAt?: Date | null;
  /** How this tenant was created. */
  provisionedBy?: Types.ObjectId | null;
  website?: WebsiteSettings;
  portal?: Partial<PortalSettings>;
  whatsapp?: WhatsAppSettings;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const businessSchema = new Schema<BusinessDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    subdomain: { type: String, trim: true, lowercase: true, maxlength: 40, default: null },
    ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    address: { type: String, trim: true, maxlength: 500 },
    city: { type: String, trim: true, maxlength: 100 },
    country: { type: String, default: 'PK', maxlength: 2 },
    currency: { type: String, default: 'PKR', maxlength: 3 },
    timezone: { type: String, default: 'Asia/Karachi' },
    defaultSizeUnit: { type: String, enum: SIZE_UNITS, default: 'SQ_YARD' },
    status: { type: String, enum: BUSINESS_STATUSES, default: 'ACTIVE' },
    statusReason: { type: String, maxlength: 300, default: null },
    statusChangedAt: { type: Date, default: null },
    branding: {
      displayName: { type: String, trim: true, maxlength: 80, default: null },
      logoUrl: { type: String, trim: true, maxlength: 1000, default: null },
      faviconUrl: { type: String, trim: true, maxlength: 1000, default: null },
      primaryColor: { type: String, trim: true, maxlength: 7, default: null },
      accentColor: { type: String, trim: true, maxlength: 7, default: null },
      loginTitle: { type: String, trim: true, maxlength: 80, default: null },
      loginSubtitle: { type: String, trim: true, maxlength: 200, default: null },
      emailFromName: { type: String, trim: true, maxlength: 80, default: null },
      supportEmail: { type: String, trim: true, lowercase: true, maxlength: 160, default: null },
      supportPhone: { type: String, trim: true, maxlength: 40, default: null },
      hidePoweredBy: { type: Boolean, default: false },
    },
    customDomain: { type: { _id: false, host: String, token: String, verifiedAt: Date }, default: null },
    lastActiveAt: { type: Date, default: null },
    provisionedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    // Businesses created before plans existed have no subscription and are treated as ENTERPRISE/ACTIVE
    // (migration 004 writes that explicitly).
    subscription: {
      plan: { type: String, maxlength: 40 },
      status: { type: String, enum: SUBSCRIPTION_STATUSES },
      license: {
        addModules: { type: [{ type: String, enum: MODULES }], default: undefined },
        removeModules: { type: [{ type: String, enum: MODULES }], default: undefined },
        limits: { type: Schema.Types.Mixed, default: undefined },
        addOns: { type: [String], default: undefined },
        customPriceMonthly: { type: Number, default: undefined },
        note: { type: String, maxlength: 500, default: undefined },
      },
      remindersSent: { type: [Number], default: [] },
      cycle: { type: String, enum: [...BILLING_CYCLES, null], default: null },
      trialEndsAt: { type: Date, default: null },
      currentPeriodEnd: { type: Date, default: null },
      history: {
        type: [
          {
            type: { type: String, enum: BILLING_EVENT_TYPES, required: true },
            plan: { type: String, maxlength: 40, required: true },
            cycle: { type: String, enum: [...BILLING_CYCLES, null], default: null },
            amount: { type: Number, default: null },
            reference: { type: String, maxlength: 120, default: null },
            note: { type: String, maxlength: 500, default: null },
            periodEnd: { type: Date, default: null },
            by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
            at: { type: Date, required: true },
          },
        ],
        default: [],
      },
    },
    website: {
      enabled: { type: Boolean, default: false },
      slug: { type: String, trim: true, lowercase: true, maxlength: 60, default: null },
      tagline: { type: String, trim: true, maxlength: 160, default: null },
      about: { type: String, trim: true, maxlength: 3000, default: null },
      phone: { type: String, trim: true, maxlength: 20, default: null },
      whatsapp: { type: String, trim: true, maxlength: 20, default: null },
      email: { type: String, trim: true, lowercase: true, maxlength: 200, default: null },
      showAgents: { type: Boolean, default: true },
    },
    portal: {
      showMatches: { type: Boolean, default: true },
      allowPreferenceUpdates: { type: Boolean, default: true },
      allowVisitRequests: { type: Boolean, default: true },
      showDocuments: { type: Boolean, default: true },
      showOwnerInquiries: { type: Boolean, default: true },
      showOwnerOffers: { type: Boolean, default: true },
      allowOwnerAvailabilityUpdates: { type: Boolean, default: true },
    },
    whatsapp: {
      phoneNumberId: { type: String, trim: true, maxlength: 40, default: null },
      displayNumber: { type: String, trim: true, maxlength: 20, default: null },
      businessAccountId: { type: String, trim: true, maxlength: 40, default: null },
      templates: { type: [{ _id: false, name: String, language: String, category: String, body: String, params: Number }], default: [] },
      templatesSyncedAt: { type: Date, default: null },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, versionKey: false },
);

businessSchema.index({ ownerUserId: 1 });
businessSchema.index({ 'customDomain.host': 1 }, { unique: true, partialFilterExpression: { 'customDomain.host': { $type: 'string' } } });
businessSchema.index({ status: 1, 'subscription.status': 1 });
businessSchema.index({ 'subscription.currentPeriodEnd': 1 });
businessSchema.index({ 'subscription.trialEndsAt': 1 });
businessSchema.index({ subdomain: 1 }, { unique: true, partialFilterExpression: { subdomain: { $type: 'string' } } });
businessSchema.index({ 'website.slug': 1 }, { unique: true, partialFilterExpression: { 'website.slug': { $type: 'string' } } });
businessSchema.index({ 'whatsapp.phoneNumberId': 1 }, { partialFilterExpression: { 'whatsapp.phoneNumberId': { $type: 'string' } } });

export const Business = model<BusinessDoc>('Business', businessSchema);
