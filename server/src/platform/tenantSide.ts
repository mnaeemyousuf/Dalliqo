import { Types } from 'mongoose';
import { ERROR_CODES, type AnnouncementView, type Branding } from '@recrm/shared';
import { Business, type BusinessDoc } from '../models/Business';
import type { AuthContext } from '../types/context';
import { AppError } from '../utils/AppError';
import { auditService } from '../services/auditService';
import { licenseService } from './licenseService';
import { Announcement, PlatformSettings } from './models';
import { platformService } from './platformService';

/**
 * What tenants themselves see of the platform layer: announcements, their own white-label
 * branding and custom domain (when the plan allows white-label), and the platform's support info.
 */
export const tenantSide = {
  async announcements(businessId: string): Promise<AnnouncementView[]> {
    const now = new Date();
    const plan = (await licenseService.effective(businessId)).plan;
    const rows = await Announcement.find({
      active: true,
      $and: [
        { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
        { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
        { $or: [{ plans: { $size: 0 } }, { plans: plan }] },
        { $or: [{ businessIds: { $size: 0 } }, { businessIds: new Types.ObjectId(businessId) }] },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();
    return rows.map((a) => ({ _id: String(a._id), title: a.title, body: a.body, level: a.level, linkUrl: a.linkUrl ?? null, linkLabel: a.linkLabel ?? null, startsAt: a.startsAt?.toISOString() ?? null, endsAt: a.endsAt?.toISOString() ?? null }));
  },

  async support() {
    const s = await PlatformSettings.findById('global').select('productName supportEmail supportPhone maintenanceMessage').lean();
    return { productName: s?.productName ?? 'Stateown', supportEmail: s?.supportEmail ?? null, supportPhone: s?.supportPhone ?? null, maintenanceMessage: s?.maintenanceMessage ?? null };
  },

  async branding(businessId: string) {
    const b = await Business.findById(businessId).select('branding customDomain name').lean<BusinessDoc>();
    const e = await licenseService.effective(businessId);
    return {
      whiteLabel: !!e.whiteLabel,
      branding: b?.branding ?? {},
      customDomain: b?.customDomain ? { host: b.customDomain.host, verified: !!b.customDomain.verifiedAt, record: { type: 'TXT', name: `_stateown-verify.${b.customDomain.host}`, value: b.customDomain.token } } : null,
    };
  },

  async assertWhiteLabel(businessId: string) {
    if (!(await licenseService.effective(businessId)).whiteLabel) {
      throw new AppError(403, ERROR_CODES.MODULE_NOT_IN_PLAN, 'Custom branding and domains are part of the white-label plans. Ask us to upgrade your plan.');
    }
  },

  async setBranding(auth: AuthContext, input: Branding) {
    await this.assertWhiteLabel(auth.businessId);
    const clean = platformService.validateBranding(input);
    await Business.updateOne({ _id: auth.businessId }, { $set: Object.fromEntries(Object.entries(clean).map(([k, v]) => [`branding.${k}`, v])) });
    licenseService.forget(auth.businessId);
    await auditService.record(auth, { action: 'business.branding_changed', entityType: 'business', entityId: new Types.ObjectId(auth.businessId) });
    return this.branding(auth.businessId);
  },

  async setDomain(auth: AuthContext, host: string | null) {
    await this.assertWhiteLabel(auth.businessId);
    await platformService.setDomain(auth.userId, auth.businessId, host);
    await auditService.record(auth, { action: 'business.custom_domain_set', entityType: 'business', entityId: new Types.ObjectId(auth.businessId), entityLabel: host ?? '(removed)' });
    return this.branding(auth.businessId);
  },

  async verifyDomain(auth: AuthContext) {
    await this.assertWhiteLabel(auth.businessId);
    await platformService.verifyDomain(auth.businessId);
    return this.branding(auth.businessId);
  },

  /** Branding the sign-in page of a tenant shows (public, no secrets). */
  async publicBranding(businessId: string) {
    const b = await Business.findById(businessId).select('name branding').lean<BusinessDoc>();
    if (!b) return null;
    const e = await licenseService.effective(businessId);
    const br = e.whiteLabel ? (b.branding ?? {}) : {};
    return {
      name: br.displayName || b.name,
      logoUrl: br.logoUrl ?? null,
      faviconUrl: br.faviconUrl ?? null,
      primaryColor: br.primaryColor ?? null,
      accentColor: br.accentColor ?? null,
      loginTitle: br.loginTitle ?? null,
      loginSubtitle: br.loginSubtitle ?? null,
      supportEmail: br.supportEmail ?? null,
      supportPhone: br.supportPhone ?? null,
      hidePoweredBy: !!br.hidePoweredBy,
    };
  },
};
