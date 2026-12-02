import { Router } from 'express';
import { Schema, model, type Types } from 'mongoose';
import { z } from 'zod';
import { ALL_PERMISSIONS, ERROR_CODES, PERMISSIONS, isPermission, type Permission } from '@recrm/shared';
import { authOf } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { BusinessMember } from '../../models/BusinessMember';
import { tenantFields, tenantGuardPlugin } from '../../models/plugins/tenant';
import { auditService } from '../../services/auditService';
import { memberService } from '../../services/memberService';
import type { AuthContext, RequestMeta } from '../../types/context';
import { badRequest, conflict } from '../../utils/AppError';
import { asyncHandler as h, sendSuccess } from '../../utils/http';
import { idParams, objectId } from '../../validators/common';
import { found, meta, oid } from '../common';

/**
 * Tenant-defined roles: a named permission set (e.g. "Project sales officer"). Applying a role sets the
 * members' permissions through the normal member rules (audit, events); editing the role re-applies it
 * to every member still linked to it. Owners keep every permission regardless.
 */
export interface RoleTemplateDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  description?: string | null;
  permissions: Permission[];
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const schema = new Schema<RoleTemplateDoc>(
  {
    ...tenantFields,
    name: { type: String, required: true, maxlength: 80 },
    description: { type: String, maxlength: 500, default: null },
    permissions: { type: [{ type: String, enum: ALL_PERMISSIONS }], default: [] },
  },
  { timestamps: true, versionKey: false },
);
schema.index({ businessId: 1, name: 1 }, { unique: true });
schema.plugin(tenantGuardPlugin);
export const RoleTemplate = model<RoleTemplateDoc>('RoleTemplate', schema, 'roleTemplates');

const clean = (ps: string[]) => [...new Set(ps.filter(isPermission))];

export const roleService = {
  async list(auth: AuthContext) {
    const rows = await RoleTemplate.find({ businessId: auth.businessId }).sort({ name: 1 }).lean();
    const counts = await BusinessMember.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { businessId: oid(auth.businessId), roleTemplateId: { $ne: null }, status: { $ne: 'REMOVED' } } }, { $group: { _id: '$roleTemplateId', n: { $sum: 1 } } }]);
    return rows.map((r) => ({ ...r, members: counts.find((c) => String(c._id) === String(r._id))?.n ?? 0 }));
  },

  async save(auth: AuthContext, id: string | null, input: { name: string; description?: string | null; permissions: string[] }, m: RequestMeta) {
    const permissions = clean(input.permissions);
    // Nobody can create a role with more power than they hold.
    const beyond = permissions.filter((p) => !auth.permissions.includes(p));
    if (beyond.length) throw badRequest(ERROR_CODES.VALIDATION_ERROR, `You cannot grant permissions you do not have: ${beyond.join(', ')}`);
    let doc: RoleTemplateDoc;
    try {
      doc = id
        ? found(await RoleTemplate.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { name: input.name, description: input.description ?? null, permissions, updatedBy: oid(auth.userId) } }, { new: true }).lean<RoleTemplateDoc>(), 'Role')
        : (await RoleTemplate.create({ name: input.name, description: input.description ?? null, permissions, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId })).toObject();
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw conflict(ERROR_CODES.DUPLICATE_KEY, 'A role with this name already exists');
      throw err;
    }
    await auditService.record(auth, { action: id ? 'role.updated' : 'role.created', entityType: 'role', entityId: doc._id, entityLabel: doc.name });
    if (id) {
      const linked = await BusinessMember.find({ businessId: auth.businessId, roleTemplateId: doc._id, role: { $ne: 'OWNER' }, status: { $ne: 'REMOVED' } }).select('_id').lean();
      for (const mbr of linked) await memberService.update(auth, String(mbr._id), { permissions }, m);
    }
    return doc;
  },

  async apply(auth: AuthContext, id: string, memberIds: string[], m: RequestMeta) {
    const role = found(await RoleTemplate.findOne({ businessId: auth.businessId, _id: id }).lean<RoleTemplateDoc>(), 'Role');
    let applied = 0;
    for (const mid of [...new Set(memberIds)]) {
      await memberService.update(auth, mid, { permissions: role.permissions }, m);
      await BusinessMember.updateOne({ businessId: auth.businessId, _id: oid(mid), role: { $ne: 'OWNER' } }, { $set: { roleTemplateId: role._id } });
      applied++;
    }
    return { applied };
  },

  async remove(auth: AuthContext, id: string) {
    const role = found(await RoleTemplate.findOneAndDelete({ businessId: auth.businessId, _id: id }).lean(), 'Role');
    // Members keep their current permissions; they just stop following the role.
    await BusinessMember.updateMany({ businessId: auth.businessId, roleTemplateId: role._id }, { $set: { roleTemplateId: null } });
    await auditService.record(auth, { action: 'role.deleted', entityType: 'role', entityId: role._id, entityLabel: role.name });
    return { deleted: true };
  },
};

export const roleRoutes = Router();
const body = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(500).nullable().optional(), permissions: z.array(z.string()).max(ALL_PERMISSIONS.length) }).strict();
roleRoutes.use('/role-templates', requirePermission(PERMISSIONS.MEMBERS_MANAGE));
roleRoutes.get('/role-templates', h(async (req, res) => sendSuccess(res, await roleService.list(authOf(req)))));
roleRoutes.post('/role-templates', validate({ body }), h(async (req, res) => sendSuccess(res, await roleService.save(authOf(req), null, req.body, meta(req)), { status: 201 })));
roleRoutes.put('/role-templates/:id', validate({ params: idParams, body }), h(async (req, res) => sendSuccess(res, await roleService.save(authOf(req), req.params.id, req.body, meta(req)))));
roleRoutes.delete('/role-templates/:id', validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await roleService.remove(authOf(req), req.params.id))));
roleRoutes.post('/role-templates/:id/apply', validate({ params: idParams, body: z.object({ memberIds: z.array(objectId).min(1).max(500) }).strict() }), h(async (req, res) => sendSuccess(res, await roleService.apply(authOf(req), req.params.id, req.body.memberIds, meta(req)), { message: 'Role applied' })));
