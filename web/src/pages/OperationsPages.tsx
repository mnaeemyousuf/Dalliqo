import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import {
  APPROVAL_KINDS,
  ASSOCIATION_MEMBER_STATUSES,
  CONTRACTOR_TRADES,
  PERMISSIONS,
  PERMISSION_GROUPS,
  TASK_PRIORITIES,
  TASK_RECURRENCES,
  WEATHER_CONDITIONS,
  WEBHOOK_EVENTS,
  type ApprovalKind,
  type Permission,
  type TaskPriority,
} from '@recrm/shared';
import { approvalApi, associationApi, constructionApi, portfolioApi, roleApi, taskApi, webhookApi, type Approval, type Holding, type Task, type TaskTemplate } from '@/api/ops';
import { projectApi } from '@/api/stakeholders';
import { memberApi } from '@/api/endpoints';
import { Badge, Button, Card, Checkbox, EmptyState, ErrorState, Input, MetricTile, Modal, PageHeader, PageLoader, Pagination, Select, Switch, Tabs, Textarea, type BadgeColor } from '@/components/ui';
import { formatDate, formatPkr, relativeTime } from '@/lib/format';
import { useMembers, useOnError } from '@/lib/hooks';
import { useAuth, useCan } from '@/store/auth';
import { toast } from '@/store/toast';

/** Stable fallback: a new [] in a store selector would re-render forever. */
const NO_PERMISSIONS: readonly string[] = [];

const PRIORITY_COLOR: Record<TaskPriority, BadgeColor> = { LOW: 'gray', MEDIUM: 'blue', HIGH: 'amber', URGENT: 'red' };
const APPROVAL_COLOR: Record<string, BadgeColor> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red', CANCELLED: 'gray' };
const num = (v: string) => (v.trim() === '' ? null : Number(v));
const dayInput = (d?: string | null) => (d ? d.slice(0, 10) : '');

/* ═════════════ Tasks ═════════════ */

