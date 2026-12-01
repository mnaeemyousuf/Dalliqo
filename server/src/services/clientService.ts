import { licenseService } from '../platform/licenseService';
import { Types } from 'mongoose';
import {
  type BuyingTimeline,
  type LeadTemperature,
  type LostReason,
  ERROR_CODES,
  SOCKET_EVENTS,
  type ClientPurpose,
  type ClientStatus,
  type CommunicationChannel,
  type Priority,
  type PropertyType,
  type SizeUnit,
} from '@recrm/shared';
import type { ClientDoc, RequirementDoc } from '../models/Client';
import { clientRepository } from '../repositories/entityRepositories';
import { memberRepository } from '../repositories/memberRepository';
import type { AuthContext, RequestMeta, TenantContext } from '../types/context';
import { badRequest, conflict } from '../utils/AppError';
import { diffFields } from '../utils/diff';
import { escapeRegex, searchBlob } from '../utils/text';
import { activityService } from './activityService';
import { auditService } from './auditService';
import { categoryService } from './categoryService';
import { leadService } from './leadService';
import { matchingService } from './matching/matchingService';
import { notificationService } from './notificationService';
import { publishChange } from './publish';
import { settingsService, type EffectiveSettings } from './settingsService';

export interface RequirementInput {
  _id?: string;
  isPrimary?: boolean;
  active?: boolean;
  purpose: ClientPurpose;
  propertyTypes?: PropertyType[];
  areas?: string[];
  societies?: string[];
  blocks?: string[];
  minSize?: number;
  maxSize?: number;
  sizeUnit?: SizeUnit;
  minBudget?: number;
  maxBudget?: number;
  bedroomsMin?: number;
  bathroomsMin?: number;
  constructionStatuses?: string[];
  possessionStatuses?: string[];
  amenities?: string[];
  notes?: string;
}

/** The spec's flat requirement fields, accepted as a shorthand for one primary requirement. */
export interface FlatRequirementInput {
  preferredArea?: string;
  preferredSociety?: string;
  preferredBlock?: string;
  propertyTypeRequired?: PropertyType[];
  minSize?: number;
  maxSize?: number;
  sizeUnit?: SizeUnit;
  minBudget?: number;
  maxBudget?: number;
  purchaseOrRental?: ClientPurpose;
}

export interface ClientInput extends FlatRequirementInput {
  uuid?: string;
  /** Branch (multi-branch businesses); defaults to the selected / member's / main branch. */
  branchId?: string;
  /** Save even when another client uses the same phone number. */
  allowDuplicate?: boolean;
  fullName: string;
  mobileNumber: string;
  alternateNumber?: string;
  whatsappNumber?: string;
  email?: string;
  address?: string;
  categoryId?: string;
  status?: ClientStatus;
  priority?: Priority;
  source?: string;
  assignedTo?: string;
  notes?: string;
  requirements?: RequirementInput[];
  campaign?: string;
  buyingTimeline?: BuyingTimeline;
  /** null clears a manual temperature (back to score-based). */
  temperatureOverride?: LeadTemperature | null;
  lostReason?: LostReason;
  lostNote?: string;
}

export interface ClientQuery {
  q?: string;
  categoryId?: string;
  status?: ClientStatus;
  priority?: Priority;
  assignedTo?: string;
  /** Leads nobody owns yet (the unassigned inbox). */
  unassigned?: boolean;
  source?: string;
  temperature?: LeadTemperature;
  minScore?: number;
  /** Active leads with no contact for this many days (or never contacted). */
  staleDays?: number;
  area?: string;
  society?: string;
  block?: string;
  propertyType?: PropertyType;
  purpose?: ClientPurpose;
  minBudget?: number;
  maxBudget?: number;
  /** Requested size range, compared in sq ft against each requirement's range. */
  minSize?: number;
  maxSize?: number;
  sizeUnit?: SizeUnit;
  sort?: string;
  page: number;
  limit: number;
}

const AUDITED_FIELDS = [
  'branchId', 'fullName', 'mobileNumber', 'alternateNumber', 'whatsappNumber', 'email', 'address', 'categoryId',
  'status', 'priority', 'source', 'assignedTo', 'notes', 'requirements', 'campaign', 'buyingTimeline', 'temperatureOverride', 'lostReason',
] as const;

