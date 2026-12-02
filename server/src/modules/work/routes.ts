import { Router } from 'express';
import { z } from 'zod';
import { APPROVAL_KINDS, APPROVAL_REQUEST_STATUSES, PERMISSIONS, TASK_LINK_TYPES, TASK_PRIORITIES, TASK_RECURRENCES, TASK_STATUSES } from '@recrm/shared';
import { authOf } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { asyncHandler as h, sendSuccess } from '../../utils/http';
import { idParams, objectId, pagination } from '../../validators/common';
import { paged, q } from '../common';
import { approvalService, taskService, taskTemplateService } from './service';

const text = (max: number) => z.string().trim().max(max);
const link = z.object({ type: z.enum(TASK_LINK_TYPES), id: objectId, label: text(160).nullable().optional() }).strict();
const taskBody = z
  .object({
    title: text(200).min(2),
    description: text(4000).nullable().optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    dueAt: z.coerce.date().nullable().optional(),
    assigneeId: objectId.optional(),
    link: link.nullable().optional(),
    recurrence: z.enum(TASK_RECURRENCES).optional(),
  })
  .strict();
const taskList = pagination.extend({ status: z.enum(TASK_STATUSES).optional(), scope: z.enum(['mine', 'all', 'created']).optional(), overdue: z.coerce.boolean().optional(), q: text(100).optional(), linkType: z.enum(TASK_LINK_TYPES).optional(), linkId: objectId.optional() });
const templateBody = z
  .object({
    name: text(120).min(2),
    description: text(1000).nullable().optional(),
    steps: z.array(z.object({ title: text(200).min(2), description: text(2000).nullable().optional(), offsetDays: z.number().int().min(0).max(365), priority: z.enum(TASK_PRIORITIES) }).strict()).min(1).max(30),
    active: z.boolean().optional(),
  })
  .strict();
const approvalBody = z
  .object({
    kind: z.enum(APPROVAL_KINDS),
    title: text(200).min(3),
    description: text(4000).nullable().optional(),
    amount: z.number().min(0).max(1e13).nullable().optional(),
    approverId: objectId.nullable().optional(),
    requestKey: text(80).nullable().optional(),
  })
  .strict();

/** /tasks, /task-templates, /approvals — core work engine (every plan). */
export const workRoutes = Router();
const r = workRoutes;

r.get('/tasks', validate({ query: taskList }), h(async (req, res) => {
  const x = q<z.infer<typeof taskList>>(req);
  paged(res, x.page, x.limit, await taskService.list(authOf(req), x));
}));
r.get('/tasks/summary', h(async (req, res) => sendSuccess(res, await taskService.summary(authOf(req)))));
r.post('/tasks', validate({ body: taskBody }), h(async (req, res) => sendSuccess(res, await taskService.create(authOf(req), req.body), { status: 201, message: 'Task created' })));
r.get('/tasks/:id', validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await taskService.get(authOf(req), req.params.id))));
r.patch('/tasks/:id', validate({ params: idParams, body: taskBody.partial().extend({ status: z.enum(TASK_STATUSES).optional() }).strict() }), h(async (req, res) => sendSuccess(res, await taskService.update(authOf(req), req.params.id, req.body))));
r.post('/tasks/:id/complete', validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await taskService.complete(authOf(req), req.params.id), { message: 'Task completed' })));
r.delete('/tasks/:id', validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await taskService.remove(authOf(req), req.params.id))));

r.get('/task-templates', h(async (req, res) => sendSuccess(res, await taskTemplateService.list(authOf(req)))));
r.post('/task-templates', requirePermission(PERMISSIONS.SETTINGS_MANAGE), validate({ body: templateBody }), h(async (req, res) => sendSuccess(res, await taskTemplateService.save(authOf(req), null, req.body), { status: 201 })));
r.put('/task-templates/:id', requirePermission(PERMISSIONS.SETTINGS_MANAGE), validate({ params: idParams, body: templateBody }), h(async (req, res) => sendSuccess(res, await taskTemplateService.save(authOf(req), req.params.id, req.body))));
r.delete('/task-templates/:id', requirePermission(PERMISSIONS.SETTINGS_MANAGE), validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await taskTemplateService.remove(authOf(req), req.params.id))));
r.post('/task-templates/:id/apply', validate({ params: idParams, body: z.object({ assigneeId: objectId.optional(), startAt: z.coerce.date().optional(), link: link.nullable().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await taskTemplateService.apply(authOf(req), req.params.id, req.body), { status: 201, message: 'Action plan started' })));

const approvalList = pagination.extend({ status: z.enum(APPROVAL_REQUEST_STATUSES).optional(), scope: z.enum(['to_decide', 'mine', 'all']).optional() });
r.get('/approvals', validate({ query: approvalList }), h(async (req, res) => {
  const x = q<z.infer<typeof approvalList>>(req);
  paged(res, x.page, x.limit, await approvalService.list(authOf(req), x));
}));
r.get('/approvals/pending-count', h(async (req, res) => sendSuccess(res, { count: await approvalService.pendingCount(authOf(req)) })));
r.get('/approvals/policies', h(async (req, res) => sendSuccess(res, await approvalService.policies(authOf(req)))));
r.put('/approvals/policies', requirePermission(PERMISSIONS.SETTINGS_MANAGE), validate({ body: z.object({ policies: z.array(z.object({ kind: z.enum(APPROVAL_KINDS), minAmount: z.number().min(0).max(1e13), requiredApprovals: z.number().int().min(1).max(3) }).strict()).max(50) }).strict() }), h(async (req, res) => sendSuccess(res, await approvalService.savePolicies(authOf(req), req.body.policies))));
r.post('/approvals', validate({ body: approvalBody }), h(async (req, res) => sendSuccess(res, await approvalService.request(authOf(req), req.body), { status: 201, message: 'Approval requested' })));
r.get('/approvals/:id', validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await approvalService.get(authOf(req), req.params.id))));
r.post('/approvals/:id/decide', validate({ params: idParams, body: z.object({ decision: z.enum(['APPROVED', 'REJECTED']), note: text(1000).nullable().optional() }).strict() }), h(async (req, res) => sendSuccess(res, await approvalService.decide(authOf(req), req.params.id, req.body.decision, req.body.note))));
r.post('/approvals/:id/cancel', validate({ params: idParams }), h(async (req, res) => sendSuccess(res, await approvalService.cancel(authOf(req), req.params.id))));
