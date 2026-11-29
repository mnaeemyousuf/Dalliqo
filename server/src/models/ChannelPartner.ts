import { Schema, model, type Types } from 'mongoose';
import { PARTNER_LEAD_STATUSES, PARTNER_STATUSES, type PartnerLeadStatus, type PartnerStatus } from '@recrm/shared';
import { tenantFields, tenantGuardPlugin } from './plugins/tenant';
import { syncFields, syncIndexes, type SyncDoc } from './plugins/sync';

/** An outside broker / dealer who sells the business's projects for a commission. */
export interface ChannelPartnerDoc extends SyncDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  partnerNo: string;
  name: string;
  firmName?: string | null;
  mobileNumber: string;
  email?: string | null;
  city?: string | null;
  /** Licence / registration (e.g. estate-agent licence, NTN). */
  registrationNo?: string | null;
  status: PartnerStatus;
  /** Overrides a project's default commission % for this partner (null = use the project's). */
  commissionPct?: number | null;
  /** Projects this partner may sell (empty = all published projects). */
  projectIds: Types.ObjectId[];
  notes?: string | null;
  /** Hash of the partner's portal token (the token itself is shown once). */
  portalTokenHash?: string | null;
  portalCreatedAt?: Date | null;
  portalLastOpenedAt?: Date | null;
  searchText: string;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const partnerSchema = new Schema<ChannelPartnerDoc>(
  {
    ...tenantFields,
    ...syncFields,
    partnerNo: { type: String, required: true, immutable: true },
    name: { type: String, required: true, maxlength: 120 },
    firmName: { type: String, maxlength: 160, default: null },
    mobileNumber: { type: String, required: true, maxlength: 20 },
    email: { type: String, maxlength: 160, default: null },
    city: { type: String, maxlength: 80, default: null },
    registrationNo: { type: String, maxlength: 80, default: null },
    status: { type: String, enum: PARTNER_STATUSES, default: 'ACTIVE' },
    commissionPct: { type: Number, min: 0, max: 20, default: null },
    projectIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Project' }], default: [] },
    notes: { type: String, maxlength: 2000, default: null },
    portalTokenHash: { type: String, default: null },
    portalCreatedAt: { type: Date, default: null },
    portalLastOpenedAt: { type: Date, default: null },
    searchText: { type: String, default: '' },
  },
  { timestamps: true, versionKey: false },
);
syncIndexes(partnerSchema);
partnerSchema.index({ businessId: 1, partnerNo: 1 }, { unique: true });
partnerSchema.index({ businessId: 1, mobileNumber: 1 });
partnerSchema.index({ portalTokenHash: 1 }, { unique: true, partialFilterExpression: { portalTokenHash: { $type: 'string' } } });
partnerSchema.plugin(tenantGuardPlugin);
export const ChannelPartner = model<ChannelPartnerDoc>('ChannelPartner', partnerSchema, 'channelPartners');

/**
 * A buyer a partner has registered for a project. While protected, no other partner can claim the
 * same buyer for the same project — the usual cause of commission disputes.
 */
export interface PartnerLeadDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  partnerId: Types.ObjectId;
  projectId: Types.ObjectId;
  clientId?: Types.ObjectId | null;
  name: string;
  mobileNumber: string;
  status: PartnerLeadStatus;
  protectedUntil: Date;
  visitedAt?: Date | null;
  unitId?: Types.ObjectId | null;
  notes?: string | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const leadSchema = new Schema<PartnerLeadDoc>(
  {
    ...tenantFields,
    partnerId: { type: Schema.Types.ObjectId, ref: 'ChannelPartner', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    name: { type: String, required: true, maxlength: 120 },
    mobileNumber: { type: String, required: true, maxlength: 20 },
    status: { type: String, enum: PARTNER_LEAD_STATUSES, default: 'REGISTERED' },
    protectedUntil: { type: Date, required: true },
    visitedAt: { type: Date, default: null },
    unitId: { type: Schema.Types.ObjectId, ref: 'ProjectUnit', default: null },
    notes: { type: String, maxlength: 1000, default: null },
  },
  { timestamps: true, versionKey: false },
);
leadSchema.index({ businessId: 1, projectId: 1, mobileNumber: 1, protectedUntil: -1 });
leadSchema.index({ businessId: 1, partnerId: 1, createdAt: -1 });
leadSchema.plugin(tenantGuardPlugin);
export const PartnerLead = model<PartnerLeadDoc>('PartnerLead', leadSchema, 'partnerLeads');