const SORTS: Record<string, Record<string, 1 | -1>> = {
  '-updatedAt': { updatedAt: -1, _id: -1 },
  '-createdAt': { createdAt: -1, _id: -1 },
  fullName: { fullName: 1, _id: 1 },
  '-matchCount': { matchCount: -1, _id: -1 },
  '-maxBudget': { maxBudget: -1, _id: -1 },
  '-leadScore': { leadScore: -1, _id: -1 },
  createdAt: { createdAt: 1, _id: 1 },
};

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k) && (o as Record<string, unknown>)[k] !== undefined;

/**
 * Applies only the flat shorthand fields that were actually sent onto an existing
 * requirement, so a partial edit (e.g. just the budget) keeps the rest intact.
 */
function mergeFlatIntoRequirement(existing: RequirementDoc | undefined, f: FlatRequirementInput): RequirementInput | null {
  const fresh = flatToRequirement(f);
  if (!fresh) return null;
  if (!existing) return fresh;
  return {
    isPrimary: true,
    purpose: has(f, 'purchaseOrRental') ? fresh.purpose : existing.purpose,
    propertyTypes: has(f, 'propertyTypeRequired') ? fresh.propertyTypes : existing.propertyTypes,
    areas: has(f, 'preferredArea') ? fresh.areas : existing.areas,
    societies: has(f, 'preferredSociety') ? fresh.societies : existing.societies,
    blocks: has(f, 'preferredBlock') ? fresh.blocks : existing.blocks,
    minSize: has(f, 'minSize') ? fresh.minSize : existing.minSize,
    maxSize: has(f, 'maxSize') ? fresh.maxSize : existing.maxSize,
    sizeUnit: has(f, 'sizeUnit') ? fresh.sizeUnit : existing.sizeUnit,
    minBudget: has(f, 'minBudget') ? fresh.minBudget : existing.minBudget,
    maxBudget: has(f, 'maxBudget') ? fresh.maxBudget : existing.maxBudget,
    bedroomsMin: existing.bedroomsMin,
    bathroomsMin: existing.bathroomsMin,
    constructionStatuses: existing.constructionStatuses,
    possessionStatuses: existing.possessionStatuses,
    amenities: existing.amenities,
    notes: existing.notes,
    active: existing.active,
  };
}

function flatToRequirement(f: FlatRequirementInput): RequirementInput | null {
  const any = ['preferredArea', 'preferredSociety', 'preferredBlock', 'propertyTypeRequired', 'minSize', 'maxSize', 'minBudget', 'maxBudget', 'purchaseOrRental'].some((k) => has(f, k));
  if (!any) return null;
  return {
    isPrimary: true,
    purpose: f.purchaseOrRental ?? 'PURCHASE',
    propertyTypes: f.propertyTypeRequired ?? [],
    areas: f.preferredArea ? [f.preferredArea] : [],
    societies: f.preferredSociety ? [f.preferredSociety] : [],
    blocks: f.preferredBlock ? [f.preferredBlock] : [],
    minSize: f.minSize,
    maxSize: f.maxSize,
    sizeUnit: f.sizeUnit,
    minBudget: f.minBudget,
    maxBudget: f.maxBudget,
  };
}

function buildRequirements(inputs: RequirementInput[], settings: EffectiveSettings): Omit<RequirementDoc, '_id'>[] & { _id?: Types.ObjectId }[] {
  const reqs = inputs.map((r) => {
    if (r.minBudget !== undefined && r.maxBudget !== undefined && r.minBudget > r.maxBudget) {
      throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Minimum budget cannot exceed maximum budget');
    }
    if (r.minSize !== undefined && r.maxSize !== undefined && r.minSize > r.maxSize) {
      throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Minimum size cannot exceed maximum size');
    }
    const unit = r.sizeUnit ?? (r.minSize !== undefined || r.maxSize !== undefined ? 'SQ_YARD' : undefined);
    return {
      ...(r._id ? { _id: new Types.ObjectId(r._id) } : {}),
      isPrimary: !!r.isPrimary,
      active: r.active ?? true,
      purpose: r.purpose,
      propertyTypes: r.propertyTypes ?? [],
      areas: (r.areas ?? []).filter(Boolean),
      societies: (r.societies ?? []).filter(Boolean),
      blocks: (r.blocks ?? []).filter(Boolean),
      minSize: r.minSize,
      maxSize: r.maxSize,
      sizeUnit: unit,
      minSizeSqft: settingsService.toSqft(settings, r.minSize, unit),
      maxSizeSqft: settingsService.toSqft(settings, r.maxSize, unit),
      minBudget: r.minBudget,
      maxBudget: r.maxBudget,
      bedroomsMin: r.bedroomsMin,
      bathroomsMin: r.bathroomsMin,
      constructionStatuses: (r.constructionStatuses ?? []).filter(Boolean),
      possessionStatuses: (r.possessionStatuses ?? []).filter(Boolean),
      amenities: (r.amenities ?? []).map((a) => a.trim()).filter(Boolean),
      notes: r.notes,
    };
  });
  if (reqs.length && !reqs.some((r) => r.isPrimary)) reqs[0].isPrimary = true;
  let seenPrimary = false;
  for (const r of reqs) {
    if (r.isPrimary && seenPrimary) r.isPrimary = false;
    if (r.isPrimary) seenPrimary = true;
  }
  return reqs as never;
}