export function TasksPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canAll = useCan(PERMISSIONS.TASKS_READ_ALL);
  const members = useMembers();
  const [scope, setScope] = useState<'mine' | 'created' | 'all'>('mine');
  const [overdue, setOverdue] = useState(false);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const list = useQuery({ queryKey: ['tasks', scope, overdue, page], queryFn: () => taskApi.list({ scope, overdue: overdue || undefined, page, limit: 30 }) });
  const summary = useQuery({ queryKey: ['tasks', 'summary'], queryFn: taskApi.summary });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['tasks'] });
  const done = useMutation({ mutationFn: (id: string) => taskApi.complete(id), onSuccess: () => { toast.success(t('ops.task.done')); refresh(); }, onError });
  const assigneeName = (a: Task['assigneeId']) => (typeof a === 'string' ? members.name(a) ?? '—' : a.fullName);
  return (
    <div>
      <PageHeader title={t('ops.task.title')} subtitle={t('ops.task.subtitle')} actions={<div className="flex gap-2"><Button variant="secondary" onClick={() => setPlanOpen(true)}>{t('ops.task.startPlan')}</Button><Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" />{t('ops.task.new')}</Button></div>} />
      <div className="mb-4 grid grid-cols-3 gap-3 sm:max-w-xl">
        <MetricTile label={t('ops.task.mineOpen')} value={summary.data?.open ?? '—'} tone="brand" />
        <MetricTile label={t('ops.task.mineOverdue')} value={summary.data?.overdue ?? '—'} tone={summary.data?.overdue ? 'bad' : 'default'} />
        <MetricTile label={t('ops.task.mineNext24')} value={summary.data?.dueNext24h ?? '—'} />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Tabs tabs={[{ value: 'mine', label: t('ops.task.mine') }, { value: 'created', label: t('ops.task.created') }, ...(canAll ? [{ value: 'all' as const, label: t('ops.task.all') }] : [])]} value={scope} onChange={(v) => { setScope(v); setPage(1); }} />
        <Switch label={t('ops.task.overdueOnly')} checked={overdue} onChange={setOverdue} />
      </div>
      {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState onRetry={() => void list.refetch()} /> : !list.data!.items.length ? <EmptyState title={t('ops.task.empty')} /> : (
        <Card bodyClassName="!p-0">
          <ul className="divide-y divide-line">
            {list.data!.items.map((x) => {
              const late = x.dueAt && new Date(x.dueAt) < new Date();
              return (
                <li key={x._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <button aria-label={t('ops.task.markDone')} className="text-muted hover:text-green-600" onClick={() => done.mutate(x._id)}><CheckCircle2 className="h-5 w-5" /></button>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{x.title}</p>
                    <p className="text-xs text-muted">
                      {assigneeName(x.assigneeId)}
                      {x.dueAt && <> · <span className={late ? 'font-semibold text-red-600' : ''}>{formatDate(x.dueAt, true)}</span></>}
                      {x.recurrence !== 'NONE' && <> · {t(`ops.recurrence.${x.recurrence}`)}</>}
                      {x.link && <> · {x.link.type === 'client' ? <Link className="text-brand-600 hover:underline" to={`/clients/${x.link.id}`}>{x.link.label ?? t('nav.clients')}</Link> : x.link.label}</>}
                      {x.source === 'AI' && <> · AI</>}
                    </p>
                  </div>
                  <Badge color={PRIORITY_COLOR[x.priority]}>{t(`ops.priority.${x.priority}`)}</Badge>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {list.data && <Pagination page={page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} limit={30} onChange={setPage} />}
      <TaskModal open={adding} onClose={() => setAdding(false)} onSaved={refresh} />
      <PlanModal open={planOpen} onClose={() => setPlanOpen(false)} onSaved={refresh} />
    </div>
  );
}

function TaskModal({ open, onClose, onSaved }: { open: boolean; onClose(): void; onSaved(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const members = useMembers();
  const me = useAuth((s) => s.user?._id);
  const blank = { title: '', description: '', dueAt: '', priority: 'MEDIUM', recurrence: 'NONE', assigneeId: '' };
  const [f, setF] = useState(blank);
  const save = useMutation({
    mutationFn: () => taskApi.create({ title: f.title, description: f.description || null, dueAt: f.dueAt ? new Date(f.dueAt).toISOString() : null, priority: f.priority, recurrence: f.recurrence, assigneeId: f.assigneeId || undefined }),
    onSuccess: () => { toast.success(t('common.saved')); setF(blank); onSaved(); onClose(); },
    onError,
  });
  return (
    <Modal open={open} onClose={onClose} title={t('ops.task.new')} footer={<Button loading={save.isPending} disabled={f.title.length < 2} onClick={() => save.mutate()}>{t('common.save')}</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input wrapperClassName="sm:col-span-2" label={t('ops.task.titleField')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <Textarea wrapperClassName="sm:col-span-2" rows={2} label={t('ops.description')} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <Input label={t('ops.task.due')} type="datetime-local" value={f.dueAt} onChange={(e) => setF({ ...f, dueAt: e.target.value })} />
        <Select label={t('ops.task.priority')} options={TASK_PRIORITIES.map((p) => ({ value: p, label: t(`ops.priority.${p}`) }))} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} />
        <Select label={t('ops.task.repeat')} options={TASK_RECURRENCES.map((p) => ({ value: p, label: t(`ops.recurrence.${p}`) }))} value={f.recurrence} onChange={(e) => setF({ ...f, recurrence: e.target.value })} />
        {members.options.length > 0 && <Select label={t('ops.task.assignee')} options={[{ value: '', label: t('ops.task.me') }, ...members.options.filter((o) => o.value !== me)]} value={f.assigneeId} onChange={(e) => setF({ ...f, assigneeId: e.target.value })} />}
      </div>
    </Modal>
  );
}

function PlanModal({ open, onClose, onSaved }: { open: boolean; onClose(): void; onSaved(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const members = useMembers();
  const tpl = useQuery({ queryKey: ['task-templates'], queryFn: taskApi.templates, enabled: open });
  const [id, setId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const run = useMutation({ mutationFn: () => taskApi.applyTemplate(id, { assigneeId: assigneeId || undefined }), onSuccess: (r) => { toast.success(t('ops.task.planStarted', { n: r.tasks })); onSaved(); onClose(); }, onError });
  const active = (tpl.data ?? []).filter((x) => x.active);
  return (
    <Modal open={open} onClose={onClose} title={t('ops.task.startPlan')} footer={<Button disabled={!id} loading={run.isPending} onClick={() => run.mutate()}>{t('ops.task.start')}</Button>}>
      {!active.length ? <p className="text-sm text-muted">{t('ops.task.noTemplates')}</p> : (
        <div className="space-y-3">
          <Select label={t('ops.task.template')} options={[{ value: '', label: '—' }, ...active.map((x) => ({ value: x._id, label: `${x.name} (${x.steps.length})` }))]} value={id} onChange={(e) => setId(e.target.value)} />
          {members.options.length > 0 && <Select label={t('ops.task.assignee')} options={[{ value: '', label: t('ops.task.me') }, ...members.options]} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} />}
        </div>
      )}
    </Modal>
  );
}

/* ═════════════ Approvals ═════════════ */

export function ApprovalsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canDecide = useCan(PERMISSIONS.APPROVALS_DECIDE);
  const [scope, setScope] = useState<'to_decide' | 'mine' | 'all'>(canDecide ? 'to_decide' : 'mine');
  const [page, setPage] = useState(1);
  const [asking, setAsking] = useState(false);
  const [deciding, setDeciding] = useState<{ a: Approval; decision: 'APPROVED' | 'REJECTED' } | null>(null);
  const [note, setNote] = useState('');
  const list = useQuery({ queryKey: ['approvals', scope, page], queryFn: () => approvalApi.list({ scope, page, limit: 30 }) });
  const decide = useMutation({ mutationFn: () => approvalApi.decide(deciding!.a._id, deciding!.decision, note), onSuccess: () => { toast.success(t('common.saved')); setDeciding(null); setNote(''); void qc.invalidateQueries({ queryKey: ['approvals'] }); }, onError });
  const cancel = useMutation({ mutationFn: (id: string) => approvalApi.cancel(id), onSuccess: () => void qc.invalidateQueries({ queryKey: ['approvals'] }), onError });
  const me = useAuth((s) => s.user?._id);
  return (
    <div>
      <PageHeader title={t('ops.approval.title')} subtitle={t('ops.approval.subtitle')} actions={<Button onClick={() => setAsking(true)}><Plus className="h-4 w-4" />{t('ops.approval.request')}</Button>} />
      <div className="mb-3"><Tabs tabs={[...(canDecide ? [{ value: 'to_decide' as const, label: t('ops.approval.toDecide') }] : []), { value: 'mine', label: t('ops.approval.mine') }, ...(canDecide ? [{ value: 'all' as const, label: t('ops.approval.all') }] : [])]} value={scope} onChange={(v) => { setScope(v); setPage(1); }} /></div>
      {list.isLoading ? <PageLoader /> : !list.data?.items.length ? <EmptyState title={t('ops.approval.empty')} /> : (
        <Card bodyClassName="!p-0">
          <ul className="divide-y divide-line">
            {list.data.items.map((a) => {
              const requester = typeof a.requestedBy === 'string' ? a.requestedBy : a.requestedBy._id;
              return (
                <li key={a._id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{a.title}</p>
                    <p className="text-xs text-muted">{t(`ops.approvalKind.${a.kind}`)}{a.amount != null && <> · <span className="ltr-nums">{formatPkr(a.amount)}</span></>} · {typeof a.requestedBy === 'string' ? '' : a.requestedBy.fullName} · {relativeTime(a.createdAt)}{a.viaAi && ' · AI'}</p>
                    <p className="text-xs text-muted">{t('ops.approval.progress', { n: a.decisions.filter((d) => d.decision === 'APPROVED').length, of: a.requiredApprovals })}</p>
                    {a.description && <p className="mt-1 text-sm">{a.description}</p>}
                  </div>
                  <Badge color={APPROVAL_COLOR[a.status]}>{t(`ops.approvalStatus.${a.status}`)}</Badge>
                  {a.status === 'PENDING' && canDecide && requester !== me && !a.decisions.some((d) => d.userId === me) && (
                    <div className="flex gap-1">
                      <Button size="sm" onClick={() => setDeciding({ a, decision: 'APPROVED' })}><Check className="h-4 w-4" />{t('ops.approval.approve')}</Button>
                      <Button size="sm" variant="danger" onClick={() => setDeciding({ a, decision: 'REJECTED' })}><X className="h-4 w-4" />{t('ops.approval.reject')}</Button>
                    </div>
                  )}
                  {a.status === 'PENDING' && requester === me && <Button size="sm" variant="ghost" onClick={() => cancel.mutate(a._id)}>{t('common.cancel')}</Button>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {list.data && <Pagination page={page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} limit={30} onChange={setPage} />}
      <Modal open={!!deciding} onClose={() => setDeciding(null)} title={deciding?.decision === 'APPROVED' ? t('ops.approval.approve') : t('ops.approval.reject')} footer={<Button variant={deciding?.decision === 'APPROVED' ? 'primary' : 'danger'} loading={decide.isPending} onClick={() => decide.mutate()}>{t('common.confirm')}</Button>}>
        <p className="mb-2 text-sm">{deciding?.a.title}</p>
        <Textarea rows={2} label={t('ops.approval.note')} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
      <ApprovalRequestModal open={asking} onClose={() => setAsking(false)} />
    </div>
  );
}

export function ApprovalRequestModal({ open, onClose, initial }: { open: boolean; onClose(): void; initial?: { kind?: string; title?: string; description?: string; amount?: number | null } }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const [f, setF] = useState({ kind: initial?.kind ?? 'GENERIC', title: initial?.title ?? '', description: initial?.description ?? '', amount: initial?.amount != null ? String(initial.amount) : '' });
  const save = useMutation({ mutationFn: () => approvalApi.create({ kind: f.kind, title: f.title, description: f.description || null, amount: num(f.amount) }), onSuccess: () => { toast.success(t('ops.approval.sent')); void qc.invalidateQueries({ queryKey: ['approvals'] }); onClose(); }, onError });
  return (
    <Modal open={open} onClose={onClose} title={t('ops.approval.request')} footer={<Button loading={save.isPending} disabled={f.title.length < 3} onClick={() => save.mutate()}>{t('ops.approval.send')}</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={t('ops.approval.kind')} options={APPROVAL_KINDS.filter((k) => k !== 'AI_ACTION').map((k) => ({ value: k, label: t(`ops.approvalKind.${k}`) }))} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} />
        <Input label={t('ops.amount')} type="number" min={0} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <Input wrapperClassName="sm:col-span-2" label={t('ops.task.titleField')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <Textarea wrapperClassName="sm:col-span-2" rows={3} label={t('ops.description')} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </div>
    </Modal>
  );
}

/* ═════════════ Construction ═════════════ */

export function ConstructionPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.CONSTRUCTION_MANAGE);
  const projects = useQuery({ queryKey: ['projects', 'all'], queryFn: () => projectApi.list({ page: 1, limit: 100 }) });
  const [params, setParams] = useSearchParams();
  const pid = params.get('project') ?? projects.data?.items[0]?._id ?? '';
  const [tab, setTab] = useState<'reports' | 'changes' | 'contractors'>('reports');
  const summary = useQuery({ queryKey: ['construction', pid], queryFn: () => constructionApi.summary(pid), enabled: !!pid });
  const reports = useQuery({ queryKey: ['site-reports', pid], queryFn: () => constructionApi.reports({ projectId: pid, page: 1, limit: 30 }), enabled: !!pid });
  const changes = useQuery({ queryKey: ['change-orders', pid], queryFn: () => constructionApi.changeOrders({ projectId: pid }), enabled: !!pid });
  const contractors = useQuery({ queryKey: ['contractors'], queryFn: constructionApi.contractors });
  const refresh = () => void qc.invalidateQueries({ predicate: (q) => ['construction', 'site-reports', 'change-orders', 'contractors'].includes(String(q.queryKey[0])) });
  const [report, setReport] = useState<null | { date: string; workDone: string; labourCount: string; weather: string; issues: string; progressPct: string; safetyIncidents: string }>(null);
  const [co, setCo] = useState<null | { title: string; description: string; costImpact: string; timeImpactDays: string; reason: string }>(null);
  const [contractor, setContractor] = useState<null | { name: string; companyName: string; mobileNumber: string; trades: string[] }>(null);
  const saveReport = useMutation({ mutationFn: () => constructionApi.createReport({ projectId: pid, date: report!.date, workDone: report!.workDone, labourCount: Number(report!.labourCount) || 0, weather: report!.weather, issues: report!.issues || null, progressPct: num(report!.progressPct), safetyIncidents: Number(report!.safetyIncidents) || 0 }), onSuccess: () => { toast.success(t('common.saved')); setReport(null); refresh(); }, onError });
  const saveCo = useMutation({ mutationFn: () => constructionApi.createChangeOrder({ projectId: pid, title: co!.title, description: co!.description || null, reason: co!.reason || null, costImpact: Number(co!.costImpact) || 0, timeImpactDays: Number(co!.timeImpactDays) || 0 }), onSuccess: () => { toast.success(t('common.saved')); setCo(null); refresh(); }, onError });
  const submit = useMutation({ mutationFn: (id: string) => constructionApi.submitChangeOrder(id), onSuccess: () => { toast.success(t('ops.approval.sent')); refresh(); }, onError });
  const saveContractor = useMutation({ mutationFn: () => constructionApi.saveContractor(null, { name: contractor!.name, companyName: contractor!.companyName || null, mobileNumber: contractor!.mobileNumber || null, trades: contractor!.trades }), onSuccess: () => { toast.success(t('common.saved')); setContractor(null); refresh(); }, onError });
  if (projects.isLoading) return <PageLoader />;
  if (!projects.data?.items.length) return <EmptyState title={t('ops.con.noProjects')} action={<Link className="btn-primary" to="/projects">{t('nav.projects')}</Link>} />;
  const s = summary.data;
  return (
    <div>
      <PageHeader title={t('ops.con.title')} subtitle={t('ops.con.subtitle')} actions={<Select wrapperClassName="w-60" options={projects.data.items.map((p) => ({ value: p._id, label: p.name }))} value={pid} onChange={(e) => setParams({ project: e.target.value })} />} />
      {s && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
          <MetricTile label={t('ops.con.lastReport')} value={s.lastReport ? formatDate(s.lastReport.date) : '—'} />
          <MetricTile label={t('ops.con.avgLabour')} value={s.avgLabourLast30Days} />
          <MetricTile label={t('ops.con.safety')} value={s.safetyIncidentsLast30Days} tone={s.safetyIncidentsLast30Days ? 'bad' : 'good'} />
          <MetricTile label={t('ops.con.pendingCo')} value={s.changeOrders.pending} tone={s.changeOrders.pending ? 'warn' : 'default'} />
          <MetricTile label={t('ops.con.approvedImpact')} value={`${formatPkr(s.changeOrders.approvedCostImpact)} · ${s.changeOrders.approvedTimeImpactDays}d`} />
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Tabs tabs={[{ value: 'reports', label: t('ops.con.reports') }, { value: 'changes', label: t('ops.con.changes') }, { value: 'contractors', label: t('ops.con.contractors') }]} value={tab} onChange={setTab} />
        {canManage && tab === 'reports' && <Button onClick={() => setReport({ date: new Date().toISOString().slice(0, 10), workDone: '', labourCount: '', weather: 'CLEAR', issues: '', progressPct: '', safetyIncidents: '0' })}><Plus className="h-4 w-4" />{t('ops.con.newReport')}</Button>}
        {canManage && tab === 'changes' && <Button onClick={() => setCo({ title: '', description: '', costImpact: '', timeImpactDays: '0', reason: '' })}><Plus className="h-4 w-4" />{t('ops.con.newCo')}</Button>}
        {canManage && tab === 'contractors' && <Button onClick={() => setContractor({ name: '', companyName: '', mobileNumber: '', trades: [] })}><Plus className="h-4 w-4" />{t('ops.con.newContractor')}</Button>}
      </div>
      {tab === 'reports' && (!reports.data?.items.length ? <EmptyState title={t('ops.con.noReports')} /> : (
        <Card bodyClassName="!p-0"><ul className="divide-y divide-line">{reports.data.items.map((r) => (
          <li key={r._id} className="px-4 py-3">
            <div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{formatDate(r.date)}</span><span className="text-xs text-muted">{t(`ops.weather.${r.weather}`)} · {t('ops.con.labour', { n: r.labourCount })}{r.progressPct != null ? ` · ${r.progressPct}%` : ''}</span></div>
            <p className="text-sm">{r.workDone}</p>
            {r.issues && <p className="text-sm text-amber-700 dark:text-amber-400">{t('ops.con.issues')}: {r.issues}</p>}
          </li>))}</ul></Card>
      ))}
      {tab === 'changes' && (!changes.data?.length ? <EmptyState title={t('ops.con.noCo')} /> : (
        <Card bodyClassName="!p-0"><ul className="divide-y divide-line">{changes.data.map((c) => (
          <li key={c._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1"><p className="font-medium">{c.changeNo} · {c.title}</p><p className="ltr-nums text-xs text-muted">{formatPkr(c.costImpact)} · {c.timeImpactDays}d</p></div>
            <Badge color={c.status === 'APPROVED' || c.status === 'DONE' ? 'green' : c.status === 'REJECTED' ? 'red' : c.status === 'PENDING_APPROVAL' ? 'amber' : 'gray'}>{t(`ops.coStatus.${c.status}`)}</Badge>
            {canManage && (c.status === 'DRAFT' || c.status === 'REJECTED') && <Button size="sm" loading={submit.isPending} onClick={() => submit.mutate(c._id)}>{t('ops.con.submit')}</Button>}
          </li>))}</ul></Card>
      ))}
      {tab === 'contractors' && (!contractors.data?.length ? <EmptyState title={t('ops.con.noContractors')} /> : (
        <Card bodyClassName="!p-0"><ul className="divide-y divide-line">{contractors.data.map((c) => (
          <li key={c._id} className="px-4 py-3"><p className="font-medium">{c.name}{c.companyName ? ` · ${c.companyName}` : ''}</p><p className="text-xs text-muted">{c.trades.map((x) => t(`ops.trade.${x}`)).join(', ')}{c.mobileNumber ? ` · ${c.mobileNumber}` : ''}</p></li>))}</ul></Card>
      ))}

      <Modal open={!!report} onClose={() => setReport(null)} title={t('ops.con.newReport')} footer={<Button loading={saveReport.isPending} disabled={(report?.workDone.length ?? 0) < 3} onClick={() => saveReport.mutate()}>{t('common.save')}</Button>}>
        {report && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t('ops.date')} type="date" value={report.date} onChange={(e) => setReport({ ...report, date: e.target.value })} />
            <Select label={t('ops.con.weather')} options={WEATHER_CONDITIONS.map((w) => ({ value: w, label: t(`ops.weather.${w}`) }))} value={report.weather} onChange={(e) => setReport({ ...report, weather: e.target.value })} />
            <Textarea wrapperClassName="sm:col-span-2" rows={3} label={t('ops.con.workDone')} value={report.workDone} onChange={(e) => setReport({ ...report, workDone: e.target.value })} />
            <Input label={t('ops.con.labourCount')} type="number" min={0} value={report.labourCount} onChange={(e) => setReport({ ...report, labourCount: e.target.value })} />
            <Input label={t('ops.con.progress')} type="number" min={0} max={100} value={report.progressPct} onChange={(e) => setReport({ ...report, progressPct: e.target.value })} />
            <Input label={t('ops.con.safetyIncidents')} type="number" min={0} value={report.safetyIncidents} onChange={(e) => setReport({ ...report, safetyIncidents: e.target.value })} />
            <Textarea wrapperClassName="sm:col-span-2" rows={2} label={t('ops.con.issues')} value={report.issues} onChange={(e) => setReport({ ...report, issues: e.target.value })} />
          </div>
        )}
      </Modal>
      <Modal open={!!co} onClose={() => setCo(null)} title={t('ops.con.newCo')} footer={<Button loading={saveCo.isPending} disabled={(co?.title.length ?? 0) < 3} onClick={() => saveCo.mutate()}>{t('common.save')}</Button>}>
        {co && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input wrapperClassName="sm:col-span-2" label={t('ops.task.titleField')} value={co.title} onChange={(e) => setCo({ ...co, title: e.target.value })} />
            <Input label={t('ops.con.costImpact')} type="number" value={co.costImpact} onChange={(e) => setCo({ ...co, costImpact: e.target.value })} />
            <Input label={t('ops.con.timeImpact')} type="number" value={co.timeImpactDays} onChange={(e) => setCo({ ...co, timeImpactDays: e.target.value })} />
            <Textarea wrapperClassName="sm:col-span-2" rows={2} label={t('ops.con.reason')} value={co.reason} onChange={(e) => setCo({ ...co, reason: e.target.value })} />
            <Textarea wrapperClassName="sm:col-span-2" rows={2} label={t('ops.description')} value={co.description} onChange={(e) => setCo({ ...co, description: e.target.value })} />
          </div>
        )}
      </Modal>
      <Modal open={!!contractor} onClose={() => setContractor(null)} title={t('ops.con.newContractor')} footer={<Button loading={saveContractor.isPending} disabled={(contractor?.name.length ?? 0) < 2} onClick={() => saveContractor.mutate()}>{t('common.save')}</Button>}>
        {contractor && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t('common.name')} value={contractor.name} onChange={(e) => setContractor({ ...contractor, name: e.target.value })} />
            <Input label={t('ops.con.company')} value={contractor.companyName} onChange={(e) => setContractor({ ...contractor, companyName: e.target.value })} />
            <Input label={t('ops.mobile')} dir="ltr" value={contractor.mobileNumber} onChange={(e) => setContractor({ ...contractor, mobileNumber: e.target.value })} />
            <div className="flex flex-wrap gap-2 sm:col-span-2">{CONTRACTOR_TRADES.map((tr) => <Checkbox key={tr} label={t(`ops.trade.${tr}`)} checked={contractor.trades.includes(tr)} onChange={(v) => setContractor({ ...contractor, trades: v ? [...contractor.trades, tr] : contractor.trades.filter((x) => x !== tr) })} />)}</div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ═════════════ Portfolio ═════════════ */

export function PortfolioPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.PORTFOLIO_MANAGE);
  const list = useQuery({ queryKey: ['portfolio'], queryFn: portfolioApi.list });
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<null | { name: string; location: string; acquisitionDate: string; acquisitionCost: string; capitalCosts: string; ownershipPct: string }>(null);
  const save = useMutation({ mutationFn: () => portfolioApi.save(null, { name: adding!.name, location: adding!.location || null, acquisitionDate: adding!.acquisitionDate, acquisitionCost: Number(adding!.acquisitionCost) || 0, capitalCosts: Number(adding!.capitalCosts) || 0, ownershipPct: Number(adding!.ownershipPct) || 100 }), onSuccess: () => { toast.success(t('common.saved')); setAdding(null); void qc.invalidateQueries({ queryKey: ['portfolio'] }); }, onError });
  if (list.isLoading) return <PageLoader />;
  if (list.isError || !list.data) return <ErrorState onRetry={() => void list.refetch()} />;
  const d = list.data;
  return (
    <div>
      <PageHeader title={t('ops.pf.title')} subtitle={t('ops.pf.subtitle')} actions={canManage && <Button onClick={() => setAdding({ name: '', location: '', acquisitionDate: new Date().toISOString().slice(0, 10), acquisitionCost: '', capitalCosts: '', ownershipPct: '100' })}><Plus className="h-4 w-4" />{t('ops.pf.new')}</Button>} />
      <div className="mb-2 grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricTile label={t('ops.pf.invested')} value={formatPkr(d.totals.totalInvested)} />
        <MetricTile label={t('ops.pf.value')} value={formatPkr(d.totals.currentValue)} tone="brand" />
        <MetricTile label={t('ops.pf.noi')} value={formatPkr(d.totals.netOperatingIncome)} tone={d.totals.netOperatingIncome >= 0 ? 'good' : 'bad'} />
        <MetricTile label={t('ops.pf.gain')} value={formatPkr(d.totals.capitalGain)} tone={d.totals.capitalGain >= 0 ? 'good' : 'bad'} />
      </div>
      <p className="mb-4 text-xs text-muted">{d.formulas.disclaimer}</p>
      {!d.items.length ? <EmptyState title={t('ops.pf.empty')} /> : (
        <Card bodyClassName="!p-0"><div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-surface-2 text-xs uppercase text-muted"><tr><th className="px-4 py-2 text-start">{t('common.name')}</th><th className="px-4 py-2 text-end">{t('ops.pf.invested')}</th><th className="px-4 py-2 text-end">{t('ops.pf.value')}</th><th className="px-4 py-2 text-end">{t('ops.pf.yield')}</th><th className="px-4 py-2 text-end">{t('ops.pf.total')}</th></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((h) => (
            <tr key={h._id} className="cursor-pointer hover:bg-surface-2" onClick={() => setOpen(h._id)}>
              <td className="px-4 py-2.5"><p className="font-medium">{h.name}</p><p className="text-xs text-muted">{h.location ?? ''} · {h.ownershipPct}%{h.status === 'SOLD' ? ` · ${t('ops.pf.sold')}` : ''}</p></td>
              <td className="ltr-nums px-4 py-2.5 text-end">{formatPkr(h.figures.yourShare.totalInvested)}</td>
              <td className="ltr-nums px-4 py-2.5 text-end">{formatPkr(h.figures.yourShare.currentValue)}</td>
              <td className="ltr-nums px-4 py-2.5 text-end">{h.figures.cashYieldPct != null ? `${h.figures.cashYieldPct}%` : '—'}</td>
              <td className="ltr-nums px-4 py-2.5 text-end">{h.figures.totalReturnPct != null ? `${h.figures.totalReturnPct}%` : '—'}</td>
            </tr>))}</tbody>
        </table></div></Card>
      )}
      <Card className="mt-4" title={t('ops.pf.formulas')}><dl className="grid gap-1 text-xs sm:grid-cols-2">{Object.entries(d.formulas).filter(([k]) => k !== 'disclaimer').map(([k, v]) => <div key={k}><dt className="font-medium">{t(`ops.pf.f.${k}`, k)}</dt><dd className="text-muted">{v}</dd></div>)}</dl></Card>
      {open && <HoldingModal id={open} onClose={() => setOpen(null)} canManage={canManage} />}
      <Modal open={!!adding} onClose={() => setAdding(null)} title={t('ops.pf.new')} footer={<Button loading={save.isPending} disabled={(adding?.name.length ?? 0) < 2 || !adding?.acquisitionCost} onClick={() => save.mutate()}>{t('common.save')}</Button>}>
        {adding && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input wrapperClassName="sm:col-span-2" label={t('common.name')} value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} />
            <Input label={t('ops.pf.location')} value={adding.location} onChange={(e) => setAdding({ ...adding, location: e.target.value })} />
            <Input label={t('ops.pf.acquired')} type="date" value={adding.acquisitionDate} onChange={(e) => setAdding({ ...adding, acquisitionDate: e.target.value })} />
            <Input label={t('ops.pf.cost')} type="number" min={0} value={adding.acquisitionCost} onChange={(e) => setAdding({ ...adding, acquisitionCost: e.target.value })} />
            <Input label={t('ops.pf.capitalCosts')} type="number" min={0} value={adding.capitalCosts} onChange={(e) => setAdding({ ...adding, capitalCosts: e.target.value })} />
            <Input label={t('ops.pf.ownership')} type="number" min={1} max={100} value={adding.ownershipPct} onChange={(e) => setAdding({ ...adding, ownershipPct: e.target.value })} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function HoldingModal({ id, onClose, canManage }: { id: string; onClose(): void; canManage: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const h = useQuery({ queryKey: ['portfolio', id], queryFn: () => portfolioApi.get(id) });
  const [entry, setEntry] = useState({ type: 'INCOME', category: '', amount: '', date: new Date().toISOString().slice(0, 10) });
  const [val, setVal] = useState({ value: '', date: new Date().toISOString().slice(0, 10), source: '' });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['portfolio'] }); };
  const addEntry = useMutation({ mutationFn: () => portfolioApi.addEntry(id, { type: entry.type, category: entry.category, amount: Number(entry.amount), date: entry.date }), onSuccess: () => { setEntry({ ...entry, category: '', amount: '' }); refresh(); }, onError });
  const addVal = useMutation({ mutationFn: () => portfolioApi.addValuation(id, { value: Number(val.value), date: val.date, source: val.source || null }), onSuccess: () => { setVal({ ...val, value: '', source: '' }); refresh(); }, onError });
  const x = h.data as (Holding & { formulas: Record<string, string> }) | undefined;
  return (
    <Modal open onClose={onClose} size="lg" title={x?.name ?? ''}>
      {!x ? <PageLoader rows={3} /> : (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <MetricTile label={t('ops.pf.invested')} value={formatPkr(x.figures.totalInvested)} />
            <MetricTile label={t('ops.pf.value')} value={formatPkr(x.figures.currentValue)} />
            <MetricTile label={t('ops.pf.noi')} value={formatPkr(x.figures.netOperatingIncome)} />
            <MetricTile label={t('ops.pf.gain')} value={formatPkr(x.figures.capitalGain)} />
            <MetricTile label={t('ops.pf.yield')} value={x.figures.cashYieldPct != null ? `${x.figures.cashYieldPct}%` : '—'} />
            <MetricTile label={t('ops.pf.total')} value={x.figures.totalReturnPct != null ? `${x.figures.totalReturnPct}%` : '—'} />
          </div>
          <p className="text-xs text-muted">{x.formulas.disclaimer}</p>
          {canManage && (
            <div className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-5">
              <Select options={[{ value: 'INCOME', label: t('ops.pf.income') }, { value: 'EXPENSE', label: t('ops.pf.expense') }]} value={entry.type} onChange={(e) => setEntry({ ...entry, type: e.target.value })} />
              <Input placeholder={t('ops.pf.category')} value={entry.category} onChange={(e) => setEntry({ ...entry, category: e.target.value })} />
              <Input type="number" min={0} placeholder={t('ops.amount')} value={entry.amount} onChange={(e) => setEntry({ ...entry, amount: e.target.value })} />
              <Input type="date" value={entry.date} onChange={(e) => setEntry({ ...entry, date: e.target.value })} />
              <Button loading={addEntry.isPending} disabled={entry.category.length < 2 || !entry.amount} onClick={() => addEntry.mutate()}>{t('common.add')}</Button>
            </div>
          )}
          {canManage && (
            <div className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-4">
              <Input type="number" min={0} placeholder={t('ops.pf.valuation')} value={val.value} onChange={(e) => setVal({ ...val, value: e.target.value })} />
              <Input type="date" value={val.date} onChange={(e) => setVal({ ...val, date: e.target.value })} />
              <Input placeholder={t('ops.pf.source')} value={val.source} onChange={(e) => setVal({ ...val, source: e.target.value })} />
              <Button variant="secondary" loading={addVal.isPending} disabled={!val.value} onClick={() => addVal.mutate()}>{t('ops.pf.addValuation')}</Button>
            </div>
          )}
          <ul className="divide-y divide-line">{(x.entries ?? []).map((e) => <li key={e._id} className="flex justify-between py-1.5"><span>{formatDate(e.date)} · {e.category}</span><span className={`ltr-nums ${e.type === 'EXPENSE' ? 'text-red-600' : 'text-green-700'}`}>{e.type === 'EXPENSE' ? '−' : '+'}{formatPkr(e.amount)}</span></li>)}</ul>
        </div>
      )}
    </Modal>
  );
}

/* ═════════════ Association ═════════════ */

export function AssociationPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.ASSOCIATION_MANAGE);
  const [tab, setTab] = useState<'members' | 'events' | 'complaints' | 'settings'>('members');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<null | { name: string; firmName: string; category: string; mobileNumber: string; city: string; publicListing: boolean }>(null);
  const summary = useQuery({ queryKey: ['association', 'summary'], queryFn: associationApi.summary });
  const settings = useQuery({ queryKey: ['association', 'settings'], queryFn: associationApi.settings });
  const members = useQuery({ queryKey: ['association', 'members', status, query, page], queryFn: () => associationApi.members({ status: status || undefined, q: query || undefined, page, limit: 30 }), enabled: tab === 'members' });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['association'] });
  const create = useMutation({ mutationFn: () => associationApi.createMember({ ...adding!, firmName: adding!.firmName || null, city: adding!.city || null }), onSuccess: () => { toast.success(t('common.saved')); setAdding(null); refresh(); }, onError });
  const cats = settings.data?.categories ?? [];
  const s = summary.data;
  return (
    <div>
      <PageHeader title={t('ops.as.title')} subtitle={t('ops.as.subtitle')} actions={canManage && tab === 'members' && <Button onClick={() => setAdding({ name: '', firmName: '', category: cats[0]?.key ?? '', mobileNumber: '', city: '', publicListing: false })}><Plus className="h-4 w-4" />{t('ops.as.newMember')}</Button>} />
      {s && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <MetricTile label={t('ops.as.active')} value={s.members.ACTIVE ?? 0} tone="good" />
          <MetricTile label={t('ops.as.applied')} value={s.members.APPLIED ?? 0} tone={(s.members.APPLIED ?? 0) ? 'warn' : 'default'} />
          <MetricTile label={t('ops.as.duesOpen')} value={`${s.duesOutstanding.count} · ${formatPkr(s.duesOutstanding.amount)}`} />
          <MetricTile label={t('ops.as.events')} value={s.upcomingEvents} />
        </div>
      )}
      <div className="mb-3"><Tabs tabs={[{ value: 'members', label: t('ops.as.members') }, { value: 'events', label: t('ops.as.eventsTab') }, { value: 'complaints', label: t('ops.as.complaints') }, ...(canManage ? [{ value: 'settings' as const, label: t('nav.settings') }] : [])]} value={tab} onChange={setTab} /></div>
      {tab === 'members' && (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <Input wrapperClassName="w-64" placeholder={t('common.search')} value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
            <Select wrapperClassName="w-44" options={[{ value: '', label: t('ops.as.allStatuses') }, ...ASSOCIATION_MEMBER_STATUSES.map((x) => ({ value: x, label: t(`ops.asStatus.${x}`) }))]} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
          </div>
          {members.isLoading ? <PageLoader /> : !members.data?.items.length ? <EmptyState title={t('ops.as.empty')} /> : (
            <Card bodyClassName="!p-0"><ul className="divide-y divide-line">{members.data.items.map((m) => (
              <li key={m._id} className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3 hover:bg-surface-2" onClick={() => setOpenId(m._id)}>
                <div className="min-w-0 flex-1"><p className="font-medium">{m.memberNo ? `${m.memberNo} · ` : ''}{m.name}{m.firmName ? ` (${m.firmName})` : ''}</p><p className="text-xs text-muted">{cats.find((c) => c.key === m.category)?.name ?? m.category} · {m.city ?? ''}{m.expiresAt ? ` · ${t('ops.as.until', { d: formatDate(m.expiresAt) })}` : ''}{m.source === 'WEBSITE' ? ' · web' : ''}</p></div>
                <Badge color={m.status === 'ACTIVE' ? 'green' : m.status === 'APPLIED' ? 'amber' : m.status === 'LAPSED' ? 'gray' : 'red'}>{t(`ops.asStatus.${m.status}`)}</Badge>
              </li>))}</ul></Card>
          )}
          {members.data && <Pagination page={page} totalPages={members.data.meta.totalPages} total={members.data.meta.total} limit={30} onChange={setPage} />}
        </>
      )}
      {tab === 'events' && <AssocEvents canManage={canManage} />}
      {tab === 'complaints' && <AssocComplaints canManage={canManage} />}
      {tab === 'settings' && settings.data && <AssocSettingsForm initial={settings.data} onSaved={refresh} />}
      {openId && <AssocMemberModal id={openId} onClose={() => setOpenId(null)} canManage={canManage} onChanged={refresh} />}
      <Modal open={!!adding} onClose={() => setAdding(null)} title={t('ops.as.newMember')} footer={<Button loading={create.isPending} disabled={(adding?.name.length ?? 0) < 2 || !adding?.mobileNumber || !adding?.category} onClick={() => create.mutate()}>{t('common.save')}</Button>}>
        {adding && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t('common.name')} value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} />
            <Input label={t('ops.as.firm')} value={adding.firmName} onChange={(e) => setAdding({ ...adding, firmName: e.target.value })} />
            {cats.length ? <Select label={t('ops.as.category')} options={cats.map((c) => ({ value: c.key, label: c.name }))} value={adding.category} onChange={(e) => setAdding({ ...adding, category: e.target.value })} /> : <Input label={t('ops.as.category')} value={adding.category} onChange={(e) => setAdding({ ...adding, category: e.target.value.toUpperCase() })} />}
            <Input label={t('ops.mobile')} dir="ltr" value={adding.mobileNumber} onChange={(e) => setAdding({ ...adding, mobileNumber: e.target.value })} />
            <Input label={t('ops.as.city')} value={adding.city} onChange={(e) => setAdding({ ...adding, city: e.target.value })} />
            <Switch label={t('ops.as.publicListing')} checked={adding.publicListing} onChange={(v) => setAdding({ ...adding, publicListing: v })} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function AssocMemberModal({ id, onClose, canManage, onChanged }: { id: string; onClose(): void; canManage: boolean; onChanged(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const m = useQuery({ queryKey: ['association', 'member', id], queryFn: () => associationApi.member(id) });
  const done = () => { toast.success(t('common.saved')); void qc.invalidateQueries({ queryKey: ['association'] }); onChanged(); };
  const activate = useMutation({ mutationFn: () => associationApi.activate(id), onSuccess: done, onError });
  const renew = useMutation({ mutationFn: () => associationApi.renew(id), onSuccess: done, onError });
  const setStatus = useMutation({ mutationFn: (s: string) => associationApi.setStatus(id, s), onSuccess: done, onError });
  const pay = useMutation({ mutationFn: (duesId: string) => associationApi.payDues(duesId, {}), onSuccess: done, onError });
  const x = m.data;
  return (
    <Modal open onClose={onClose} size="lg" title={x ? `${x.memberNo ? `${x.memberNo} · ` : ''}${x.name}` : ''}>
      {!x ? <PageLoader rows={3} /> : (
        <div className="space-y-3 text-sm">
          <p>{x.firmName ?? ''} · <span className="ltr-nums">{x.mobileNumber}</span> · {x.city ?? ''}</p>
          <p><Badge>{t(`ops.asStatus.${x.status}`)}</Badge>{x.expiresAt && <span className="ms-2 text-muted">{t('ops.as.until', { d: formatDate(x.expiresAt) })}</span>}</p>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              {(x.status === 'APPLIED' || x.status === 'SUSPENDED') && <Button size="sm" loading={activate.isPending} onClick={() => activate.mutate()}>{t('ops.as.activate')}</Button>}
              {(x.status === 'ACTIVE' || x.status === 'LAPSED') && <Button size="sm" variant="secondary" loading={renew.isPending} onClick={() => renew.mutate()}>{t('ops.as.renew')}</Button>}
              {x.status === 'APPLIED' && <Button size="sm" variant="danger" onClick={() => setStatus.mutate('REJECTED')}>{t('ops.as.reject')}</Button>}
              {x.status === 'ACTIVE' && <Button size="sm" variant="ghost" onClick={() => setStatus.mutate('SUSPENDED')}>{t('ops.as.suspend')}</Button>}
            </div>
          )}
          <p className="font-medium">{t('ops.as.dues')}</p>
          {!(x.dues ?? []).length ? <p className="text-muted">—</p> : (
            <ul className="divide-y divide-line">{x.dues!.map((d) => (
              <li key={d._id} className="flex items-center justify-between gap-2 py-1.5"><span>{d.period} · <span className="ltr-nums">{formatPkr(d.amount)}</span> · {formatDate(d.dueDate)}</span><span className="flex items-center gap-2"><Badge color={d.status === 'PAID' ? 'green' : d.status === 'DUE' ? 'amber' : 'gray'}>{t(`ops.dues.${d.status}`)}</Badge>{canManage && d.status === 'DUE' && <Button size="sm" variant="secondary" onClick={() => pay.mutate(d._id)}>{t('ops.as.markPaid')}</Button>}</span></li>
            ))}</ul>
          )}
        </div>
      )}
    </Modal>
  );
}

function AssocEvents({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const events = useQuery({ queryKey: ['association', 'events'], queryFn: associationApi.events });
  const [f, setF] = useState<null | { title: string; startsAt: string; venue: string; capacity: string; fee: string }>(null);
  const save = useMutation({ mutationFn: () => associationApi.saveEvent({ title: f!.title, startsAt: new Date(f!.startsAt).toISOString(), venue: f!.venue || null, capacity: num(f!.capacity), fee: Number(f!.fee) || 0 }), onSuccess: () => { setF(null); void qc.invalidateQueries({ queryKey: ['association'] }); }, onError });
  return (
    <div>
      {canManage && <Button className="mb-3" onClick={() => setF({ title: '', startsAt: '', venue: '', capacity: '', fee: '' })}><Plus className="h-4 w-4" />{t('ops.as.newEvent')}</Button>}
      {!events.data?.length ? <EmptyState title={t('ops.as.noEvents')} /> : (
        <Card bodyClassName="!p-0"><ul className="divide-y divide-line">{events.data.map((e) => <li key={e._id} className="px-4 py-3"><p className="font-medium">{e.title}</p><p className="text-xs text-muted">{formatDate(e.startsAt, true)} · {e.venue ?? ''} · {t('ops.as.registered', { n: e.registrations.length, cap: e.capacity ?? '∞' })}</p></li>)}</ul></Card>
      )}
      <Modal open={!!f} onClose={() => setF(null)} title={t('ops.as.newEvent')} footer={<Button loading={save.isPending} disabled={!f?.title || !f?.startsAt} onClick={() => save.mutate()}>{t('common.save')}</Button>}>
        {f && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input wrapperClassName="sm:col-span-2" label={t('ops.task.titleField')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            <Input label={t('ops.date')} type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} />
            <Input label={t('ops.as.venue')} value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} />
            <Input label={t('ops.as.capacity')} type="number" min={1} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} />
            <Input label={t('ops.as.fee')} type="number" min={0} value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function AssocComplaints({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const list = useQuery({ queryKey: ['association', 'complaints'], queryFn: associationApi.complaints });
  const [f, setF] = useState<null | { complainantName: string; againstName: string; subject: string; description: string }>(null);
  const [resolving, setResolving] = useState<{ id: string; resolution: string } | null>(null);
  const save = useMutation({ mutationFn: () => associationApi.createComplaint({ ...f!, againstName: f!.againstName || null }), onSuccess: () => { setF(null); void qc.invalidateQueries({ queryKey: ['association'] }); }, onError });
  const resolve = useMutation({ mutationFn: () => associationApi.updateComplaint(resolving!.id, { status: 'RESOLVED', resolution: resolving!.resolution }), onSuccess: () => { setResolving(null); void qc.invalidateQueries({ queryKey: ['association'] }); }, onError });
  return (
    <div>
      {canManage && <Button className="mb-3" onClick={() => setF({ complainantName: '', againstName: '', subject: '', description: '' })}><Plus className="h-4 w-4" />{t('ops.as.newComplaint')}</Button>}
      {!list.data?.length ? <EmptyState title={t('ops.as.noComplaints')} /> : (
        <Card bodyClassName="!p-0"><ul className="divide-y divide-line">{list.data.map((c) => (
          <li key={c._id} className="flex flex-wrap items-start gap-3 px-4 py-3"><div className="min-w-0 flex-1"><p className="font-medium">{c.complaintNo} · {c.subject}</p><p className="text-xs text-muted">{c.complainantName}{c.againstName ? ` → ${c.againstName}` : ''} · {formatDate(c.createdAt)}</p>{c.resolution && <p className="text-sm">{c.resolution}</p>}</div><Badge color={c.status === 'RESOLVED' ? 'green' : c.status === 'DISMISSED' ? 'gray' : 'amber'}>{t(`ops.complaint.${c.status}`)}</Badge>{canManage && (c.status === 'OPEN' || c.status === 'UNDER_REVIEW') && <Button size="sm" variant="secondary" onClick={() => setResolving({ id: c._id, resolution: '' })}>{t('ops.as.resolve')}</Button>}</li>
        ))}</ul></Card>
      )}
      <Modal open={!!f} onClose={() => setF(null)} title={t('ops.as.newComplaint')} footer={<Button loading={save.isPending} disabled={!f?.complainantName || (f?.subject.length ?? 0) < 3 || (f?.description.length ?? 0) < 5} onClick={() => save.mutate()}>{t('common.save')}</Button>}>
        {f && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t('ops.as.complainant')} value={f.complainantName} onChange={(e) => setF({ ...f, complainantName: e.target.value })} />
            <Input label={t('ops.as.against')} value={f.againstName} onChange={(e) => setF({ ...f, againstName: e.target.value })} />
            <Input wrapperClassName="sm:col-span-2" label={t('ops.as.subject')} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
            <Textarea wrapperClassName="sm:col-span-2" rows={4} label={t('ops.description')} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </div>
        )}
      </Modal>
      <Modal open={!!resolving} onClose={() => setResolving(null)} title={t('ops.as.resolve')} footer={<Button loading={resolve.isPending} disabled={!resolving?.resolution} onClick={() => resolve.mutate()}>{t('common.save')}</Button>}>
        {resolving && <Textarea rows={3} label={t('ops.as.resolution')} value={resolving.resolution} onChange={(e) => setResolving({ ...resolving, resolution: e.target.value })} />}
      </Modal>
    </div>
  );
}

function AssocSettingsForm({ initial, onSaved }: { initial: { categories: { key: string; name: string; annualFee: number }[]; memberNoPrefix: string; publicApplications: boolean }; onSaved(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const [f, setF] = useState({ ...initial, categories: initial.categories.map((c) => ({ ...c, fee: String(c.annualFee) })) });
  const save = useMutation({ mutationFn: () => associationApi.saveSettings({ memberNoPrefix: f.memberNoPrefix, publicApplications: f.publicApplications, categories: f.categories.filter((c) => c.key && c.name).map((c) => ({ key: c.key, name: c.name, annualFee: Number(c.fee) || 0 })) }), onSuccess: () => { toast.success(t('common.saved')); onSaved(); }, onError });
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Input wrapperClassName="w-40" label={t('ops.as.prefix')} dir="ltr" value={f.memberNoPrefix} onChange={(e) => setF({ ...f, memberNoPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
        <Switch label={t('ops.as.publicApps')} checked={f.publicApplications} onChange={(v) => setF({ ...f, publicApplications: v })} />
      </div>
      <p className="mb-2 text-sm font-medium">{t('ops.as.categories')}</p>
      {f.categories.map((c, i) => (
        <div key={i} className="mb-2 grid grid-cols-[1fr_2fr_1fr_auto] gap-2">
          <Input dir="ltr" placeholder="DEALER" value={c.key} onChange={(e) => setF({ ...f, categories: f.categories.map((x, j) => (j === i ? { ...x, key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') } : x)) })} />
          <Input placeholder={t('common.name')} value={c.name} onChange={(e) => setF({ ...f, categories: f.categories.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
          <Input type="number" min={0} placeholder={t('ops.as.annualFee')} value={c.fee} onChange={(e) => setF({ ...f, categories: f.categories.map((x, j) => (j === i ? { ...x, fee: e.target.value } : x)) })} />
          <Button variant="ghost" onClick={() => setF({ ...f, categories: f.categories.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      <div className="flex gap-2"><Button variant="secondary" onClick={() => setF({ ...f, categories: [...f.categories, { key: '', name: '', annualFee: 0, fee: '' }] })}><Plus className="h-4 w-4" />{t('common.add')}</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button></div>
      <p className="mt-3 text-xs text-muted">{t('ops.as.publicHint')}</p>
    </Card>
  );
}

/* ═════════════ Settings cards: roles, approval policies, action plans, webhooks ═════════════ */

export function RolesCard() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const myPerms = useAuth((s) => s.membership?.permissions ?? NO_PERMISSIONS);
  const roles = useQuery({ queryKey: ['role-templates'], queryFn: roleApi.list });
  const members = useQuery({ queryKey: ['members'], queryFn: () => memberApi.list() });
  const [edit, setEdit] = useState<null | { id: string | null; name: string; description: string; permissions: Permission[] }>(null);
  const [apply, setApply] = useState<null | { id: string; memberIds: string[] }>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['role-templates'] }); void qc.invalidateQueries({ queryKey: ['members'] }); };
  const save = useMutation({ mutationFn: () => roleApi.save(edit!.id, { name: edit!.name, description: edit!.description || null, permissions: edit!.permissions }), onSuccess: () => { toast.success(t('common.saved')); setEdit(null); refresh(); }, onError });
  const run = useMutation({ mutationFn: () => roleApi.apply(apply!.id, apply!.memberIds), onSuccess: (r) => { toast.success(t('ops.roles.applied', { n: r.applied })); setApply(null); refresh(); }, onError });
  const remove = useMutation({ mutationFn: (id: string) => roleApi.remove(id), onSuccess: refresh, onError });
  const assignable = (members.data?.items ?? []).filter((m) => m.role !== 'OWNER' && m.status === 'ACTIVE');
  return (
    <Card title={t('ops.roles.title')} actions={<Button size="sm" onClick={() => setEdit({ id: null, name: '', description: '', permissions: [] })}><Plus className="h-4 w-4" />{t('ops.roles.new')}</Button>}>
      <p className="mb-3 text-sm text-muted">{t('ops.roles.hint')}</p>
      {!(roles.data ?? []).length ? <p className="text-sm text-muted">{t('ops.roles.empty')}</p> : (
        <ul className="divide-y divide-line">{roles.data!.map((r) => (
          <li key={r._id} className="flex flex-wrap items-center gap-2 py-2"><div className="min-w-0 flex-1"><p className="font-medium">{r.name}</p><p className="text-xs text-muted">{t('ops.roles.summary', { p: r.permissions.length, m: r.members })}</p></div>
            <Button size="sm" variant="secondary" onClick={() => setApply({ id: r._id, memberIds: [] })}>{t('ops.roles.assign')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setEdit({ id: r._id, name: r.name, description: r.description ?? '', permissions: [...r.permissions] })}>{t('common.edit')}</Button>
            <Button size="sm" variant="ghost" onClick={() => remove.mutate(r._id)}><Trash2 className="h-4 w-4" /></Button></li>
        ))}</ul>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} size="lg" title={edit?.id ? t('common.edit') : t('ops.roles.new')} footer={<Button loading={save.isPending} disabled={(edit?.name.length ?? 0) < 2} onClick={() => save.mutate()}>{t('common.save')}</Button>}>
        {edit && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label={t('common.name')} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              <Input label={t('ops.description')} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(PERMISSION_GROUPS).map(([group, perms]) => (
                <div key={group} className="rounded-lg border border-line p-3">
                  <p className="mb-2 text-sm font-medium">{t(`user.groups.${group}`)}</p>
                  {perms.map((p) => <Checkbox key={p} label={t(`enums.permission.${p}`)} disabled={!myPerms.includes(p)} checked={edit.permissions.includes(p)} onChange={(on) => setEdit({ ...edit, permissions: on ? [...edit.permissions, p] : edit.permissions.filter((x) => x !== p) })} />)}
                </div>
              ))}
            </div>
            {edit.id && <p className="text-xs text-muted">{t('ops.roles.reapply')}</p>}
          </div>
        )}
      </Modal>
      <Modal open={!!apply} onClose={() => setApply(null)} title={t('ops.roles.assign')} footer={<Button loading={run.isPending} disabled={!apply?.memberIds.length} onClick={() => run.mutate()}>{t('ops.roles.assign')}</Button>}>
        {apply && <div className="space-y-1.5">{assignable.map((m) => <Checkbox key={m._id} label={m.user.fullName} checked={apply.memberIds.includes(m._id)} onChange={(on) => setApply({ ...apply, memberIds: on ? [...apply.memberIds, m._id] : apply.memberIds.filter((x) => x !== m._id) })} />)}</div>}
      </Modal>
    </Card>
  );
}

export function ApprovalPoliciesCard() {
  const { t } = useTranslation();
  const onError = useOnError();
  const q = useQuery({ queryKey: ['approval-policies'], queryFn: approvalApi.policies });
  const [rows, setRows] = useState<{ kind: ApprovalKind; minAmount: string; requiredApprovals: string }[] | null>(null);
  const data = rows ?? (q.data ?? []).map((p) => ({ kind: p.kind, minAmount: String(p.minAmount), requiredApprovals: String(p.requiredApprovals) }));
  const save = useMutation({ mutationFn: () => approvalApi.savePolicies(data.map((r) => ({ kind: r.kind, minAmount: Number(r.minAmount) || 0, requiredApprovals: Number(r.requiredApprovals) || 1 }))), onSuccess: () => { toast.success(t('common.saved')); setRows(null); void q.refetch(); }, onError });
  return (
    <Card title={t('ops.policies.title')}>
      <p className="mb-3 text-sm text-muted">{t('ops.policies.hint')}</p>
      {data.map((r, i) => (
        <div key={i} className="mb-2 grid grid-cols-[2fr_1fr_1fr_auto] gap-2">
          <Select options={APPROVAL_KINDS.filter((k) => k !== 'AI_ACTION').map((k) => ({ value: k, label: t(`ops.approvalKind.${k}`) }))} value={r.kind} onChange={(e) => setRows(data.map((x, j) => (j === i ? { ...x, kind: e.target.value as ApprovalKind } : x)))} />
          <Input type="number" min={0} placeholder={t('ops.policies.from')} value={r.minAmount} onChange={(e) => setRows(data.map((x, j) => (j === i ? { ...x, minAmount: e.target.value } : x)))} />
          <Select options={['1', '2', '3'].map((n) => ({ value: n, label: t('ops.policies.approvers', { n }) }))} value={r.requiredApprovals} onChange={(e) => setRows(data.map((x, j) => (j === i ? { ...x, requiredApprovals: e.target.value } : x)))} />
          <Button variant="ghost" onClick={() => setRows(data.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      <div className="flex gap-2"><Button variant="secondary" onClick={() => setRows([...data, { kind: 'DISCOUNT', minAmount: '0', requiredApprovals: '1' }])}><Plus className="h-4 w-4" />{t('common.add')}</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button></div>
    </Card>
  );
}

export function TaskTemplatesCard() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const q = useQuery({ queryKey: ['task-templates'], queryFn: taskApi.templates });
  const [edit, setEdit] = useState<null | { id: string | null; name: string; steps: { title: string; offsetDays: string; priority: TaskPriority }[] }>(null);
  const save = useMutation({ mutationFn: () => taskApi.saveTemplate(edit!.id, { name: edit!.name, steps: edit!.steps.filter((s) => s.title.length >= 2).map((s) => ({ title: s.title, offsetDays: Number(s.offsetDays) || 0, priority: s.priority })) }), onSuccess: () => { toast.success(t('common.saved')); setEdit(null); void qc.invalidateQueries({ queryKey: ['task-templates'] }); }, onError });
  const remove = useMutation({ mutationFn: (id: string) => taskApi.removeTemplate(id), onSuccess: () => void qc.invalidateQueries({ queryKey: ['task-templates'] }), onError });
  const open = (x?: TaskTemplate) => setEdit(x ? { id: x._id, name: x.name, steps: x.steps.map((s) => ({ title: s.title, offsetDays: String(s.offsetDays), priority: s.priority })) } : { id: null, name: '', steps: [{ title: '', offsetDays: '0', priority: 'MEDIUM' }] });
  return (
    <Card title={t('ops.plans.title')} actions={<Button size="sm" onClick={() => open()}><Plus className="h-4 w-4" />{t('ops.plans.new')}</Button>}>
      <p className="mb-3 text-sm text-muted">{t('ops.plans.hint')}</p>
      <ul className="divide-y divide-line">{(q.data ?? []).map((x) => <li key={x._id} className="flex items-center gap-2 py-2"><span className="flex-1">{x.name} <span className="text-xs text-muted">· {t('ops.plans.steps', { n: x.steps.length })}</span></span><Button size="sm" variant="ghost" onClick={() => open(x)}>{t('common.edit')}</Button><Button size="sm" variant="ghost" onClick={() => remove.mutate(x._id)}><Trash2 className="h-4 w-4" /></Button></li>)}</ul>
      <Modal open={!!edit} onClose={() => setEdit(null)} size="lg" title={t('ops.plans.title')} footer={<Button loading={save.isPending} disabled={(edit?.name.length ?? 0) < 2} onClick={() => save.mutate()}>{t('common.save')}</Button>}>
        {edit && (
          <div className="space-y-2">
            <Input label={t('common.name')} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            {edit.steps.map((s, i) => (
              <div key={i} className="grid grid-cols-[3fr_1fr_1fr_auto] gap-2">
                <Input placeholder={t('ops.task.titleField')} value={s.title} onChange={(e) => setEdit({ ...edit, steps: edit.steps.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                <Input type="number" min={0} placeholder={t('ops.plans.day')} value={s.offsetDays} onChange={(e) => setEdit({ ...edit, steps: edit.steps.map((x, j) => (j === i ? { ...x, offsetDays: e.target.value } : x)) })} />
                <Select options={TASK_PRIORITIES.map((p) => ({ value: p, label: t(`ops.priority.${p}`) }))} value={s.priority} onChange={(e) => setEdit({ ...edit, steps: edit.steps.map((x, j) => (j === i ? { ...x, priority: e.target.value as TaskPriority } : x)) })} />
                <Button variant="ghost" onClick={() => setEdit({ ...edit, steps: edit.steps.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button variant="secondary" onClick={() => setEdit({ ...edit, steps: [...edit.steps, { title: '', offsetDays: '0', priority: 'MEDIUM' }] })}><Plus className="h-4 w-4" />{t('ops.plans.addStep')}</Button>
          </div>
        )}
      </Modal>
    </Card>
  );
}

export function WebhooksCard() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const q = useQuery({ queryKey: ['webhooks'], queryFn: webhookApi.list });
  const [f, setF] = useState<null | { url: string; events: string[] }>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['webhooks'] });
  const create = useMutation({ mutationFn: () => webhookApi.create({ url: f!.url, events: f!.events }), onSuccess: (w) => { setF(null); setSecret(w.secret ?? null); refresh(); }, onError });
  const toggle = useMutation({ mutationFn: (w: { id: string; active: boolean }) => webhookApi.update(w.id, { active: w.active }), onSuccess: refresh, onError });
  const remove = useMutation({ mutationFn: (id: string) => webhookApi.remove(id), onSuccess: refresh, onError });
  const test = useMutation({ mutationFn: (id: string) => webhookApi.test(id), onSuccess: (r) => (r.status === 'DELIVERED' ? toast.success(t('ops.hooks.testOk')) : toast.error(t('ops.hooks.testFail', { e: r.error ?? r.responseStatus ?? '' }))), onError });
  return (
    <Card title={t('ops.hooks.title')} actions={<Button size="sm" onClick={() => setF({ url: 'https://', events: [] })}><Plus className="h-4 w-4" />{t('common.add')}</Button>}>
      <p className="mb-3 text-sm text-muted">{t('ops.hooks.hint')}</p>
      <ul className="divide-y divide-line">{(q.data ?? []).map((w) => (
        <li key={w._id} className="flex flex-wrap items-center gap-2 py-2"><div className="min-w-0 flex-1"><p className="ltr-nums truncate text-sm">{w.url}</p><p className="text-xs text-muted">{w.events.join(', ')}{w.failureCount ? ` · ${t('ops.hooks.failures', { n: w.failureCount })}` : ''}</p></div>
          <Switch checked={w.active} onChange={(v) => toggle.mutate({ id: w._id, active: v })} />
          <Button size="sm" variant="secondary" loading={test.isPending} onClick={() => test.mutate(w._id)}>{t('ops.hooks.test')}</Button>
          <Button size="sm" variant="ghost" onClick={() => remove.mutate(w._id)}><Trash2 className="h-4 w-4" /></Button></li>
      ))}</ul>
      <Modal open={!!f} onClose={() => setF(null)} title={t('ops.hooks.title')} footer={<Button loading={create.isPending} disabled={!f?.events.length} onClick={() => create.mutate()}>{t('common.save')}</Button>}>
        {f && <div className="space-y-3"><Input label="URL (https)" dir="ltr" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /><div className="grid gap-1.5 sm:grid-cols-2">{WEBHOOK_EVENTS.map((ev) => <Checkbox key={ev} label={<span className="font-mono text-xs">{ev}</span>} checked={f.events.includes(ev)} onChange={(v) => setF({ ...f, events: v ? [...f.events, ev] : f.events.filter((x) => x !== ev) })} />)}</div></div>}
      </Modal>
      <Modal open={!!secret} onClose={() => setSecret(null)} title={t('ops.hooks.secret')} footer={<Button onClick={() => setSecret(null)}>{t('common.close')}</Button>}>
        <p className="mb-2 text-sm">{t('ops.hooks.secretHint')}</p>
        <code className="block break-all rounded bg-surface-2 p-2 text-xs">{secret}</code>
      </Modal>
    </Card>
  );
}

export { dayInput };
