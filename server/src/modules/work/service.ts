import { Types } from 'mongoose';
import { ERROR_CODES, PERMISSIONS, type ApprovalKind, type TaskLinkType, type TaskPriority, type TaskRecurrence, type TaskStatus } from '@recrm/shared';
import { logger } from '../../config/logger';
import { auditService } from '../../services/auditService';
import { notificationService } from '../../services/notificationService';
import type { AuthContext, TenantContext } from '../../types/context';
import { AppError, badRequest, forbidden } from '../../utils/AppError';
import { assertMember, can, escapeRegex, found, membersWith, oid } from '../common';
import { webhookService } from '../integrations/webhooks';
import { Approval, ApprovalPolicy, Task, TaskTemplate, type ApprovalDoc, type TaskDoc } from './models';

const DAY = 86_400_000;

/* ═════════════ Tasks ═════════════ */

export interface TaskInput {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  dueAt?: Date | null;
  assigneeId?: string;
  link?: { type: TaskLinkType; id: string; label?: string | null } | null;
  recurrence?: TaskRecurrence;
}

const nextDue = (d: Date, r: TaskRecurrence) => {
  const n = new Date(d);
  if (r === 'DAILY') n.setUTCDate(n.getUTCDate() + 1);
  else if (r === 'WEEKLY') n.setUTCDate(n.getUTCDate() + 7);
  else if (r === 'MONTHLY') n.setUTCMonth(n.getUTCMonth() + 1);
  return n;
};

/** Members see their own tasks and the ones they created; tasks:read_all sees and reassigns everyone's. */
function visibleFilter(auth: AuthContext) {
  if (can(auth, PERMISSIONS.TASKS_READ_ALL)) return {};
  const me = oid(auth.userId);
  return { $or: [{ assigneeId: me }, { createdBy: me }] };
}

async function notifyAssignee(ctx: TenantContext, t: Pick<TaskDoc, '_id' | 'title' | 'assigneeId' | 'dueAt'>, title: string) {
  if (String(t.assigneeId) === ctx.userId) return;
  await notificationService
    .notify(ctx, { userIds: [String(t.assigneeId)], category: 'SYSTEM', title, body: `${t.title}${t.dueAt ? ` — due ${t.dueAt.toISOString().slice(0, 10)}` : ''}`, deepLink: `/tasks?task=${t._id}` })
    .catch(() => undefined);
}

