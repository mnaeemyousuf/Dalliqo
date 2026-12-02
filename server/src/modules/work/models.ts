import { Schema, model, type Types } from 'mongoose';
import { APPROVAL_KINDS, APPROVAL_REQUEST_STATUSES, TASK_LINK_TYPES, TASK_PRIORITIES, TASK_RECURRENCES, TASK_STATUSES, type ApprovalKind, type ApprovalRequestStatus, type TaskLinkType, type TaskPriority, type TaskRecurrence, type TaskStatus } from '@recrm/shared';
import { tenantFields, tenantGuardPlugin } from '../../models/plugins/tenant';

export interface TaskLink {
  type: TaskLinkType;
  id: Types.ObjectId;
  label?: string | null;
}

export interface TaskDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt?: Date | null;
  assigneeId: Types.ObjectId;
  link?: TaskLink | null;
  recurrence: TaskRecurrence;
  /** Tasks created together from a template share this id. */
  planRunId?: Types.ObjectId | null;
  templateId?: Types.ObjectId | null;
  /** Created by the AI assistant (after the user confirmed). */
  source: 'USER' | 'TEMPLATE' | 'AI' | 'SYSTEM';
  completedAt?: Date | null;
  completedBy?: Types.ObjectId | null;
  overdueNotifiedAt?: Date | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const linkSchema = new Schema<TaskLink>({ type: { type: String, enum: TASK_LINK_TYPES, required: true }, id: { type: Schema.Types.ObjectId, required: true }, label: { type: String, maxlength: 160, default: null } }, { _id: false });

const taskSchema = new Schema<TaskDoc>(
  {
    ...tenantFields,
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, maxlength: 4000, default: null },
    status: { type: String, enum: TASK_STATUSES, default: 'OPEN' },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'MEDIUM' },
    dueAt: { type: Date, default: null },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    link: { type: linkSchema, default: null },
    recurrence: { type: String, enum: TASK_RECURRENCES, default: 'NONE' },
    planRunId: { type: Schema.Types.ObjectId, default: null },
    templateId: { type: Schema.Types.ObjectId, default: null },
    source: { type: String, enum: ['USER', 'TEMPLATE', 'AI', 'SYSTEM'], default: 'USER' },
    completedAt: { type: Date, default: null },
    completedBy: { type: Schema.Types.ObjectId, default: null },
    overdueNotifiedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);
taskSchema.index({ businessId: 1, assigneeId: 1, status: 1, dueAt: 1 });
taskSchema.index({ businessId: 1, status: 1, dueAt: 1 });
taskSchema.index({ businessId: 1, 'link.type': 1, 'link.id': 1 });
taskSchema.plugin(tenantGuardPlugin);
export const Task = model<TaskDoc>('Task', taskSchema, 'tasks');

/** An action plan: a named list of tasks created together, each due N days after the start. */
export interface TaskTemplateDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  description?: string | null;
  steps: { title: string; description?: string | null; offsetDays: number; priority: TaskPriority }[];
  active: boolean;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const templateSchema = new Schema<TaskTemplateDoc>(
  {
    ...tenantFields,
    name: { type: String, required: true, maxlength: 120 },
    description: { type: String, maxlength: 1000, default: null },
    steps: {
      type: [new Schema({ title: { type: String, required: true, maxlength: 200 }, description: { type: String, maxlength: 2000, default: null }, offsetDays: { type: Number, min: 0, max: 365, default: 0 }, priority: { type: String, enum: TASK_PRIORITIES, default: 'MEDIUM' } }, { _id: false })],
      validate: [(v: unknown[]) => v.length > 0 && v.length <= 30, 'A template needs 1–30 steps'],
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false },
);
templateSchema.index({ businessId: 1, active: 1, name: 1 });
templateSchema.plugin(tenantGuardPlugin);
export const TaskTemplate = model<TaskTemplateDoc>('TaskTemplate', templateSchema, 'taskTemplates');

/** How many distinct approvers a request of a kind needs, by amount. */
export interface ApprovalPolicyDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  kind: ApprovalKind;
  /** Applies when the request amount is at least this (0 = always). */
  minAmount: number;
  requiredApprovals: number;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
}
const policySchema = new Schema<ApprovalPolicyDoc>(
  {
    ...tenantFields,
    kind: { type: String, enum: APPROVAL_KINDS, required: true },
    minAmount: { type: Number, min: 0, default: 0 },
    requiredApprovals: { type: Number, min: 1, max: 3, default: 1 },
  },
  { timestamps: true, versionKey: false },
);
policySchema.index({ businessId: 1, kind: 1, minAmount: 1 }, { unique: true });
policySchema.plugin(tenantGuardPlugin);
export const ApprovalPolicy = model<ApprovalPolicyDoc>('ApprovalPolicy', policySchema, 'approvalPolicies');

export interface ApprovalDecision {
  userId: Types.ObjectId;
  decision: 'APPROVED' | 'REJECTED';
  note?: string | null;
  at: Date;
}

export interface ApprovalDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  kind: ApprovalKind;
  title: string;
  description?: string | null;
  amount?: number | null;
  /** The record this approval decides (e.g. a change order); a module handler acts on the decision. */
  subjectType?: string | null;
  subjectId?: Types.ObjectId | null;
  /** Structured details shown to approvers (never secrets). */
  details?: Record<string, unknown> | null;
  status: ApprovalRequestStatus;
  requiredApprovals: number;
  /** Optional: only this member may decide. Otherwise any member with approvals:decide. */
  approverId?: Types.ObjectId | null;
  decisions: ApprovalDecision[];
  requestedBy: Types.ObjectId;
  /** Prepared by the AI assistant on the requester's behalf. */
  viaAi: boolean;
  decidedAt?: Date | null;
  /** Idempotency key from the caller (a retried request returns the same approval). */
  requestKey?: string | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const approvalSchema = new Schema<ApprovalDoc>(
  {
    ...tenantFields,
    kind: { type: String, enum: APPROVAL_KINDS, required: true },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, maxlength: 4000, default: null },
    amount: { type: Number, default: null },
    subjectType: { type: String, maxlength: 40, default: null },
    subjectId: { type: Schema.Types.ObjectId, default: null },
    details: { type: Schema.Types.Mixed, default: null },
    status: { type: String, enum: APPROVAL_REQUEST_STATUSES, default: 'PENDING' },
    requiredApprovals: { type: Number, min: 1, max: 3, default: 1 },
    approverId: { type: Schema.Types.ObjectId, default: null },
    decisions: {
      type: [new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, decision: { type: String, enum: ['APPROVED', 'REJECTED'], required: true }, note: { type: String, maxlength: 1000, default: null }, at: { type: Date, required: true } }, { _id: false })],
      default: [],
    },
    requestedBy: { type: Schema.Types.ObjectId, required: true },
    viaAi: { type: Boolean, default: false },
    decidedAt: { type: Date, default: null },
    requestKey: { type: String, maxlength: 80, default: null },
  },
  { timestamps: true, versionKey: false },
);
approvalSchema.index({ businessId: 1, status: 1, createdAt: -1 });
approvalSchema.index({ businessId: 1, subjectType: 1, subjectId: 1 });
approvalSchema.index({ businessId: 1, requestKey: 1 }, { unique: true, partialFilterExpression: { requestKey: { $type: 'string' } } });
approvalSchema.plugin(tenantGuardPlugin);
export const Approval = model<ApprovalDoc>('Approval', approvalSchema, 'approvals');