/** Copies the primary requirement onto the client (spec fields, list filters, cards). */
function denormalise(reqs: Partial<RequirementDoc>[]) {
  const p = reqs.find((r) => r.isPrimary) ?? reqs[0];
  return {
    preferredArea: p?.areas?.[0] ?? null,
    preferredSociety: p?.societies?.[0] ?? null,
    preferredBlock: p?.blocks?.[0] ?? null,
    propertyTypeRequired: p?.propertyTypes ?? [],
    minSize: p?.minSize ?? null,
    maxSize: p?.maxSize ?? null,
    sizeUnit: p?.sizeUnit ?? null,
    minBudget: p?.minBudget ?? null,
    maxBudget: p?.maxBudget ?? null,
    purchaseOrRental: p?.purpose ?? null,
  };
}

async function assertAssignee(ctx: TenantContext, userId?: string | null) {
  if (userId && !(await memberRepository.isActiveMemberUser(ctx, userId))) {
    throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Assigned user is not an active member of this business');
  }
}

function stripNulls<T extends Record<string, unknown>>(o: T) {
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  for (const [k, v] of Object.entries(o)) {
    if (v === null) unset.push(k);
    else set[k] = v;
  }
  return { set, unset };
}

export const clientService = {
  /**
   * Clients in this business that already use any of the given (E.164) numbers
   * as their mobile, WhatsApp or alternate number.
   */
  async findDuplicates(ctx: TenantContext, phones: (string | undefined)[], excludeId?: string) {
    const numbers = [...new Set(phones.filter((p): p is string => !!p))];
    if (!numbers.length) return [];
    const filter: Record<string, unknown> = {
      $or: [{ mobileNumber: { $in: numbers } }, { whatsappNumber: { $in: numbers } }, { alternateNumber: { $in: numbers } }],
    };
    if (excludeId) filter._id = { $ne: excludeId };
    const found = await clientRepository.find(ctx, filter, { limit: 5, select: 'fullName mobileNumber whatsappNumber alternateNumber status assignedTo updatedAt' });
    return found.map((c) => ({ _id: c._id, fullName: c.fullName, mobileNumber: c.mobileNumber, whatsappNumber: c.whatsappNumber, status: c.status }));
  },

  async create(auth: AuthContext, input: ClientInput, meta: RequestMeta = {}): Promise<ClientDoc> {
    // Record quota of the licence. Leads arriving from the website / WhatsApp (system context) are never lost to it.
    const quota = () => (auth.sessionId !== 'system' ? licenseService.assertQuota(auth, 'clients') : Promise.resolve());
    if (input.uuid) {
      const existing = await clientRepository.findByUuid(auth, input.uuid);
      if (existing) return existing; // idempotent offline replay
      await quota();
    } else if (!input.allowDuplicate) {
      await quota();
      // Interactive creates are stopped on a phone-number clash so the user can open the
      // existing record instead. Offline creates (which carry a uuid) are never rejected
      // here: the app warns locally before saving and the user already decided.
      const duplicates = await clientService.findDuplicates(auth, [input.mobileNumber, input.whatsappNumber, input.alternateNumber]);
      if (duplicates.length) {
        throw conflict(ERROR_CODES.CLIENT_DUPLICATE, `A client with this phone number already exists: ${duplicates[0].fullName}`, { duplicates });
      }
    } else {
      await quota();
    }
    const settings = await settingsService.get(auth);
    if (input.categoryId) await categoryService.ensureUsable(auth, input.categoryId);
    await assertAssignee(auth, input.assignedTo);

    const reqInputs = input.requirements ?? (flatToRequirement(input) ? [flatToRequirement(input)!] : []);
    const requirements = buildRequirements(reqInputs, settings);
    const { set } = stripNulls(denormalise(requirements as Partial<RequirementDoc>[]));

    const client = await clientRepository.create(auth, {
      ...(input.uuid ? { uuid: input.uuid } : {}),
      branchId: input.branchId,
      fullName: input.fullName,
      mobileNumber: input.mobileNumber,
      alternateNumber: input.alternateNumber,
      whatsappNumber: input.whatsappNumber ?? input.mobileNumber,
      email: input.email,
      address: input.address,
      categoryId: input.categoryId,
      status: input.status ?? 'ACTIVE',
      priority: input.priority ?? 'MEDIUM',
      source: input.source,
      assignedTo: input.assignedTo,
      notes: input.notes,
      campaign: input.campaign,
      buyingTimeline: input.buyingTimeline,
      temperatureOverride: input.temperatureOverride ?? null,
      ...(input.temperatureOverride ? { temperature: input.temperatureOverride } : {}),
      lostReason: input.status === 'CLOSED_LOST' ? input.lostReason : undefined,
      lostNote: input.status === 'CLOSED_LOST' ? input.lostNote : undefined,
      ...(input.status === 'CLOSED_WON' ? { convertedAt: new Date() } : {}),
      statusHistory: [{ status: input.status ?? 'ACTIVE', at: new Date(), by: auth.userId }],
      assignmentHistory: input.assignedTo ? [{ from: null, to: input.assignedTo, at: new Date(), by: auth.userId }] : [],
      requirements,
      ...set,
      searchText: searchBlob(input.fullName, input.mobileNumber, input.whatsappNumber, input.alternateNumber, input.email),
    });

    await activityService.record(auth, 'CLIENT_CREATED', `Client ${client.fullName} created`, [
      { entityType: 'client', entityId: client._id, label: client.fullName },
    ]);
    await auditService.record(auth, { action: 'client.created', entityType: 'client', entityId: client._id, entityLabel: client.fullName, ip: meta.ip });
    publishChange(auth, SOCKET_EVENTS.CLIENT_CREATED, 'client', client);
    await matchingService.safeRecalcForClient(auth, client);
    await leadService.safeRescore(auth, client._id.toString());
    if (input.assignedTo && input.assignedTo !== auth.userId) {
      await notificationService.notify(auth, {
        userIds: [input.assignedTo],
        category: 'LEAD',
        title: 'New lead assigned to you',
        body: `${client.fullName} (${client.mobileNumber})`,
        deepLink: `/clients/${client._id}`,
        data: { clientId: client._id.toString() },
      });
    }
    return (await clientRepository.findById(auth, client._id.toString())) ?? client;
  },

  async list(ctx: TenantContext, q: ClientQuery) {
    const filter: Record<string, unknown> = {};
    const and: Record<string, unknown>[] = [];
    if (q.q) {
      const digits = q.q.replace(/\D/g, '');
      if (digits.length >= 4) {
        const tail = escapeRegex(digits.startsWith('0') ? digits.slice(1) : digits);
        and.push({ $or: [{ mobileNumber: new RegExp(tail) }, { whatsappNumber: new RegExp(tail) }, { alternateNumber: new RegExp(tail) }] });
      } else {
        for (const token of searchBlob(q.q).split(' ').filter(Boolean)) and.push({ searchText: new RegExp(`(^|\\s)${escapeRegex(token)}`) });
      }
    }
    if (q.categoryId) filter.categoryId = q.categoryId;
    if (q.status) filter.status = q.status;
    if (q.priority) filter.priority = q.priority;
    if (q.assignedTo) filter.assignedTo = q.assignedTo;
    if (q.unassigned) filter.assignedTo = null;
    if (q.source) filter.source = q.source;
    if (q.temperature) filter.temperature = q.temperature;
    if (q.minScore !== undefined) filter.leadScore = { $gte: q.minScore };
    if (q.staleDays !== undefined) {
      filter.status = q.status ?? 'ACTIVE';
      and.push({ $or: [{ lastContactedAt: null }, { lastContactedAt: { $lt: new Date(Date.now() - q.staleDays * 86_400_000) } }] });
    }
    if (q.propertyType) filter.propertyTypeRequired = q.propertyType;
    if (q.purpose) filter.purchaseOrRental = q.purpose;
    if (q.area) filter['requirements.areas'] = new RegExp(escapeRegex(q.area), 'i');
    if (q.society) filter['requirements.societies'] = new RegExp(escapeRegex(q.society), 'i');
    // Budget ranges overlap the requested range.
    if (q.minBudget !== undefined) and.push({ $or: [{ maxBudget: { $gte: q.minBudget } }, { maxBudget: null }] });
    if (q.maxBudget !== undefined) and.push({ $or: [{ minBudget: { $lte: q.maxBudget } }, { minBudget: null }] });
    if (q.block) {
      const block = new RegExp(escapeRegex(q.block), 'i');
      and.push({ $or: [{ preferredBlock: block }, { 'requirements.blocks': block }] });
    }
    if (q.minSize !== undefined || q.maxSize !== undefined) {
      // A client matches when one of its requirements wants a size range overlapping the
      // requested one (open-ended ranges overlap), compared in sq ft like property sizes.
      const settings = await settingsService.get(ctx);
      const unit = q.sizeUnit ?? 'SQ_YARD';
      const lo = settingsService.toSqft(settings, q.minSize, unit);
      const hi = settingsService.toSqft(settings, q.maxSize, unit);
      const req: Record<string, unknown>[] = [];
      if (lo !== undefined) req.push({ $or: [{ maxSizeSqft: { $gte: lo } }, { maxSizeSqft: null }] });
      if (hi !== undefined) req.push({ $or: [{ minSizeSqft: { $lte: hi } }, { minSizeSqft: null }] });
      // At least one bound must be known, otherwise "any size" would match every range.
      req.push({ $or: [{ minSizeSqft: { $ne: null } }, { maxSizeSqft: { $ne: null } }] });
      and.push({ requirements: { $elemMatch: { $and: req } } });
    }
    if (and.length) filter.$and = and;
    return clientRepository.list(ctx, filter, { page: q.page, limit: q.limit, sort: SORTS[q.sort ?? '-updatedAt'] ?? SORTS['-updatedAt'] });
  },

  get(ctx: TenantContext, id: string) {
    return clientRepository.getById(ctx, id, 'Client not found');
  },

  async update(auth: AuthContext, id: string, input: Partial<ClientInput>, opts: { baseVersion?: number; meta?: RequestMeta } = {}): Promise<ClientDoc> {
    const before = await clientRepository.getById(auth, id, 'Client not found');
    const settings = await settingsService.get(auth);
    if (input.categoryId) await categoryService.ensureUsable(auth, input.categoryId);
    if (input.assignedTo) await assertAssignee(auth, input.assignedTo);

    const set: Record<string, unknown> = {};
    for (const k of ['branchId', 'fullName', 'mobileNumber', 'alternateNumber', 'whatsappNumber', 'email', 'address', 'categoryId', 'status', 'priority', 'source', 'assignedTo', 'notes', 'campaign', 'buyingTimeline', 'lostReason', 'lostNote'] as const) {
      if (has(input, k)) set[k] = input[k];
    }
    if (Object.prototype.hasOwnProperty.call(input, 'temperatureOverride')) {
      set.temperatureOverride = input.temperatureOverride ?? null;
      if (input.temperatureOverride) set.temperature = input.temperatureOverride;
    }
    const push: Record<string, unknown> = {};
    const statusChanged = has(set, 'status') && set.status !== before.status;
    if (statusChanged) {
      push.statusHistory = { status: set.status, at: new Date(), by: auth.userId, note: set.status === 'CLOSED_LOST' ? (input.lostNote ?? input.lostReason) : undefined };
      if (set.status === 'CLOSED_WON') set.convertedAt = new Date();
      if (set.status !== 'CLOSED_LOST') {
        set.lostReason = null;
        set.lostNote = null;
      }
    }
    const assigneeChanged = has(set, 'assignedTo') && String(set.assignedTo ?? '') !== String(before.assignedTo ?? '');
    if (assigneeChanged) push.assignmentHistory = { from: before.assignedTo ?? null, to: set.assignedTo ?? null, at: new Date(), by: auth.userId };
    const primary = before.requirements.find((r) => r.isPrimary);
    const flat = input.requirements ? null : mergeFlatIntoRequirement(primary, input);
    let requirementsChanged = false;
    if (input.requirements || flat) {
      const reqInputs = input.requirements ?? [
        // Shorthand edits update the primary requirement field by field, keeping the others.
        { ...flat!, _id: primary?._id?.toString() },
        ...before.requirements.filter((r) => !r.isPrimary).map((r) => ({ ...r, _id: r._id.toString() })),
      ];
      const requirements = buildRequirements(reqInputs as RequirementInput[], settings);
      set.requirements = requirements;
      Object.assign(set, denormalise(requirements as Partial<RequirementDoc>[]));
      requirementsChanged = true;
    }
    const merged = { ...before, ...set } as ClientDoc;
    set.searchText = searchBlob(merged.fullName, merged.mobileNumber, merged.whatsappNumber, merged.alternateNumber, merged.email);

    const { set: $set, unset } = stripNulls(set);
    const updated = await clientRepository.update(auth, id, $set, { baseVersion: opts.baseVersion, unset, push });

    const changes = diffFields(before as unknown as Record<string, unknown>, set, AUDITED_FIELDS);
    if (changes.length) {
      await auditService.record(auth, { action: 'client.updated', entityType: 'client', entityId: updated._id, entityLabel: updated.fullName, changes, ip: opts.meta?.ip });
      const fields = changes.map((c) => c.field).join(', ');
      await activityService.record(auth, 'CLIENT_UPDATED', `Client ${updated.fullName} updated (${fields})`, [
        { entityType: 'client', entityId: updated._id, label: updated.fullName },
      ], { fields: changes.map((c) => c.field) });
    }
    if (statusChanged) {
      await activityService.record(auth, 'LEAD_STATUS_CHANGED', `Lead ${updated.fullName}: ${before.status} → ${updated.status}`, [
        { entityType: 'client', entityId: updated._id, label: updated.fullName },
      ], { from: before.status, to: updated.status });
    }
    if (assigneeChanged && updated.assignedTo && updated.assignedTo.toString() !== auth.userId) {
      await notificationService.notify(auth, {
        userIds: [updated.assignedTo.toString()],
        category: 'LEAD',
        title: 'New lead assigned to you',
        body: `${updated.fullName} (${updated.mobileNumber})`,
        deepLink: `/clients/${updated._id}`,
        data: { clientId: updated._id.toString() },
      });
    }
    publishChange(auth, SOCKET_EVENTS.CLIENT_UPDATED, 'client', updated);
    if (requirementsChanged || has(set, 'status')) {
      if (updated.status === 'ACTIVE') await matchingService.safeRecalcForClient(auth, updated);
      else await matchingService.removeForClient(auth, updated._id);
    }
    await leadService.safeRescore(auth, id);
    return (await clientRepository.findById(auth, id)) ?? updated;
  },

  async remove(auth: AuthContext, id: string, opts: { baseVersion?: number; meta?: RequestMeta } = {}) {
    const deleted = await clientRepository.softDelete(auth, id, { baseVersion: opts.baseVersion });
    await matchingService.removeForClient(auth, deleted._id);
    await activityService.record(auth, 'CLIENT_DELETED', `Client ${deleted.fullName} deleted`, [
      { entityType: 'client', entityId: deleted._id, label: deleted.fullName },
    ]);
    await auditService.record(auth, { action: 'client.deleted', entityType: 'client', entityId: deleted._id, entityLabel: deleted.fullName, ip: opts.meta?.ip });
    publishChange(auth, SOCKET_EVENTS.CLIENT_DELETED, 'client', deleted);
    return deleted;
  },

  /** One-tap call / WhatsApp / SMS / email from the app, recorded on the timeline. */
  async logCommunication(auth: AuthContext, id: string, channel: CommunicationChannel, note?: string) {
    const client = await clientRepository.getById(auth, id, 'Client not found');
    await leadService.markContacted(auth, id);
    const updated = await clientRepository.update(auth, id, { lastContactedAt: new Date() });
    const verb: Record<CommunicationChannel, string> = { CALL: 'Called', WHATSAPP: 'WhatsApp message to', SMS: 'SMS to', EMAIL: 'Emailed' };
    await activityService.record(auth, 'CLIENT_CONTACTED', `${verb[channel]} ${client.fullName}${note ? `: ${note}` : ''}`, [
      { entityType: 'client', entityId: client._id, label: client.fullName },
    ], { channel });
    await leadService.safeRescore(auth, id);
    publishChange(auth, SOCKET_EVENTS.CLIENT_UPDATED, 'client', updated);
    return (await clientRepository.findById(auth, id)) ?? updated;
  },
};