export const taskService = {
  async list(auth: AuthContext, q: { page: number; limit: number; status?: TaskStatus; scope?: 'mine' | 'all' | 'created'; overdue?: boolean; q?: string; linkType?: TaskLinkType; linkId?: string }) {
    const filter: Record<string, unknown> = { businessId: auth.businessId, ...visibleFilter(auth) };
    if (q.scope === 'mine') filter.assigneeId = oid(auth.userId);
    if (q.scope === 'created') filter.createdBy = oid(auth.userId);
    if (q.status) filter.status = q.status;
    else filter.status = { $in: ['OPEN', 'IN_PROGRESS'] };
    if (q.overdue) filter.dueAt = { $lt: new Date() };
    if (q.q) filter.title = new RegExp(escapeRegex(q.q), 'i');
    if (q.linkType && q.linkId) Object.assign(filter, { 'link.type': q.linkType, 'link.id': oid(q.linkId) });
    const [items, total] = await Promise.all([
      Task.find(filter).sort({ dueAt: 1, priority: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).populate({ path: 'assigneeId', select: 'fullName', options: { skipTenantGuard: true } }).lean(),
      Task.countDocuments(filter),
    ]);
    return { items, total };
  },

  async summary(auth: AuthContext) {
    const me = oid(auth.userId);
    const now = new Date();
    const end = new Date(now.getTime() + DAY);
    const [open, overdue, today] = await Promise.all([
      Task.countDocuments({ businessId: auth.businessId, assigneeId: me, status: { $in: ['OPEN', 'IN_PROGRESS'] } }),
      Task.countDocuments({ businessId: auth.businessId, assigneeId: me, status: { $in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { $lt: now } }),
      Task.countDocuments({ businessId: auth.businessId, assigneeId: me, status: { $in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { $gte: now, $lt: end } }),
    ]);
    return { open, overdue, dueNext24h: today };
  },

  async get(auth: AuthContext, id: string) {
    return found(await Task.findOne({ businessId: auth.businessId, _id: id, ...visibleFilter(auth) }).lean(), 'Task');
  },

  async create(auth: AuthContext, input: TaskInput, source: TaskDoc['source'] = 'USER') {
    const assigneeId = input.assigneeId ?? auth.userId;
    if (assigneeId !== auth.userId && !can(auth, PERMISSIONS.TASKS_READ_ALL) && !can(auth, PERMISSIONS.MEMBERS_READ)) {
      throw forbidden(ERROR_CODES.FORBIDDEN, 'You can only create tasks for yourself');
    }
    await assertMember(auth, assigneeId);
    const doc = await Task.create({
      businessId: auth.businessId,
      createdBy: auth.userId,
      updatedBy: auth.userId,
      title: input.title,
      description: input.description ?? null,
      priority: input.priority ?? 'MEDIUM',
      dueAt: input.dueAt ?? null,
      assigneeId: oid(assigneeId),
      link: input.link ? { type: input.link.type, id: oid(input.link.id), label: input.link.label ?? null } : null,
      recurrence: input.recurrence ?? 'NONE',
      source,
    });
    await notifyAssignee(auth, doc, 'New task for you');
    return doc.toObject();
  },

  async update(auth: AuthContext, id: string, input: Partial<TaskInput> & { status?: TaskStatus }) {
    const t = await this.get(auth, id);
    const set: Record<string, unknown> = { updatedBy: oid(auth.userId) };
    for (const k of ['title', 'description', 'priority', 'dueAt', 'recurrence'] as const) if (input[k] !== undefined) set[k] = input[k];
    if (input.assigneeId && input.assigneeId !== String(t.assigneeId)) {
      if (!can(auth, PERMISSIONS.TASKS_READ_ALL) && String(t.createdBy) !== auth.userId) throw forbidden(ERROR_CODES.FORBIDDEN, 'Only the creator or a manager can reassign this task');
      await assertMember(auth, input.assigneeId);
      set.assigneeId = oid(input.assigneeId);
    }
    if (input.status) set.status = input.status;
    const updated = found(await Task.findOneAndUpdate({ businessId: auth.businessId, _id: t._id }, { $set: set }, { new: true }).lean(), 'Task');
    if (set.assigneeId) await notifyAssignee(auth, updated, 'Task assigned to you');
    if (input.status === 'DONE' && t.status !== 'DONE') return this.complete(auth, id, true);
    return updated;
  },

  /** Marks done; a recurring task schedules its next occurrence. */
  async complete(auth: AuthContext, id: string, alreadySet = false) {
    const t = await this.get(auth, id);
    if (t.status === 'DONE' && !alreadySet) return t;
    const done = found(await Task.findOneAndUpdate({ businessId: auth.businessId, _id: t._id }, { $set: { status: 'DONE', completedAt: new Date(), completedBy: oid(auth.userId), updatedBy: oid(auth.userId) } }, { new: true }).lean(), 'Task');
    if (t.recurrence !== 'NONE') {
      await Task.create({ ...t, _id: new Types.ObjectId(), status: 'OPEN', dueAt: nextDue(t.dueAt ?? new Date(), t.recurrence), completedAt: null, completedBy: null, overdueNotifiedAt: null, createdAt: undefined, updatedAt: undefined });
    }
    if (String(t.createdBy) !== auth.userId) {
      await notificationService.notify(auth, { userIds: [String(t.createdBy)], category: 'SYSTEM', title: 'Task completed', body: t.title, deepLink: `/tasks?task=${t._id}` }).catch(() => undefined);
    }
    void webhookService.emit(auth.businessId, 'task.completed', { id: String(t._id), title: t.title, link: t.link ? { type: t.link.type, id: String(t.link.id) } : null }).catch(() => undefined);
    return done;
  },

  async remove(auth: AuthContext, id: string) {
    const t = await this.get(auth, id);
    if (String(t.createdBy) !== auth.userId && !can(auth, PERMISSIONS.TASKS_READ_ALL)) throw forbidden(ERROR_CODES.FORBIDDEN, 'Only the creator or a manager can delete this task');
    await Task.deleteOne({ businessId: auth.businessId, _id: t._id });
    return { deleted: true };
  },

  /** Overdue reminders, once per task (job). */
  async notifyOverdue(now = new Date()): Promise<number> {
    const rows = await Task.find({ status: { $in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { $lt: now }, overdueNotifiedAt: null })
      .setOptions({ skipTenantGuard: true } as never)
      .limit(500)
      .lean<TaskDoc[]>();
    for (const t of rows) {
      const ctx = { businessId: String(t.businessId), userId: String(t.createdBy) } as TenantContext;
      await notificationService.notify(ctx, { userIds: [String(t.assigneeId)], category: 'SYSTEM', title: 'Task overdue', body: t.title, deepLink: `/tasks?task=${t._id}`, dedupeKey: `task-overdue:${t._id}` }).catch(() => undefined);
      await Task.updateOne({ businessId: t.businessId, _id: t._id }, { $set: { overdueNotifiedAt: now } });
    }
    return rows.length;
  },
};

/* ═════════════ Task templates (action plans) ═════════════ */

export const taskTemplateService = {
  list(auth: AuthContext) {
    return TaskTemplate.find({ businessId: auth.businessId }).sort({ active: -1, name: 1 }).lean();
  },
  async save(auth: AuthContext, id: string | null, input: { name: string; description?: string | null; steps: { title: string; description?: string | null; offsetDays: number; priority: TaskPriority }[]; active?: boolean }) {
    if (id) return found(await TaskTemplate.findOneAndUpdate({ businessId: auth.businessId, _id: id }, { $set: { ...input, updatedBy: oid(auth.userId) } }, { new: true, runValidators: true }).lean(), 'Template');
    return (await TaskTemplate.create({ ...input, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId })).toObject();
  },
  async remove(auth: AuthContext, id: string) {
    found(await TaskTemplate.findOneAndDelete({ businessId: auth.businessId, _id: id }).lean(), 'Template');
    return { deleted: true };
  },
  /** Creates every step as a task for the assignee, due `offsetDays` after the start. */
  async apply(auth: AuthContext, id: string, input: { assigneeId?: string; startAt?: Date; link?: TaskInput['link'] }, source: TaskDoc['source'] = 'TEMPLATE') {
    const tpl = found(await TaskTemplate.findOne({ businessId: auth.businessId, _id: id, active: true }).lean(), 'Template');
    const start = input.startAt ?? new Date();
    const runId = new Types.ObjectId();
    const created = [];
    for (const s of tpl.steps) {
      const t = await taskService.create(auth, { title: s.title, description: s.description ?? null, priority: s.priority, dueAt: new Date(start.getTime() + s.offsetDays * DAY), assigneeId: input.assigneeId, link: input.link ?? null }, source);
      await Task.updateOne({ businessId: auth.businessId, _id: t._id }, { $set: { planRunId: runId, templateId: tpl._id } });
      created.push(t);
    }
    await auditService.record(auth, { action: 'task_template.applied', entityType: 'taskTemplate', entityId: tpl._id, entityLabel: tpl.name });
    return { planRunId: String(runId), tasks: created.length };
  },
};

/* ═════════════ Approvals ═════════════ */

/** Modules react to final decisions on their subjects (e.g. a change order becomes APPROVED). */
type Handler = (ctx: AuthContext, a: ApprovalDoc) => Promise<void>;
const handlers = new Map<string, { onApproved?: Handler; onRejected?: Handler }>();
export function registerApprovalHandler(subjectType: string, h: { onApproved?: Handler; onRejected?: Handler }) {
  handlers.set(subjectType, h);
}

export interface ApprovalRequestInput {
  kind: ApprovalKind;
  title: string;
  description?: string | null;
  amount?: number | null;
  subjectType?: string | null;
  subjectId?: string | null;
  details?: Record<string, unknown> | null;
  approverId?: string | null;
  requestKey?: string | null;
}

export const approvalService = {
  async required(ctx: TenantContext, kind: ApprovalKind, amount: number | null | undefined): Promise<number> {
    const p = await ApprovalPolicy.findOne({ businessId: ctx.businessId, kind, minAmount: { $lte: amount ?? 0 } }).sort({ minAmount: -1 }).lean();
    return p?.requiredApprovals ?? 1;
  },

  async request(auth: AuthContext, input: ApprovalRequestInput, viaAi = false) {
    if (input.requestKey) {
      const existing = await Approval.findOne({ businessId: auth.businessId, requestKey: input.requestKey }).lean();
      if (existing) return existing; // idempotent retry
    }
    if (input.approverId) await assertMember(auth, input.approverId);
    const requiredApprovals = await this.required(auth, input.kind, input.amount);
    const doc = await Approval.create({
      businessId: auth.businessId,
      createdBy: auth.userId,
      updatedBy: auth.userId,
      requestedBy: auth.userId,
      kind: input.kind,
      title: input.title,
      description: input.description ?? null,
      amount: input.amount ?? null,
      subjectType: input.subjectType ?? null,
      subjectId: input.subjectId ? oid(input.subjectId) : null,
      details: input.details ?? null,
      approverId: input.approverId ? oid(input.approverId) : null,
      requiredApprovals,
      viaAi,
      requestKey: input.requestKey ?? null,
    });
    const approvers = input.approverId ? [input.approverId] : (await membersWith(auth, PERMISSIONS.APPROVALS_DECIDE)).filter((u) => u !== auth.userId);
    if (approvers.length) {
      await notificationService.notify(auth, { userIds: approvers, category: 'SYSTEM', title: 'Approval requested', body: `${doc.title}${doc.amount ? ` — ${doc.amount.toLocaleString()}` : ''}`, deepLink: `/approvals?approval=${doc._id}` }).catch(() => undefined);
    }
    await auditService.record(auth, { action: 'approval.requested', entityType: 'approval', entityId: doc._id, entityLabel: doc.title });
    return doc.toObject();
  },

  async list(auth: AuthContext, q: { page: number; limit: number; status?: string; scope?: 'to_decide' | 'mine' | 'all' }) {
    const filter: Record<string, unknown> = { businessId: auth.businessId };
    const decider = can(auth, PERMISSIONS.APPROVALS_DECIDE);
    if (q.scope === 'mine' || !decider) filter.requestedBy = oid(auth.userId);
    if (q.scope === 'to_decide' && decider) Object.assign(filter, { status: 'PENDING', requestedBy: { $ne: oid(auth.userId) }, 'decisions.userId': { $ne: oid(auth.userId) }, $or: [{ approverId: null }, { approverId: oid(auth.userId) }] });
    if (q.status) filter.status = q.status;
    const [items, total] = await Promise.all([
      Approval.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).populate({ path: 'requestedBy', select: 'fullName', options: { skipTenantGuard: true } }).lean(),
      Approval.countDocuments(filter),
    ]);
    return { items, total };
  },

  async get(auth: AuthContext, id: string) {
    const a = found(await Approval.findOne({ businessId: auth.businessId, _id: id }).lean(), 'Approval');
    if (!can(auth, PERMISSIONS.APPROVALS_DECIDE) && String(a.requestedBy) !== auth.userId) throw forbidden();
    return a;
  },

  /**
   * One approver's decision. Segregation of duties: the requester can never decide; each approver
   * counts once; a single rejection rejects; the request is approved when enough distinct approvals arrive.
   */
  async decide(auth: AuthContext, id: string, decision: 'APPROVED' | 'REJECTED', note?: string | null, retry = 0): Promise<unknown> {
    if (!can(auth, PERMISSIONS.APPROVALS_DECIDE)) throw forbidden(ERROR_CODES.FORBIDDEN, 'You cannot decide approvals');
    const a = found(await Approval.findOne({ businessId: auth.businessId, _id: id }).lean(), 'Approval');
    if (a.status !== 'PENDING') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'This request is already decided');
    if (String(a.requestedBy) === auth.userId) throw forbidden(ERROR_CODES.FORBIDDEN, 'You cannot approve your own request');
    if (a.approverId && String(a.approverId) !== auth.userId) throw forbidden(ERROR_CODES.FORBIDDEN, 'This request is assigned to another approver');
    if (a.decisions.some((d) => String(d.userId) === auth.userId)) throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'You have already decided this request');
    const approvals = a.decisions.filter((d) => d.decision === 'APPROVED').length + (decision === 'APPROVED' ? 1 : 0);
    const status = decision === 'REJECTED' ? 'REJECTED' : approvals >= a.requiredApprovals ? 'APPROVED' : 'PENDING';
    const updated = await Approval.findOneAndUpdate(
      // The decision count must still be what this status was computed from: two approvers deciding at the
      // same moment would otherwise both write PENDING and leave a fully approved request stuck.
      { businessId: auth.businessId, _id: a._id, status: 'PENDING', 'decisions.userId': { $ne: oid(auth.userId) }, decisions: { $size: a.decisions.length } },
      { $push: { decisions: { userId: oid(auth.userId), decision, note: note ?? null, at: new Date() } }, $set: { status, updatedBy: oid(auth.userId), ...(status !== 'PENDING' ? { decidedAt: new Date() } : {}) } },
      { new: true },
    ).lean();
    if (!updated) {
      // Another approver decided at the same moment: decide again against the fresh state (bounded).
      if (retry < 3) return this.decide(auth, id, decision, note, retry + 1);
      throw new AppError(409, ERROR_CODES.VERSION_CONFLICT, 'This request changed meanwhile; reload it');
    }
    await auditService.record(auth, { action: `approval.${decision.toLowerCase()}`, entityType: 'approval', entityId: a._id, entityLabel: a.title });
    if (status !== 'PENDING') {
      await notificationService.notify(auth, { userIds: [String(a.requestedBy)], category: 'SYSTEM', title: status === 'APPROVED' ? 'Request approved' : 'Request rejected', body: `${a.title}${note ? ` — ${note}` : ''}`, deepLink: `/approvals?approval=${a._id}` }).catch(() => undefined);
      const h = a.subjectType ? handlers.get(a.subjectType) : undefined;
      try {
        if (status === 'APPROVED') await h?.onApproved?.(auth, updated);
        else await h?.onRejected?.(auth, updated);
      } catch (err) {
        logger.error({ err, approval: String(a._id) }, 'Approval handler failed');
      }
      void webhookService.emit(auth.businessId, 'approval.decided', { id: String(a._id), kind: a.kind, status, subjectType: a.subjectType ?? null, subjectId: a.subjectId ? String(a.subjectId) : null }).catch(() => undefined);
    }
    return updated;
  },

  async cancel(auth: AuthContext, id: string) {
    const a = found(await Approval.findOne({ businessId: auth.businessId, _id: id }).lean(), 'Approval');
    if (String(a.requestedBy) !== auth.userId) throw forbidden(ERROR_CODES.FORBIDDEN, 'Only the requester can cancel');
    if (a.status !== 'PENDING') throw badRequest(ERROR_CODES.VALIDATION_ERROR, 'Only pending requests can be cancelled');
    const h = a.subjectType ? handlers.get(a.subjectType) : undefined;
    const updated = await Approval.findOneAndUpdate({ businessId: auth.businessId, _id: a._id, status: 'PENDING' }, { $set: { status: 'CANCELLED', decidedAt: new Date() } }, { new: true }).lean();
    if (!updated) throw new AppError(409, ERROR_CODES.VERSION_CONFLICT, 'This request was decided meanwhile; reload it');
    await h?.onRejected?.(auth, updated).catch(() => undefined);
    return updated;
  },

  async pendingCount(auth: AuthContext) {
    if (!can(auth, PERMISSIONS.APPROVALS_DECIDE)) return 0;
    return Approval.countDocuments({ businessId: auth.businessId, status: 'PENDING', requestedBy: { $ne: oid(auth.userId) }, 'decisions.userId': { $ne: oid(auth.userId) }, $or: [{ approverId: null }, { approverId: oid(auth.userId) }] });
  },

  policies(auth: AuthContext) {
    return ApprovalPolicy.find({ businessId: auth.businessId }).sort({ kind: 1, minAmount: 1 }).lean();
  },
  async savePolicies(auth: AuthContext, rows: { kind: ApprovalKind; minAmount: number; requiredApprovals: number }[]) {
    await ApprovalPolicy.deleteMany({ businessId: auth.businessId });
    if (rows.length) await ApprovalPolicy.insertMany(rows.map((r) => ({ ...r, businessId: auth.businessId, createdBy: auth.userId, updatedBy: auth.userId })));
    await auditService.record(auth, { action: 'approval_policies.saved', entityType: 'business', entityId: oid(auth.businessId) });
    return this.policies(auth);
  },
};
