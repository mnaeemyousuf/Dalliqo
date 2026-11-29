import { randomUUID } from 'node:crypto';
import { Schema, model, type Types } from 'mongoose';
import {
  PARTNER_PAYOUT_STATUSES,
  SIZE_UNITS,
  TRANSFER_STATUSES,
  UNIT_STATUSES,
  type PartnerPayoutStatus,
  type SizeUnit,
  type TransferStatus,
  type UnitStatus,
} from '@recrm/shared';
import { branchField, branchIndexes, tenantFields, tenantGuardPlugin } from './plugins/tenant';
import { syncFields, syncIndexes, type SyncDoc } from './plugins/sync';

export interface UnitTransferDoc {
  _id: string;
  transferNo: string;
  fromClientId: Types.ObjectId;
  toClientId: Types.ObjectId;
  status: TransferStatus;
  requestedAt: Date;
  completedAt?: Date | null;
  /** Developer's transfer fee. */
  fee: number;
  /** Price the file / unit changed hands at (for the market record). */
  price?: number | null;
  /** NDC (no-dues certificate) issued: every instalment due so far has been paid. */
  ndcIssued: boolean;
  documentsChecked: { cnic: boolean; biometric: boolean; affidavit: boolean; originalFile: boolean };
  notes?: string | null;
  by: Types.ObjectId;
}

/**
 * One sellable unit of a project (plot, apartment, shop…) — also the "file" in the file register:
 * the current holder, how they came to hold it (booking, then transfers) and what they still owe.
 */
export interface ProjectUnitDoc extends SyncDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  branchId: Types.ObjectId;
  projectId: Types.ObjectId;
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
  /** File / registration number given to the buyer (unique per project when set). */
  fileNo?: string | null;
  hold?: { clientId?: Types.ObjectId | null; partnerId?: Types.ObjectId | null; until: Date; note?: string | null; by: Types.ObjectId } | null;
  booking?: {
    clientId: Types.ObjectId;
    partnerId?: Types.ObjectId | null;
    bookedAt: Date;
    bookingAmount: number;
    agreedPrice: number;
    installmentPlanId?: Types.ObjectId | null;
    by: Types.ObjectId;
  } | null;
  /** Current holder (the buyer, or whoever it was last transferred to). */
  holderId?: Types.ObjectId | null;
  allotment?: { letterNo: string; date: Date; by: Types.ObjectId } | null;
  possession?: { date: Date; note?: string | null; by: Types.ObjectId } | null;
  partnerCommission?: { partnerId: Types.ObjectId; pct: number; amount: number; status: PartnerPayoutStatus; approvedAt?: Date | null; paidAt?: Date | null; transactionId?: Types.ObjectId | null } | null;
  transfers: UnitTransferDoc[];
  history: { _id: string; at: Date; from?: UnitStatus | null; to: UnitStatus; note?: string | null; by: Types.ObjectId }[];
  notes?: string | null;
  searchText: string;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const id = { type: String, default: () => randomUUID() };
const user = { type: Schema.Types.ObjectId, ref: 'User' };

const schema = new Schema<ProjectUnitDoc>(
  {
    ...tenantFields,
    ...syncFields,
    ...branchField,
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, immutable: true },
    unitNo: { type: String, required: true, maxlength: 40 },
    block: { type: String, maxlength: 60, default: null },
    floor: { type: String, maxlength: 20, default: null },
    unitTypeId: { type: String, default: null },
    size: { type: Number, min: 0, default: null },
    sizeUnit: { type: String, enum: SIZE_UNITS, default: null },
    premiumIds: { type: [String], default: [] },
    basePrice: { type: Number, min: 0, default: 0 },
    premiumAmount: { type: Number, min: 0, default: 0 },
    priceOverride: { type: Number, min: 0, default: null },
    totalPrice: { type: Number, min: 0, default: 0 },
    status: { type: String, enum: UNIT_STATUSES, default: 'AVAILABLE' },
    fileNo: { type: String, maxlength: 60, default: null },
    hold: {
      type: { _id: false, clientId: { type: Schema.Types.ObjectId, ref: 'Client' }, partnerId: { type: Schema.Types.ObjectId, ref: 'ChannelPartner' }, until: Date, note: String, by: user },
      default: null,
    },
    booking: {
      type: {
        _id: false,
        clientId: { type: Schema.Types.ObjectId, ref: 'Client' },
        partnerId: { type: Schema.Types.ObjectId, ref: 'ChannelPartner' },
        bookedAt: Date,
        bookingAmount: Number,
        agreedPrice: Number,
        installmentPlanId: { type: Schema.Types.ObjectId, ref: 'InstallmentPlan' },
        by: user,
      },
      default: null,
    },
    holderId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    allotment: { type: { _id: false, letterNo: String, date: Date, by: user }, default: null },
    possession: { type: { _id: false, date: Date, note: String, by: user }, default: null },
    partnerCommission: {
      type: {
        _id: false,
        partnerId: { type: Schema.Types.ObjectId, ref: 'ChannelPartner' },
        pct: Number,
        amount: Number,
        status: { type: String, enum: PARTNER_PAYOUT_STATUSES },
        approvedAt: Date,
        paidAt: Date,
        transactionId: { type: Schema.Types.ObjectId, ref: 'Transaction' },
      },
      default: null,
    },
    transfers: {
      type: [
        {
          _id: id,
          transferNo: { type: String, required: true },
          fromClientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true },
          toClientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true },
          status: { type: String, enum: TRANSFER_STATUSES, default: 'REQUESTED' },
          requestedAt: { type: Date, required: true },
          completedAt: { type: Date, default: null },
          fee: { type: Number, min: 0, default: 0 },
          price: { type: Number, min: 0, default: null },
          ndcIssued: { type: Boolean, default: false },
          documentsChecked: { cnic: { type: Boolean, default: false }, biometric: { type: Boolean, default: false }, affidavit: { type: Boolean, default: false }, originalFile: { type: Boolean, default: false } },
          notes: { type: String, maxlength: 1000, default: null },
          by: user,
        },
      ],
      default: [],
    },
    history: { type: [{ _id: id, at: Date, from: String, to: String, note: String, by: user }], default: [] },
    notes: { type: String, maxlength: 2000, default: null },
    searchText: { type: String, default: '' },
  },
  { timestamps: true, versionKey: false },
);

syncIndexes(schema);
branchIndexes(schema);
schema.index({ businessId: 1, projectId: 1, block: 1, unitNo: 1 }, { unique: true });
schema.index({ businessId: 1, projectId: 1, fileNo: 1 }, { unique: true, partialFilterExpression: { fileNo: { $type: 'string' } } });
schema.index({ businessId: 1, projectId: 1, status: 1 });
schema.index({ businessId: 1, status: 1, 'hold.until': 1 });
schema.index({ businessId: 1, holderId: 1 });
schema.index({ businessId: 1, 'booking.partnerId': 1 });
schema.plugin(tenantGuardPlugin);

export const ProjectUnit = model<ProjectUnitDoc>('ProjectUnit', schema, 'projectUnits');
