import { randomUUID } from 'node:crypto';
import { Schema, model, type Types } from 'mongoose';
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_CHARGE_TO,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_REPORTERS,
  MAINTENANCE_STATUSES,
  type MaintenanceCategory,
  type MaintenanceChargeTo,
  type MaintenancePriority,
  type MaintenanceReporter,
  type MaintenanceStatus,
} from '@recrm/shared';
import { branchField, branchIndexes, tenantFields, tenantGuardPlugin } from './plugins/tenant';
import { syncFields, syncIndexes, type SyncDoc } from './plugins/sync';

/** A plumber, electrician, contractor… the business sends work to. */
export interface VendorDoc extends SyncDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  companyName?: string | null;
  trades: MaintenanceCategory[];
  mobileNumber: string;
  email?: string | null;
  city?: string | null;
  areas: string[];
  active: boolean;
  /** Average of the ratings given when jobs were closed (1–5). */
  rating?: number | null;
  ratingCount: number;
  jobsDone: number;
  notes?: string | null;
  searchText: string;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const vendorSchema = new Schema<VendorDoc>(
  {
    ...tenantFields,
    ...syncFields,
    name: { type: String, required: true, maxlength: 120 },
    companyName: { type: String, maxlength: 160, default: null },
    trades: { type: [{ type: String, enum: MAINTENANCE_CATEGORIES }], default: [] },
    mobileNumber: { type: String, required: true, maxlength: 20 },
    email: { type: String, maxlength: 160, default: null },
    city: { type: String, maxlength: 80, default: null },
    areas: { type: [String], default: [] },
    active: { type: Boolean, default: true },
    rating: { type: Number, min: 1, max: 5, default: null },
    ratingCount: { type: Number, default: 0 },
    jobsDone: { type: Number, default: 0 },
    notes: { type: String, maxlength: 2000, default: null },
    searchText: { type: String, default: '' },
  },
  { timestamps: true, versionKey: false },
);
syncIndexes(vendorSchema);
vendorSchema.index({ businessId: 1, deletedAt: 1, active: 1, trades: 1 });
vendorSchema.plugin(tenantGuardPlugin);
export const Vendor = model<VendorDoc>('Vendor', vendorSchema, 'vendors');

export interface TicketDoc extends SyncDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  branchId: Types.ObjectId;
  ticketNo: string;
  propertyId?: Types.ObjectId | null;
  projectUnitId?: Types.ObjectId | null;
  leaseId?: Types.ObjectId | null;
  title: string;
  description?: string | null;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  reportedBy: MaintenanceReporter;
  reporterName?: string | null;
  reporterPhone?: string | null;
  /** The client (tenant / buyer) who reported it through their portal. */
  reporterClientId?: Types.ObjectId | null;
  assigneeId?: Types.ObjectId | null;
  vendorId?: Types.ObjectId | null;
  scheduledAt?: Date | null;
  dueAt: Date;
  estimatedCost?: number | null;
  actualCost?: number | null;
  chargeTo: MaintenanceChargeTo;
  expenseTransactionId?: Types.ObjectId | null;
  resolvedAt?: Date | null;
  closedAt?: Date | null;
  vendorRating?: number | null;
  photoUrls: string[];
  comments: { _id: string; at: Date; text: string; by?: Types.ObjectId | null; byName?: string | null; public: boolean }[];
  history: { _id: string; at: Date; from?: MaintenanceStatus | null; to: MaintenanceStatus; by?: Types.ObjectId | null }[];
  searchText: string;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const id = { type: String, default: () => randomUUID() };

const ticketSchema = new Schema<TicketDoc>(
  {
    ...tenantFields,
    ...syncFields,
    ...branchField,
    ticketNo: { type: String, required: true, immutable: true },
    propertyId: { type: Schema.Types.ObjectId, ref: 'Property', default: null },
    projectUnitId: { type: Schema.Types.ObjectId, ref: 'ProjectUnit', default: null },
    leaseId: { type: Schema.Types.ObjectId, ref: 'Lease', default: null },
    title: { type: String, required: true, maxlength: 160 },
    description: { type: String, maxlength: 4000, default: null },
    category: { type: String, enum: MAINTENANCE_CATEGORIES, default: 'GENERAL' },
    priority: { type: String, enum: MAINTENANCE_PRIORITIES, default: 'NORMAL' },
    status: { type: String, enum: MAINTENANCE_STATUSES, default: 'OPEN' },
    reportedBy: { type: String, enum: MAINTENANCE_REPORTERS, default: 'STAFF' },
    reporterName: { type: String, maxlength: 120, default: null },
    reporterPhone: { type: String, maxlength: 20, default: null },
    reporterClientId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', default: null },
    scheduledAt: { type: Date, default: null },
    dueAt: { type: Date, required: true },
    estimatedCost: { type: Number, min: 0, default: null },
    actualCost: { type: Number, min: 0, default: null },
    chargeTo: { type: String, enum: MAINTENANCE_CHARGE_TO, default: 'OWNER' },
    expenseTransactionId: { type: Schema.Types.ObjectId, ref: 'Transaction', default: null },
    resolvedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    vendorRating: { type: Number, min: 1, max: 5, default: null },
    photoUrls: { type: [String], default: [] },
    comments: { type: [{ _id: id, at: Date, text: { type: String, maxlength: 2000 }, by: { type: Schema.Types.ObjectId, ref: 'User' }, byName: String, public: { type: Boolean, default: false } }], default: [] },
    history: { type: [{ _id: id, at: Date, from: String, to: String, by: { type: Schema.Types.ObjectId, ref: 'User' } }], default: [] },
    searchText: { type: String, default: '' },
  },
  { timestamps: true, versionKey: false },
);
syncIndexes(ticketSchema);
branchIndexes(ticketSchema);
ticketSchema.index({ businessId: 1, ticketNo: 1 }, { unique: true });
ticketSchema.index({ businessId: 1, deletedAt: 1, status: 1, dueAt: 1 });
ticketSchema.index({ businessId: 1, propertyId: 1 });
ticketSchema.index({ businessId: 1, vendorId: 1 });
ticketSchema.index({ businessId: 1, reporterClientId: 1 });
ticketSchema.plugin(tenantGuardPlugin);
export const MaintenanceTicket = model<TicketDoc>('MaintenanceTicket', ticketSchema, 'maintenanceTickets');
