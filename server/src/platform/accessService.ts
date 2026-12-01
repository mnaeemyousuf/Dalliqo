import type { NextFunction, Request, Response } from 'express';
import { ERROR_CODES, PLATFORM_ROLE_PERMISSIONS, type PlatformPermission, type PlatformRole } from '@recrm/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { Business } from '../models/Business';
import { User } from '../models/User';
import { authOf } from '../middleware/authenticate';
import { AppError } from '../utils/AppError';
import { PlatformAdmin, PlatformAudit } from './models';

/**
 * Who is platform staff, and what they may do. Staff are stored in `platformAdmins` with a role;
 * the e-mails in PLATFORM_ADMIN_EMAILS are always SUPER_ADMIN (the bootstrap: the first super
 * admin of a new installation). Platform permissions are separate from tenant permissions: no
 * tenant role can hold them.
 */
export interface PlatformAccess {
  userId: string;
  email: string;
  role: PlatformRole;
  permissions: readonly PlatformPermission[];
  bootstrap: boolean;
}

const TTL = env.PLATFORM_CACHE_MS;
const cache = new Map<string, { at: number; access: PlatformAccess | null }>();

const bootstrapEmails = () => new Set((env.PLATFORM_ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean));

export const accessService = {
  async of(userId: string): Promise<PlatformAccess | null> {
    const hit = cache.get(userId);
    if (hit && Date.now() - hit.at < TTL) return hit.access;
    const [user, admin] = await Promise.all([User.findById(userId).select('email status').lean(), PlatformAdmin.findOne({ userId, active: true }).lean()]);
    let access: PlatformAccess | null = null;
    if (user && user.status === 'ACTIVE') {
      const email = String(user.email).toLowerCase();
      if (bootstrapEmails().has(email)) access = { userId, email, role: 'SUPER_ADMIN', permissions: PLATFORM_ROLE_PERMISSIONS.SUPER_ADMIN, bootstrap: true };
      else if (admin) access = { userId, email, role: admin.role, permissions: PLATFORM_ROLE_PERMISSIONS[admin.role], bootstrap: false };
    }
    cache.set(userId, { at: Date.now(), access });
    return access;
  },

  forget(userId?: string) {
    if (userId) cache.delete(userId);
    else cache.clear();
  },

  async assert(userId: string, permission?: PlatformPermission): Promise<PlatformAccess> {
    const a = await this.of(userId);
    if (!a) throw new AppError(403, ERROR_CODES.PLATFORM_FORBIDDEN, 'Platform administrators only');
    if (permission && !a.permissions.includes(permission)) throw new AppError(403, ERROR_CODES.PLATFORM_FORBIDDEN, 'Your platform role does not allow this');
    return a;
  },
};

/** Route guard: platform staff with the permission. Puts the access on req.platform. */
export const requirePlatform = (permission?: PlatformPermission) => (req: Request, _res: Response, next: NextFunction) => {
  accessService
    .assert(authOf(req).userId, permission)
    .then((a) => {
      (req as Request & { platform?: PlatformAccess }).platform = a;
      next();
    }, next);
};

export const platformOf = (req: Request): PlatformAccess => {
  const a = (req as Request & { platform?: PlatformAccess }).platform;
  if (!a) throw new AppError(403, ERROR_CODES.PLATFORM_FORBIDDEN, 'Platform administrators only');
  return a;
};

const SECRET_KEYS = /pass(word)?|token|secret|key|hash|otp|pin/i;
/** Removes anything that looks like a secret before it is written to the audit log. */
export function redact(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, SECRET_KEYS.test(k) ? '[redacted]' : redact(x)]));
  }
  return v;
}

export const platformAudit = {
  /** Every platform action is recorded; failures are logged but never undo the action. */
  async record(actor: PlatformAccess, action: string, input: { businessId?: string | null; details?: Record<string, unknown>; ip?: string } = {}) {
    try {
      const business = input.businessId ? await Business.findById(input.businessId).select('name').lean() : null;
      await PlatformAudit.create({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action,
        businessId: input.businessId ?? null,
        businessName: business?.name ?? null,
        details: input.details ? (redact(input.details) as Record<string, unknown>) : null,
        ip: input.ip ?? null,
      });
    } catch (err) {
      logger.error({ err, action }, 'Failed to write platform audit log');
    }
  },
};
