import { Types } from 'mongoose';
import { ERROR_CODES } from '@recrm/shared';
import type { Request, Response } from 'express';
import { BusinessMember } from '../models/BusinessMember';
import type { AuthContext, TenantContext } from '../types/context';
import { badRequest, notFound } from '../utils/AppError';
import { pageMeta, sendSuccess } from '../utils/http';

/**
 * Shared helpers for the v3.1 modules (server/src/modules/*). Each module keeps its models,
 * service and routes together; every query carries `businessId` (enforced by the tenant guard).
 */

export const oid = (v: string | Types.ObjectId) => new Types.ObjectId(String(v));
export const isOid = (v: unknown): v is string => typeof v === 'string' && Types.ObjectId.isValid(v);
export const can = (auth: AuthContext, p: string) => auth.permissions.includes(p as never);
export const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent') });
export const q = <T>(req: Request) => req.query as unknown as T & { page: number; limit: number };
export const paged = <T>(res: Response, page: number, limit: number, r: { items: T[]; total: number }) => sendSuccess(res, r.items, { meta: pageMeta(page, limit, r.total) });
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The user must be an active member of this business (assignees, approvers, owners). */
export async function assertMember(ctx: TenantContext, userId: string): Promise<void> {
  if (!isOid(userId)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Choose a member of this business');
  const m = await BusinessMember.exists({ businessId: ctx.businessId, userId: oid(userId), status: 'ACTIVE' });
  if (!m) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Choose an active member of this business');
}

/** Active members holding a permission (owners always do). */
export async function membersWith(ctx: TenantContext, permission: string): Promise<string[]> {
  const rows = await BusinessMember.find({ businessId: ctx.businessId, status: 'ACTIVE', $or: [{ role: 'OWNER' }, { permissions: permission }] })
    .select('userId')
    .lean<{ userId: Types.ObjectId }[]>();
  return rows.map((r) => String(r.userId));
}

export function found<T>(doc: T | null | undefined, what = 'Record'): T {
  if (!doc) throw notFound(ERROR_CODES.NOT_FOUND, `${what} not found`);
  return doc;
}
