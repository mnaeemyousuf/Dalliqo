import { FEATURE_FLAGS as FF } from '@recrm/shared';
import { flagService } from '../platform/flagService';
import { randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { ERROR_CODES, approvalStanding, type ClientPurpose, type PropertyType } from '@recrm/shared';
import { logger } from '../config/logger';
import { Business, type BusinessDoc } from '../models/Business';
import { Client, type ClientDoc } from '../models/Client';
import { Project, type ProjectDoc } from '../models/Project';
import { ProjectUnit } from '../models/ProjectUnit';
import { Property } from '../models/Property';
import { badRequest, notFound } from '../utils/AppError';
import { normalizePhone } from '../utils/phone';
import { formatPkr } from '../utils/text';
import { followUpService } from './followUpService';
import { intakeLead, systemAuth } from './leadIntakeService';
import { mailService } from './mailService';
import { tenantService } from './tenantService';

const LIVE = ['AVAILABLE', 'RESERVED', 'UNDER_NEGOTIATION'];

export interface AlertCriteria {
  purpose: ClientPurpose;
  propertyTypes?: PropertyType[];
  societies?: string[];
  areas?: string[];
  minBudget?: number;
  maxBudget?: number;
  bedroomsMin?: number;
}

async function siteBySlug(slug: string): Promise<BusinessDoc> {
  const b = await Business.findOne({ 'website.slug': slug.toLowerCase(), 'website.enabled': true, status: 'ACTIVE' }).lean<BusinessDoc>();
  if (!b) throw notFound(ERROR_CODES.NOT_FOUND, 'This website does not exist or is offline');
  return b;
}

const maskAccount = (v?: string | null) => (v ? `${'•'.repeat(Math.max(0, v.length - 4))}${v.slice(-4)}` : null);

/** What buyers see about a project: approvals summary, progress, price list, availability, escrow bank. */
function publicProject(p: ProjectDoc, availability: { unitTypeId: string | null; available: number; from: number }[] = []) {
  return {
    _id: p._id,
    slug: p.slug,
    name: p.name,
    code: p.code,
    type: p.type,
    status: p.status,
    developerName: p.developerName ?? null,
    city: p.city ?? null,
    address: p.address ?? null,
    location: p.location ?? null,
    description: p.description ?? null,
    launchDate: p.launchDate ?? null,
    possessionDate: p.possessionDate ?? null,
    coverUrl: p.coverUrl ?? null,
    galleryUrls: p.galleryUrls ?? [],
    amenities: p.amenities ?? [],
    progressPct: p.progressPct,
    standing: approvalStanding(p.approvals, p.type),
    approvals: p.approvals.map((a) => ({ authority: a.authority, type: a.type, status: a.status, referenceNo: a.referenceNo ?? null, issuedAt: a.issuedAt ?? null, expiresAt: a.expiresAt ?? null })),
    milestones: p.milestones.filter((m) => m.shared).map((m) => ({ title: m.title, progressPct: m.progressPct, plannedDate: m.plannedDate ?? null, completedAt: m.completedAt ?? null, latest: m.updates[0] ? { date: m.updates[0].date, note: m.updates[0].note, photoUrls: m.updates[0].photoUrls } : null })),
    unitTypes: p.unitTypes.map((t) => {
      const a = availability.find((x) => x.unitTypeId === t._id);
      return { _id: t._id, name: t.name, category: t.category, size: t.size, sizeUnit: t.sizeUnit, bedrooms: t.bedrooms ?? null, bathrooms: t.bathrooms ?? null, basePrice: t.basePrice, available: a?.available ?? 0, from: a?.from ?? null };
    }),
    paymentPlans: p.paymentPlans.map((pl) => ({ _id: pl._id, name: pl.name, downPct: pl.downPct, possessionPct: pl.possessionPct, months: pl.months, everyMonths: pl.everyMonths })),
    escrow: p.escrow?.bankName ? { bankName: p.escrow.bankName, accountTitle: p.escrow.accountTitle ?? null, accountNumber: maskAccount(p.escrow.accountNumber) } : null,
    stats: { total: p.stats?.total ?? 0, available: p.stats?.available ?? 0, sold: p.stats?.sold ?? 0 },
  };
}

function criteriaFilter(b: { _id: unknown }, c: AlertCriteria, since?: Date | null) {
  const f: Record<string, unknown> = { businessId: b._id, deletedAt: null, 'publicListing.published': true, status: { $in: LIVE }, listingPurpose: c.purpose === 'RENTAL' ? 'RENT' : 'SALE' };
  if (since) f['publicListing.publishedAt'] = { $gt: since };
  if (c.propertyTypes?.length) f.propertyType = { $in: c.propertyTypes };
  if (c.societies?.length) f.society = { $in: c.societies.map((s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')) };
  if (c.minBudget || c.maxBudget) f.askingPrice = { ...(c.minBudget ? { $gte: c.minBudget } : {}), ...(c.maxBudget ? { $lte: c.maxBudget } : {}) };
  if (c.bedroomsMin) f.bedrooms = { $gte: c.bedroomsMin };
  return f;
}

export const buyerToolsService = {
  /* ───────────── Projects on the agency website ───────────── */
  async projects(slug: string) {
    const b = await siteBySlug(slug);
    if (!(await flagService.isEnabled(String(b._id), FF.PUBLIC_PROJECTS))) return [];
    const list = await Project.find({ businessId: b._id, deletedAt: null, published: true }).sort({ updatedAt: -1 }).limit(50).lean<ProjectDoc[]>();
    return list.map((p) => {
      const pub = publicProject(p);
      return { _id: pub._id, slug: pub.slug, name: pub.name, type: pub.type, status: pub.status, city: pub.city, address: pub.address, coverUrl: pub.coverUrl, possessionDate: pub.possessionDate, progressPct: pub.progressPct, standing: pub.standing, available: pub.stats.available, from: p.unitTypes.length ? Math.min(...p.unitTypes.map((t) => t.basePrice).filter((x) => x > 0)) || null : null };
    });
  },

  async project(slug: string, projectSlug: string) {
    const b = await siteBySlug(slug);
    await flagService.assertEnabled(String(b._id), FF.PUBLIC_PROJECTS, 'Project pages are switched off');
    const p = await Project.findOne({ businessId: b._id, deletedAt: null, published: true, slug: projectSlug.toLowerCase() }).lean<ProjectDoc>();
    if (!p) throw notFound(ERROR_CODES.NOT_FOUND, 'This project is not on the website');
    const availability = await ProjectUnit.aggregate<{ _id: string | null; available: number; from: number }>([
      { $match: { businessId: b._id, projectId: p._id, deletedAt: null, status: 'AVAILABLE' } },
      { $group: { _id: '$unitTypeId', available: { $sum: 1 }, from: { $min: '$totalPrice' } } },
    ]);
    return publicProject(p, availability.map((a) => ({ unitTypeId: a._id, available: a.available, from: a.from })));
  },

  /**
   * The website's "Book a visit" and "Alert me" forms. The visitor becomes (or is matched to) a lead
   * as usual; a visit adds a site-visit follow-up at the asked time; an alert saves what they are
   * looking for and e-mails them new matching listings.
   */
  async request(
    slug: string,
    input: { name: string; phone: string; email?: string; message?: string; propertyId?: string; projectId?: string; visitAt?: Date; alert?: AlertCriteria; website?: string },
    ip?: string,
  ) {
    const b = await siteBySlug(slug);
    if (input.website) return { received: true };
    if (input.alert) await flagService.assertEnabled(String(b._id), FF.BUYER_ALERTS, 'Listing alerts are switched off');
    if (input.alert && !input.email) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Enter your e-mail to receive alerts');
    if (input.visitAt && new Date(input.visitAt).getTime() < Date.now() - 3_600_000) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Choose a visit time in the future');
    let project: ProjectDoc | null = null;
    if (input.projectId) {
      project = Types.ObjectId.isValid(input.projectId) ? await Project.findOne({ businessId: b._id, _id: input.projectId, deletedAt: null, published: true }).lean<ProjectDoc>() : null;
      if (!project) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'This project is not available');
    }
    if (input.propertyId && !(Types.ObjectId.isValid(input.propertyId) && (await Property.exists({ businessId: b._id, _id: input.propertyId, deletedAt: null, 'publicListing.published': true })))) {
      throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'This listing is no longer available');
    }
    const parts = [
      project ? `Project: ${project.name}` : null,
      input.visitAt ? `Wants to visit on ${new Date(input.visitAt).toISOString().slice(0, 16).replace('T', ' ')} (UTC)` : null,
      input.alert ? `Asked for listing alerts: ${input.alert.purpose.toLowerCase()}${input.alert.maxBudget ? ` up to ${formatPkr(input.alert.maxBudget)}` : ''}${input.alert.societies?.length ? ` in ${input.alert.societies.join(', ')}` : ''}` : null,
      input.message ?? null,
    ].filter(Boolean);
    const inquiry = await intakeLead(b, { channel: 'WEBSITE', name: input.name, phone: input.phone, email: input.email, message: parts.join(' — ').slice(0, 2000), propertyId: input.propertyId, ip });
    const ctx = systemAuth(b);
    const clientId = String(inquiry.clientId);
    if (input.visitAt) {
      const client = await Client.findOne({ businessId: b._id, _id: clientId }).select('assignedTo').lean();
      await followUpService.create(ctx, {
        clientId,
        ...(input.propertyId ? { propertyId: input.propertyId } : {}),
        type: 'PROPERTY_VISIT',
        dueAt: new Date(input.visitAt),
        priority: 'HIGH',
        notes: `Visit booked on the website${project ? ` for ${project.name}` : ''} — confirm the time with the buyer.`,
        assignedTo: client?.assignedTo ? String(client.assignedTo) : undefined,
      }).catch((err) => logger.warn({ err }, 'Visit follow-up failed'));
    }
    let unsubscribe: string | null = null;
    if (input.alert && input.email) {
      const token = randomBytes(24).toString('base64url');
      const c = await Client.findOne({ businessId: b._id, _id: clientId }).select('requirements').lean<ClientDoc>();
      const hasPrimary = !!c?.requirements?.some((r) => r.isPrimary);
      const requirement = { _id: new Types.ObjectId(), isPrimary: !hasPrimary, active: true, purpose: input.alert.purpose, propertyTypes: input.alert.propertyTypes ?? [], areas: input.alert.areas ?? [], societies: input.alert.societies ?? [], blocks: [], minBudget: input.alert.minBudget, maxBudget: input.alert.maxBudget, bedroomsMin: input.alert.bedroomsMin, notes: 'From website alert' };
      await Client.updateOne(
        { businessId: b._id, _id: clientId },
        { $set: { alerts: { enabled: true, email: input.email.toLowerCase(), lastSentAt: new Date(), token, createdAt: new Date() } }, $push: { requirements: requirement }, $inc: { version: 1 } },
      );
      unsubscribe = token;
    }
    return { received: true, alerts: !!unsubscribe };
  },

  async unsubscribe(token: string) {
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) throw notFound(ERROR_CODES.NOT_FOUND, 'This link is not valid');
    const r = await Client.updateOne({ 'alerts.token': token }, { $set: { 'alerts.enabled': false } }).setOptions({ skipTenantGuard: true });
    if (!r.matchedCount) throw notFound(ERROR_CODES.NOT_FOUND, 'This link is not valid');
    return { unsubscribed: true };
  },

  /** Job: e-mails each subscribed buyer the listings published since their last alert that fit. */
  async sendAlerts(now = new Date()): Promise<number> {
    const subs = await Client.find({ 'alerts.enabled': true, deletedAt: null, 'alerts.lastSentAt': { $lt: new Date(now.getTime() - 20 * 3_600_000) } })
      .select('businessId fullName requirements alerts')
      .setOptions({ skipTenantGuard: true })
      .limit(500)
      .lean<ClientDoc[]>();
    let sent = 0;
    for (const c of subs) {
      try {
        const b = await Business.findOne({ _id: c.businessId, status: 'ACTIVE', 'website.enabled': true }).lean<BusinessDoc>();
        const req = c.requirements?.find((r) => r.active && r.notes === 'From website alert') ?? c.requirements?.find((r) => r.active);
        if (!b || !req || !c.alerts) continue;
        if (!(await flagService.isEnabled(String(b._id), FF.BUYER_ALERTS))) continue;
        const props = await Property.find(criteriaFilter(b, { purpose: req.purpose, propertyTypes: req.propertyTypes, societies: req.societies, minBudget: req.minBudget, maxBudget: req.maxBudget, bedroomsMin: req.bedroomsMin }, c.alerts.lastSentAt))
          .select('propertyId propertyType society block city askingPrice publicListing.headline')
          .sort({ 'publicListing.publishedAt': -1 })
          .limit(10)
          .lean();
        await Client.updateOne({ businessId: c.businessId, _id: c._id }, { $set: { 'alerts.lastSentAt': now } });
        if (!props.length) continue;
        const home = (await tenantService.urlForBusiness(String(b._id))).replace(/\/$/, '');
        const lines = props.map((p) => `• ${p.publicListing?.headline || [p.block, p.society, p.city].filter(Boolean).join(', ')} — ${formatPkr(p.askingPrice)}\n  ${home}/w/${b.website?.slug}/p/${p._id}`);
        await mailService.send({
          to: c.alerts.email,
          subject: `${props.length} new listing${props.length > 1 ? 's' : ''} for you — ${b.name}`,
          text: `Dear ${c.fullName},\n\nNew listings that fit what you asked for:\n\n${lines.join('\n\n')}\n\nReply to this e-mail or call us to arrange a visit.\n\nTo stop these e-mails: ${home}/api/public/alerts/off/${c.alerts.token}`,
        });
        sent++;
      } catch (err) {
        logger.warn({ err, clientId: String(c._id) }, 'Listing alert failed');
      }
    }
    return sent;
  },

  /** Normalises a phone for lookups (exported for tests). */
  phone: (v: string) => normalizePhone(v) ?? v,
};

