import { z } from 'zod';
import {
  APPROVAL_AUTHORITIES,
  APPROVAL_TYPES,
  CLIENT_PURPOSES,
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_CHARGE_TO,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_REPORTERS,
  MAINTENANCE_STATUSES,
  PARTNER_STATUSES,
  PAYMENT_METHODS,
  PREMIUM_KINDS,
  PROJECT_APPROVAL_STATUSES,
  PROJECT_STATUSES,
  PROJECT_TYPES,
  PROPERTY_TYPES,
  SIZE_UNITS,
  UNIT_CATEGORIES,
  UNIT_STATUSES,
} from '@recrm/shared';
import { email, objectId, pagination, phone } from './common';

const text = (max: number) => z.string().trim().max(max);
const nullableText = (max: number) => text(max).nullable().optional().transform((v) => (v === '' ? null : v));
const optionalText = (max: number) => text(max).optional().transform((v) => (v === '' ? undefined : v));
const bool = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);
const money = z.coerce.number().int('Amounts are whole rupees').min(0).max(1e12);
const pct = z.coerce.number().min(0).max(100);
const date = z.coerce.date();
const nullableDate = z.coerce.date().nullable().optional();
const url = z.string().trim().max(1000).refine((v) => v === '' || /^https?:\/\//i.test(v) || v.startsWith('/'), { message: 'Must be a web address' });
const rowId = z.string().min(1).max(64);

export const subIdParams = z.object({ id: objectId, subId: rowId });

/* ───────────── Projects ───────────── */

const projectFields = {
  branchId: objectId.optional(),
  name: text(160).min(2, 'Enter the project name'),
  type: z.enum(PROJECT_TYPES),
  status: z.enum(PROJECT_STATUSES).optional(),
  developerName: nullableText(160),
  city: nullableText(80),
  address: nullableText(300),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().optional(),
  description: nullableText(5000),
  launchDate: nullableDate,
  possessionDate: nullableDate,
  totalLandSize: z.number().min(0).max(1e9).nullable().optional(),
  totalLandUnit: z.enum(SIZE_UNITS).nullable().optional(),
  coverUrl: url.nullable().optional(),
  galleryUrls: z.array(url).max(40).optional(),
  amenities: z.array(text(60).min(1)).max(60).optional(),
  escrow: z.object({ bankName: nullableText(120), accountTitle: nullableText(160), accountNumber: nullableText(40) }).nullable().optional(),
  holdHours: z.number().int().min(1).max(720).optional(),
  partnerCommissionPct: z.number().min(0).max(20).optional(),
  partnerSlabs: z.array(z.object({ minBookings: z.number().int().min(1).max(10_000), pct: z.number().min(0).max(20) }).strict()).max(10).optional(),
  leadProtectionDays: z.number().int().min(1).max(365).optional(),
  published: z.boolean().optional(),
  slug: z.string().trim().toLowerCase().max(60).regex(/^[a-z0-9-]*$/, 'Use letters, numbers and dashes').nullable().optional(),
};
export const projectCreateSchema = z.object(projectFields).strict();
export const projectUpdateSchema = z.object(projectFields).partial().strict();
export const projectListQuery = pagination.extend({ q: optionalText(100), status: z.enum(PROJECT_STATUSES).optional(), type: z.enum(PROJECT_TYPES).optional() });

export const priceListSchema = z
  .object({
    unitTypes: z
      .array(
        z
          .object({
            _id: rowId.optional(),
            name: text(120).min(1),
            category: z.enum(UNIT_CATEGORIES),
            size: z.number().min(0).max(1e7),
            sizeUnit: z.enum(SIZE_UNITS),
            bedrooms: z.number().int().min(0).max(50).nullable().optional(),
            bathrooms: z.number().int().min(0).max(50).nullable().optional(),
            basePrice: money,
          })
          .strict(),
      )
      .max(100)
      .optional(),
    premiums: z.array(z.object({ _id: rowId.optional(), name: text(80).min(1), kind: z.enum(PREMIUM_KINDS), value: z.number().min(0).max(1e12) }).strict()).max(50).optional(),
    paymentPlans: z
      .array(
        z
          .object({ _id: rowId.optional(), name: text(120).min(1), downPct: pct, possessionPct: pct.optional(), months: z.number().int().min(1).max(240), everyMonths: z.number().int().min(1).max(12).optional() })
          .strict()
          .refine((p) => p.downPct + (p.possessionPct ?? 0) <= 100, { message: 'Down payment and possession together cannot be more than 100%' }),
      )
      .max(20)
      .optional(),
    repriceAvailable: z.boolean().optional(),
  })
  .strict();

export const approvalSchema = z
  .object({
    _id: rowId.optional(),
    authority: z.enum(APPROVAL_AUTHORITIES),
    type: z.enum(APPROVAL_TYPES),
    status: z.enum(PROJECT_APPROVAL_STATUSES),
    referenceNo: nullableText(120),
    issuedAt: nullableDate,
    expiresAt: nullableDate,
    notes: nullableText(1000),
    documentId: objectId.nullable().optional(),
  })
  .strict();

export const milestoneSchema = z.object({ _id: rowId.optional(), title: text(160).min(2), plannedDate: nullableDate, weight: z.number().int().min(1).max(100).optional(), shared: z.boolean().optional() }).strict();
export const progressSchema = z.object({ note: text(2000).min(2, 'Describe the progress'), progressPct: pct, photoUrls: z.array(url).max(12).optional(), date: date.optional() }).strict();

/* ───────────── Units ───────────── */

const unitFields = {
  unitNo: text(40).min(1, 'Enter the unit number'),
  block: nullableText(60),
  floor: nullableText(20),
  unitTypeId: rowId.nullable().optional(),
  size: z.number().min(0).max(1e7).nullable().optional(),
  sizeUnit: z.enum(SIZE_UNITS).nullable().optional(),
  premiumIds: z.array(rowId).max(20).optional(),
  basePrice: money.nullable().optional(),
  priceOverride: money.nullable().optional(),
  fileNo: nullableText(60),
  notes: nullableText(2000),
};
export const unitCreateSchema = z.object(unitFields).strict();
export const unitUpdateSchema = z.object({ ...unitFields, blocked: z.boolean().optional() }).partial().strict();
export const unitGenerateSchema = z
  .object({ block: nullableText(60), floor: nullableText(20), prefix: optionalText(10), from: z.number().int().min(0).max(1_000_000), to: z.number().int().min(0).max(1_000_000), unitTypeId: rowId.nullable().optional(), premiumIds: z.array(rowId).max(20).optional() })
  .strict();
export const unitListQuery = z.object({
  q: optionalText(100),
  status: z.string().trim().max(80).regex(new RegExp(`^((${UNIT_STATUSES.join('|')}),?)+$`), 'Unknown status').optional(),
  block: optionalText(60),
  unitTypeId: rowId.optional(),
  holderId: objectId.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(200),
});
export const holdSchema = z.object({ clientId: objectId.nullable().optional(), partnerId: objectId.nullable().optional(), hours: z.number().int().min(1).max(720).optional(), note: nullableText(500) }).strict();
export const releaseSchema = z.object({ note: nullableText(500) }).strict();
export const bookSchema = z
  .object({
    clientId: objectId,
    partnerId: objectId.nullable().optional(),
    agreedPrice: money.optional(),
    bookingAmount: money,
    paymentPlanId: rowId.nullable().optional(),
    startDate: date.optional(),
    fileNo: nullableText(60),
    notes: nullableText(2000),
  })
  .strict();
export const cancelBookingSchema = z.object({ reason: text(500).min(3, 'Give a reason') }).strict();
export const allotSchema = z.object({ letterNo: nullableText(60), date: date.optional() }).strict();
export const handOverSchema = z.object({ date: date.optional(), note: nullableText(1000), allowDues: z.boolean().optional() }).strict();
export const transferRequestSchema = z.object({ toClientId: objectId, fee: money.optional(), price: money.nullable().optional(), notes: nullableText(1000) }).strict();
export const transferUpdateSchema = z
  .object({
    documentsChecked: z.object({ cnic: z.boolean(), biometric: z.boolean(), affidavit: z.boolean(), originalFile: z.boolean() }).partial().strict().optional(),
    ndcIssued: z.boolean().optional(),
    status: z.enum(['APPROVED', 'REJECTED']).optional(),
    notes: nullableText(1000),
  })
  .strict();
export const transferCompleteSchema = z.object({ method: z.enum(PAYMENT_METHODS).optional(), date: date.optional() }).strict();
export const payoutPaySchema = z.object({ date: date.optional(), method: z.enum(PAYMENT_METHODS).optional(), reference: optionalText(100) }).strict();
export const fileLookupQuery = z.object({ fileNo: text(60).min(1) });

/* ───────────── Channel partners ───────────── */

const partnerFields = {
  name: text(120).min(2, 'Enter the name'),
  firmName: nullableText(160),
  mobileNumber: phone,
  email: email.nullable().optional().or(z.literal('').transform(() => null)),
  city: nullableText(80),
  registrationNo: nullableText(80),
  status: z.enum(PARTNER_STATUSES).optional(),
  commissionPct: z.number().min(0).max(20).nullable().optional(),
  projectIds: z.array(objectId).max(100).optional(),
  notes: nullableText(2000),
};
export const partnerCreateSchema = z.object(partnerFields).strict();
export const partnerUpdateSchema = z.object(partnerFields).partial().strict();
export const partnerListQuery = pagination.extend({ q: optionalText(100), status: z.enum(PARTNER_STATUSES).optional() });
export const leadRegisterSchema = z.object({ projectId: objectId, name: text(120).min(2), mobileNumber: phone, notes: nullableText(1000) }).strict();
export const leadUpdateSchema = z.object({ status: z.enum(['VISITED', 'REJECTED']).optional(), notes: nullableText(1000) }).strict();

/* ───────────── Maintenance ───────────── */

const vendorFields = {
  name: text(120).min(2),
  companyName: nullableText(160),
  trades: z.array(z.enum(MAINTENANCE_CATEGORIES)).max(20).optional(),
  mobileNumber: phone,
  email: email.nullable().optional().or(z.literal('').transform(() => null)),
  city: nullableText(80),
  areas: z.array(text(80).min(1)).max(30).optional(),
  active: z.boolean().optional(),
  notes: nullableText(2000),
};
export const vendorCreateSchema = z.object(vendorFields).strict();
export const vendorUpdateSchema = z.object(vendorFields).partial().strict();
export const vendorListQuery = pagination.extend({ q: optionalText(100), trade: z.enum(MAINTENANCE_CATEGORIES).optional(), active: bool.optional() });

export const ticketCreateSchema = z
  .object({
    branchId: objectId.optional(),
    propertyId: objectId.nullable().optional(),
    projectUnitId: objectId.nullable().optional(),
    leaseId: objectId.nullable().optional(),
    title: text(160).min(3, 'Describe the problem in a few words'),
    description: nullableText(4000),
    category: z.enum(MAINTENANCE_CATEGORIES).optional(),
    priority: z.enum(MAINTENANCE_PRIORITIES).optional(),
    reportedBy: z.enum(MAINTENANCE_REPORTERS).optional(),
    reporterName: nullableText(120),
    reporterPhone: nullableText(20),
    reporterClientId: objectId.nullable().optional(),
    assigneeId: objectId.nullable().optional(),
    vendorId: objectId.nullable().optional(),
    scheduledAt: nullableDate,
    estimatedCost: money.nullable().optional(),
    chargeTo: z.enum(MAINTENANCE_CHARGE_TO).optional(),
    photoUrls: z.array(url).max(12).optional(),
  })
  .strict();
export const ticketUpdateSchema = z
  .object({
    title: text(160).min(3).optional(),
    description: nullableText(4000),
    category: z.enum(MAINTENANCE_CATEGORIES).optional(),
    priority: z.enum(MAINTENANCE_PRIORITIES).optional(),
    assigneeId: objectId.nullable().optional(),
    vendorId: objectId.nullable().optional(),
    scheduledAt: nullableDate,
    estimatedCost: money.nullable().optional(),
    chargeTo: z.enum(MAINTENANCE_CHARGE_TO).optional(),
    status: z.enum(MAINTENANCE_STATUSES).optional(),
  })
  .strict();
export const ticketListQuery = pagination.extend({
  q: optionalText(100),
  status: z.string().trim().max(120).regex(new RegExp(`^((${MAINTENANCE_STATUSES.join('|')}),?)+$`), 'Unknown status').optional(),
  priority: z.enum(MAINTENANCE_PRIORITIES).optional(),
  vendorId: objectId.optional(),
  propertyId: objectId.optional(),
  leaseId: objectId.optional(),
  assigneeId: objectId.optional(),
  overdue: bool.optional(),
  open: bool.optional(),
});
export const ticketCommentSchema = z.object({ text: text(2000).min(1), public: z.boolean().optional() }).strict();
export const ticketCloseSchema = z
  .object({ actualCost: money.optional(), chargeTo: z.enum(MAINTENANCE_CHARGE_TO).optional(), vendorRating: z.number().int().min(1).max(5).nullable().optional(), method: z.enum(PAYMENT_METHODS).optional(), date: date.optional(), note: nullableText(1000) })
  .strict();

/* ───────────── Public: website, portals ───────────── */

export const slugParams = z.object({ slug: z.string().trim().toLowerCase().min(2).max(60) });
export const projectSlugParams = slugParams.extend({ projectSlug: z.string().trim().toLowerCase().min(1).max(80) });
export const tokenParams = z.object({ token: z.string().min(20).max(80) });

export const publicRequestSchema = z
  .object({
    name: text(120).min(2, 'Please enter your name'),
    phone,
    email: email.optional().or(z.literal('').transform(() => undefined)),
    message: optionalText(2000),
    propertyId: objectId.optional(),
    projectId: objectId.optional(),
    visitAt: date.optional(),
    alert: z
      .object({
        purpose: z.enum(CLIENT_PURPOSES),
        propertyTypes: z.array(z.enum(PROPERTY_TYPES)).max(10).optional(),
        societies: z.array(text(80).min(1)).max(10).optional(),
        areas: z.array(text(80).min(1)).max(10).optional(),
        minBudget: money.optional(),
        maxBudget: money.optional(),
        bedroomsMin: z.number().int().min(0).max(20).optional(),
      })
      .strict()
      .optional(),
    /** Honeypot (hidden field). */
    website: z.string().max(200).optional(),
  })
  .strict();

export const portalMaintenanceSchema = z
  .object({
    title: text(160).min(3, 'Describe the problem in a few words'),
    description: optionalText(2000),
    category: z.enum(MAINTENANCE_CATEGORIES).optional(),
    priority: z.enum(MAINTENANCE_PRIORITIES).optional(),
    leaseId: objectId.optional(),
    unitId: objectId.optional(),
    propertyId: objectId.optional(),
  })
  .strict();

export const partnerPortalLeadSchema = z.object({ projectId: objectId, name: text(120).min(2), mobileNumber: phone, notes: optionalText(1000) }).strict();
