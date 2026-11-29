import { randomUUID } from 'node:crypto';
import { Schema, model, type Types } from 'mongoose';
import {
  APPROVAL_AUTHORITIES,
  APPROVAL_TYPES,
  PREMIUM_KINDS,
  PROJECT_APPROVAL_STATUSES,
  PROJECT_STATUSES,
  PROJECT_TYPES,
  UNIT_CATEGORIES,
  SIZE_UNITS,
  type ApprovalAuthority,
  type ApprovalType,
  type SizeUnit,
  type PremiumKind,
  type ProjectApprovalStatus,
  type ProjectStatus,
  type ProjectType,
  type UnitCategory,
} from '@recrm/shared';
import { branchField, branchIndexes, tenantFields, tenantGuardPlugin } from './plugins/tenant';
import { syncFields, syncIndexes, type SyncDoc } from './plugins/sync';

export interface ApprovalDoc {
  _id: string;
  authority: ApprovalAuthority;
  type: ApprovalType;
  status: ProjectApprovalStatus;
  referenceNo?: string | null;
  issuedAt?: Date | null;
  expiresAt?: Date | null;
  notes?: string | null;
  documentId?: Types.ObjectId | null;
}

export interface UnitTypeDoc {
  _id: string;
  name: string;
  category: UnitCategory;
  size: number;
  sizeUnit: SizeUnit;
  bedrooms?: number | null;
  bathrooms?: number | null;
  /** Price of a unit of this type before premiums. */
  basePrice: number;
}

export interface PremiumDoc {
  _id: string;
  name: string;
  kind: PremiumKind;
  value: number;
}

export interface MilestoneDoc {
  _id: string;
  title: string;
  plannedDate?: Date | null;
  completedAt?: Date | null;
  progressPct: number;
  weight: number;
  /** Shown to buyers on the website and in their portal. */
  shared: boolean;
  updates: { _id: string; date: Date; note: string; progressPct: number; photoUrls: string[]; by: Types.ObjectId }[];
}

export interface PaymentPlanTemplateDoc {
  _id: string;
  name: string;
  downPct: number;
  possessionPct: number;
  months: number;
  everyMonths: number;
}

/** A developer's project (society, tower, commercial building) whose units are sold off-plan or ready. */
export interface ProjectDoc extends SyncDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  branchId: Types.ObjectId;
  code: string;
  name: string;
  type: ProjectType;
  status: ProjectStatus;
  /** The developer's name when the agency markets someone else's project (empty = the business itself). */
  developerName?: string | null;
  city?: string | null;
  address?: string | null;
  location?: { lat: number; lng: number } | null;
  description?: string | null;
  launchDate?: Date | null;
  possessionDate?: Date | null;
  totalLandSize?: number | null;
  totalLandUnit?: SizeUnit | null;
  coverUrl?: string | null;
  galleryUrls: string[];
  amenities: string[];
  approvals: ApprovalDoc[];
  unitTypes: UnitTypeDoc[];
  premiums: PremiumDoc[];
  paymentPlans: PaymentPlanTemplateDoc[];
  milestones: MilestoneDoc[];
  progressPct: number;
  /** Escrow account buyers' money goes into (shown to buyers; the account number is masked publicly). */
  escrow?: { bankName?: string | null; accountTitle?: string | null; accountNumber?: string | null } | null;
  holdHours: number;
  /** Channel partners: default commission % and volume slabs. */
  partnerCommissionPct: number;
  partnerSlabs: { minBookings: number; pct: number }[];
  leadProtectionDays: number;
  /** On the agency website. */
  published: boolean;
  slug?: string | null;
  /** Denormalised unit counts by status (refreshed on every unit change). */
  stats: { total: number; available: number; held: number; sold: number; blocked: number; bookedValue: number };
  searchText: string;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const id = { type: String, default: () => randomUUID() };

const schema = new Schema<ProjectDoc>(
  {
    ...tenantFields,
    ...syncFields,
    ...branchField,
    code: { type: String, required: true, immutable: true },
    name: { type: String, required: true, maxlength: 160 },
    type: { type: String, enum: PROJECT_TYPES, required: true },
    status: { type: String, enum: PROJECT_STATUSES, default: 'PLANNING' },
    developerName: { type: String, maxlength: 160, default: null },
    city: { type: String, maxlength: 80, default: null },
    address: { type: String, maxlength: 300, default: null },
    location: { type: { _id: false, lat: Number, lng: Number }, default: null },
    description: { type: String, maxlength: 5000, default: null },
    launchDate: { type: Date, default: null },
    possessionDate: { type: Date, default: null },
    totalLandSize: { type: Number, min: 0, default: null },
    totalLandUnit: { type: String, enum: SIZE_UNITS, default: null },
    coverUrl: { type: String, maxlength: 1000, default: null },
    galleryUrls: { type: [String], default: [] },
    amenities: { type: [String], default: [] },
    approvals: {
      type: [
        {
          _id: id,
          authority: { type: String, enum: APPROVAL_AUTHORITIES, required: true },
          type: { type: String, enum: APPROVAL_TYPES, required: true },
          status: { type: String, enum: PROJECT_APPROVAL_STATUSES, default: 'APPLIED' },
          referenceNo: { type: String, maxlength: 120, default: null },
          issuedAt: { type: Date, default: null },
          expiresAt: { type: Date, default: null },
          notes: { type: String, maxlength: 1000, default: null },
          documentId: { type: Schema.Types.ObjectId, ref: 'FileAsset', default: null },
        },
      ],
      default: [],
    },
    unitTypes: {
      type: [
        {
          _id: id,
          name: { type: String, required: true, maxlength: 120 },
          category: { type: String, enum: UNIT_CATEGORIES, required: true },
          size: { type: Number, required: true, min: 0 },
          sizeUnit: { type: String, enum: SIZE_UNITS, required: true },
          bedrooms: { type: Number, min: 0, default: null },
          bathrooms: { type: Number, min: 0, default: null },
          basePrice: { type: Number, required: true, min: 0 },
        },
      ],
      default: [],
    },
    premiums: { type: [{ _id: id, name: { type: String, required: true, maxlength: 80 }, kind: { type: String, enum: PREMIUM_KINDS, required: true }, value: { type: Number, required: true, min: 0 } }], default: [] },
    paymentPlans: {
      type: [
        {
          _id: id,
          name: { type: String, required: true, maxlength: 120 },
          downPct: { type: Number, min: 0, max: 100, required: true },
          possessionPct: { type: Number, min: 0, max: 100, default: 0 },
          months: { type: Number, min: 1, max: 240, required: true },
          everyMonths: { type: Number, min: 1, max: 12, default: 1 },
        },
      ],
      default: [],
    },
    milestones: {
      type: [
        {
          _id: id,
          title: { type: String, required: true, maxlength: 160 },
          plannedDate: { type: Date, default: null },
          completedAt: { type: Date, default: null },
          progressPct: { type: Number, min: 0, max: 100, default: 0 },
          weight: { type: Number, min: 1, max: 100, default: 1 },
          shared: { type: Boolean, default: true },
          updates: {
            type: [{ _id: id, date: { type: Date, required: true }, note: { type: String, maxlength: 2000, required: true }, progressPct: { type: Number, min: 0, max: 100 }, photoUrls: { type: [String], default: [] }, by: { type: Schema.Types.ObjectId, ref: 'User' } }],
            default: [],
          },
        },
      ],
      default: [],
    },
    progressPct: { type: Number, min: 0, max: 100, default: 0 },
    escrow: { type: { _id: false, bankName: String, accountTitle: String, accountNumber: String }, default: null },
    holdHours: { type: Number, min: 1, max: 720, default: 48 },
    partnerCommissionPct: { type: Number, min: 0, max: 20, default: 2 },
    partnerSlabs: { type: [{ _id: false, minBookings: { type: Number, min: 1 }, pct: { type: Number, min: 0, max: 20 } }], default: [] },
    leadProtectionDays: { type: Number, min: 1, max: 365, default: 60 },
    published: { type: Boolean, default: false },
    slug: { type: String, maxlength: 80, default: null },
    stats: {
      total: { type: Number, default: 0 },
      available: { type: Number, default: 0 },
      held: { type: Number, default: 0 },
      sold: { type: Number, default: 0 },
      blocked: { type: Number, default: 0 },
      bookedValue: { type: Number, default: 0 },
    },
    searchText: { type: String, default: '' },
  },
  { timestamps: true, versionKey: false },
);

syncIndexes(schema);
branchIndexes(schema);
schema.index({ businessId: 1, code: 1 }, { unique: true });
schema.index({ businessId: 1, slug: 1 }, { unique: true, partialFilterExpression: { slug: { $type: 'string' } } });
schema.index({ businessId: 1, deletedAt: 1, status: 1 });
schema.index({ businessId: 1, published: 1, deletedAt: 1 });
schema.plugin(tenantGuardPlugin);

export const Project = model<ProjectDoc>('Project', schema, 'projects');
