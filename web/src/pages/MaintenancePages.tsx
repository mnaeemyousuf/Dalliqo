import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Star, Trash2, Wrench } from 'lucide-react';
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_CHARGE_TO,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_STATUSES,
  PAYMENT_METHODS,
  PERMISSIONS,
  type MaintenancePriority,
  type MaintenanceStatus,
} from '@recrm/shared';
import { memberApi, propertyApi } from '@/api/endpoints';
import { maintenanceApi, refId, refName, type Ticket, type Vendor } from '@/api/stakeholders';
import { Badge, Button, Card, Checkbox, DataTable, Drawer, EmptyState, Input, MetricTile, Modal, PageHeader, PageLoader, Select, Tabs, Textarea, type BadgeColor, type Column } from '@/components/ui';
import { formatDate, formatPkr } from '@/lib/format';
import { useDebounce, useEnumOptions, useOnError, useOpenOnNew, useUrlState } from '@/lib/hooks';
import { useCan } from '@/store/auth';
import { toast } from '@/store/toast';

const STATUS_COLOR: Record<MaintenanceStatus, BadgeColor> = { OPEN: 'amber', ASSIGNED: 'blue', IN_PROGRESS: 'purple', ON_HOLD: 'gray', RESOLVED: 'green', CLOSED: 'green', CANCELLED: 'gray' };
const PRIORITY_COLOR: Record<MaintenancePriority, BadgeColor> = { LOW: 'gray', NORMAL: 'blue', HIGH: 'amber', URGENT: 'red' };
const num = (v: string) => (v.trim() === '' ? undefined : Number(v));

export function MaintenancePage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'tickets' | 'vendors'>('tickets');
  return (
    <div>
      <PageHeader title={t('mnt.title')} subtitle={t('mnt.subtitle')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'tickets', label: t('mnt.tickets') }, { value: 'vendors', label: t('mnt.vendors') }]} />
      <div className="mt-4">{tab === 'tickets' ? <Tickets /> : <Vendors />}</div>
    </div>
  );
}

function Tickets() {
  const { t } = useTranslation();
  const canManage = useCan(PERMISSIONS.MAINTENANCE_MANAGE);
  const [filters, setFilters] = useUrlState({ q: '', status: '', priority: '', open: 'true', overdue: '', page: '1', ticket: '' });
  const [create, setCreate] = useState(false);
  useOpenOnNew(() => setCreate(true));
  const q = useDebounce(filters.q, 300);
  const page = Number(filters.page);
  const { ticket, ...params } = filters;
  const list = useQuery({ queryKey: ['tickets', { ...params, q }], queryFn: () => maintenanceApi.list({ ...params, q, status: params.status || undefined, open: params.status ? undefined : params.open || undefined, overdue: params.overdue || undefined, page, limit: 20 }), placeholderData: (p) => p });
  const summary = useQuery({ queryKey: ['tickets', 'summary'], queryFn: () => maintenanceApi.summary() });
  const statuses = useEnumOptions('maintenanceStatus', MAINTENANCE_STATUSES);
  const priorities = useEnumOptions('maintenancePriority', MAINTENANCE_PRIORITIES);
  const columns: Column<Ticket>[] = [
    { key: 'no', header: '#', render: (x) => <span className="ltr-nums font-bold text-brand-600">{x.ticketNo}</span> },
    { key: 'title', header: t('mnt.problem'), render: (x) => <div><p className="font-medium">{x.title}</p><p className="text-xs text-muted">{t(`enums.maintenanceCategory.${x.category}`)}{refName(x.propertyId, 'propertyId') ? ` · ${refName(x.propertyId, 'propertyId')}` : ''}</p></div> },
    { key: 'priority', header: t('mnt.priority'), render: (x) => <Badge color={PRIORITY_COLOR[x.priority]}>{t(`enums.maintenancePriority.${x.priority}`)}</Badge> },
    { key: 'who', header: t('mnt.assigned'), render: (x) => refName(x.vendorId, 'name') || refName(x.assigneeId) || <span className="text-subtle">—</span> },
    { key: 'due', header: t('mnt.due'), render: (x) => <span className={!['RESOLVED', 'CLOSED', 'CANCELLED'].includes(x.status) && new Date(x.dueAt) < new Date() ? 'font-semibold text-red-600' : ''}>{formatDate(x.dueAt)}</span> },
    { key: 'status', header: t('common.status'), render: (x) => <Badge color={STATUS_COLOR[x.status]}>{t(`enums.maintenanceStatus.${x.status}`)}</Badge> },
  ];
  const s = summary.data;
  return (
    <div>
      {s && (
        <div className="stagger mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricTile tone="brand" label={t('mnt.open')} value={s.open} />
          <MetricTile tone="bad" label={t('mnt.overdue')} value={s.overdue} />
          <MetricTile label={t('mnt.avgHours')} value={s.avgResolutionHours != null ? `${s.avgResolutionHours} h` : '—'} />
          <MetricTile label={t('mnt.cost90')} value={formatPkr(s.closed90d)} />
        </div>
      )}
      <Card className="mb-4" bodyClassName="flex flex-wrap items-center gap-2 !p-3">
        <Input wrapperClassName="min-w-[14rem] flex-1" placeholder={t('mnt.search')} value={filters.q} onChange={(e) => setFilters({ q: e.target.value, page: '1' })} />
        <Select wrapperClassName="w-44" placeholder={`${t('common.status')}: ${t('mnt.openOnly')}`} options={statuses} value={filters.status} onChange={(e) => setFilters({ status: e.target.value, page: '1' })} />
        <Select wrapperClassName="w-40" placeholder={`${t('mnt.priority')}: ${t('common.all')}`} options={priorities} value={filters.priority} onChange={(e) => setFilters({ priority: e.target.value, page: '1' })} />
        <Checkbox label={t('mnt.overdueOnly')} checked={filters.overdue === 'true'} onChange={(v) => setFilters({ overdue: v ? 'true' : '', page: '1' })} />
        {canManage && <Button className="ms-auto" icon={<Plus className="h-4 w-4" />} onClick={() => setCreate(true)}>{t('mnt.add')}</Button>}
      </Card>
      <Card bodyClassName="!p-0">
        <DataTable columns={columns} query={list} page={page} onPage={(p) => setFilters({ page: String(p) })} onRowClick={(x) => setFilters({ ticket: x._id })} empty={<EmptyState title={t('mnt.empty')} hint={t('mnt.emptyHint')} icon={<Wrench className="h-6 w-6" />} />} />
      </Card>
      {create && <TicketFormModal onClose={() => setCreate(false)} />}
      {ticket && <TicketDrawer id={ticket} onClose={() => setFilters({ ticket: '' })} />}
    </div>
  );
}

function TicketFormModal({ onClose }: { onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const [ps, setPs] = useState('');
  const properties = useQuery({ queryKey: ['properties', 'pick-mnt', useDebounce(ps, 250)], queryFn: () => propertyApi.list({ q: ps, limit: 30 }) });
  const vendors = useQuery({ queryKey: ['vendors', 'pick'], queryFn: () => maintenanceApi.vendors({ active: true, limit: 100 }) });
  const members = useQuery({ queryKey: ['members', 'pick'], queryFn: () => memberApi.list({ limit: 100 }) });
  const categories = useEnumOptions('maintenanceCategory', MAINTENANCE_CATEGORIES);
  const priorities = useEnumOptions('maintenancePriority', MAINTENANCE_PRIORITIES);
  const charge = useEnumOptions('maintenanceChargeTo', MAINTENANCE_CHARGE_TO);
  const [f, setF] = useState({ propertyId: '', title: '', description: '', category: 'GENERAL', priority: 'NORMAL', vendorId: '', assigneeId: '', reporterName: '', reporterPhone: '', estimatedCost: '', chargeTo: 'OWNER', scheduledAt: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = useMutation({
    mutationFn: () => maintenanceApi.create({ ...f, propertyId: f.propertyId || null, vendorId: f.vendorId || null, assigneeId: f.assigneeId || null, description: f.description || null, reporterName: f.reporterName || null, reporterPhone: f.reporterPhone || null, estimatedCost: num(f.estimatedCost) ?? null, scheduledAt: f.scheduledAt || null }),
    onSuccess: () => { toast.success(t('mnt.created')); void qc.invalidateQueries({ queryKey: ['tickets'] }); onClose(); },
    onError,
  });
  const vendorOptions = (vendors.data?.items ?? []).filter((v) => !v.trades.length || v.trades.includes(f.category as never)).map((v) => ({ value: v._id, label: `${v.name}${v.rating ? ` ★${v.rating}` : ''}` }));
  return (
    <Modal size="lg" open onClose={onClose} title={t('mnt.add')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} disabled={f.title.trim().length < 3} onClick={() => go.mutate()}>{t('common.save')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('rental.findProperty')} value={ps} onChange={(e) => setPs(e.target.value)} placeholder={t('property.searchPlaceholder')} />
        <Select label={t('nav.properties')} placeholder="—" options={(properties.data?.items ?? []).map((p) => ({ value: p._id, label: `${p.propertyId} · ${[p.block, p.society].filter(Boolean).join(', ')}` }))} value={f.propertyId} onChange={set('propertyId')} />
        <Input label={t('mnt.problem')} required value={f.title} onChange={set('title')} wrapperClassName="sm:col-span-2" />
        <Textarea label={t('mnt.details')} rows={2} value={f.description} onChange={set('description')} wrapperClassName="sm:col-span-2" />
        <Select label={t('mnt.category')} options={categories} value={f.category} onChange={set('category')} />
        <Select label={t('mnt.priority')} options={priorities} value={f.priority} onChange={set('priority')} />
        <Select label={t('mnt.vendor')} placeholder="—" options={vendorOptions} value={f.vendorId} onChange={set('vendorId')} />
        <Select label={t('mnt.staff')} placeholder="—" options={(members.data?.items ?? []).filter((m) => m.status === 'ACTIVE').map((m) => ({ value: m.user._id, label: m.user.fullName }))} value={f.assigneeId} onChange={set('assigneeId')} />
        <Input label={t('mnt.reporter')} value={f.reporterName} onChange={set('reporterName')} />
        <Input label={t('mnt.reporterPhone')} value={f.reporterPhone} onChange={set('reporterPhone')} />
        <Input label={t('mnt.scheduled')} type="datetime-local" value={f.scheduledAt} onChange={set('scheduledAt')} />
        <Input label={t('mnt.estimate')} type="number" value={f.estimatedCost} onChange={set('estimatedCost')} />
        <Select label={t('mnt.chargeTo')} options={charge} value={f.chargeTo} onChange={set('chargeTo')} />
      </div>
    </Modal>
  );
}

function TicketDrawer({ id, onClose }: { id: string; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.MAINTENANCE_MANAGE);
  const q = useQuery({ queryKey: ['ticket', id], queryFn: () => maintenanceApi.get(id) });
  const vendors = useQuery({ queryKey: ['vendors', 'pick'], queryFn: () => maintenanceApi.vendors({ active: true, limit: 100 }), enabled: canManage });
  const [comment, setComment] = useState('');
  const [isPublic, setPublic] = useState(true);
  const [closing, setClosing] = useState(false);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['ticket', id] }); void qc.invalidateQueries({ queryKey: ['tickets'] }); };
  const update = useMutation({ mutationFn: (body: Record<string, unknown>) => maintenanceApi.update(id, body), onSuccess: refresh, onError });
  const add = useMutation({ mutationFn: () => maintenanceApi.comment(id, { text: comment, public: isPublic }), onSuccess: () => { setComment(''); refresh(); }, onError });
  const x = q.data;
  const final = x && ['CLOSED', 'CANCELLED'].includes(x.status);
  const next: Partial<Record<MaintenanceStatus, MaintenanceStatus[]>> = { OPEN: ['IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CANCELLED'], ASSIGNED: ['IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CANCELLED'], IN_PROGRESS: ['ON_HOLD', 'RESOLVED', 'CANCELLED'], ON_HOLD: ['IN_PROGRESS', 'RESOLVED', 'CANCELLED'], RESOLVED: ['IN_PROGRESS'] };
  return (
    <Drawer open onClose={onClose} title={x ? `${x.ticketNo} · ${x.title}` : t('mnt.ticket')}>
      {!x ? <PageLoader rows={4} /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><Badge color={STATUS_COLOR[x.status]}>{t(`enums.maintenanceStatus.${x.status}`)}</Badge><Badge color={PRIORITY_COLOR[x.priority]}>{t(`enums.maintenancePriority.${x.priority}`)}</Badge><Badge color="gray">{t(`enums.maintenanceCategory.${x.category}`)}</Badge></div>
          {x.description && <p className="whitespace-pre-line text-sm">{x.description}</p>}
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-xs text-muted">{t('nav.properties')}</dt><dd>{refName(x.propertyId, 'propertyId') || '—'}</dd></div>
            <div><dt className="text-xs text-muted">{t('mnt.reportedBy')}</dt><dd>{t(`enums.maintenanceReporter.${x.reportedBy}`)}{x.reporterName ? ` · ${x.reporterName}` : ''}{x.reporterPhone ? ` · ${x.reporterPhone}` : ''}</dd></div>
            <div><dt className="text-xs text-muted">{t('mnt.due')}</dt><dd>{formatDate(x.dueAt)}</dd></div>
            <div><dt className="text-xs text-muted">{t('mnt.chargeTo')}</dt><dd>{t(`enums.maintenanceChargeTo.${x.chargeTo}`)}</dd></div>
            {x.estimatedCost != null && <div><dt className="text-xs text-muted">{t('mnt.estimate')}</dt><dd className="ltr-nums">{formatPkr(x.estimatedCost)}</dd></div>}
            {x.actualCost != null && <div><dt className="text-xs text-muted">{t('mnt.actual')}</dt><dd className="ltr-nums font-semibold">{formatPkr(x.actualCost)}</dd></div>}
          </dl>
          {canManage && !final && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Select label={t('mnt.vendor')} placeholder="—" options={(vendors.data?.items ?? []).map((v) => ({ value: v._id, label: `${v.name} · ${v.mobileNumber}` }))} value={refId(x.vendorId) === 'undefined' ? '' : refId(x.vendorId)} onChange={(e) => update.mutate({ vendorId: e.target.value || null })} />
              <Select label={t('mnt.priority')} options={MAINTENANCE_PRIORITIES.map((p) => ({ value: p, label: t(`enums.maintenancePriority.${p}`) }))} value={x.priority} onChange={(e) => update.mutate({ priority: e.target.value })} />
            </div>
          )}
          {canManage && !final && (
            <div className="flex flex-wrap gap-2">
              {(next[x.status] ?? []).map((s) => <Button key={s} size="sm" variant={s === 'CANCELLED' ? 'ghost' : 'secondary'} loading={update.isPending} onClick={() => update.mutate({ status: s })}>{t(`mnt.to.${s}`)}</Button>)}
              <Button size="sm" onClick={() => setClosing(true)}>{t('mnt.closeJob')}</Button>
            </div>
          )}
          <Card title={t('mnt.updates')}>
            {!x.comments.length && <p className="text-sm text-muted">{t('mnt.noUpdates')}</p>}
            <ul className="space-y-2 text-sm">{x.comments.map((c) => <li key={c._id} className="rounded-lg bg-surface-2 p-2"><p className="text-xs text-muted">{formatDate(c.at)} {c.public ? `· ${t('mnt.visibleToReporter')}` : `· ${t('mnt.internal')}`}</p><p>{c.text}</p></li>)}</ul>
            {canManage && !final && (
              <div className="mt-3 space-y-2">
                <Textarea rows={2} placeholder={t('mnt.addUpdate')} value={comment} onChange={(e) => setComment(e.target.value)} />
                <div className="flex items-center gap-3"><Checkbox label={t('mnt.showReporter')} checked={isPublic} onChange={setPublic} /><Button size="sm" className="ms-auto" loading={add.isPending} disabled={!comment.trim()} onClick={() => add.mutate()}>{t('common.add')}</Button></div>
              </div>
            )}
          </Card>
        </div>
      )}
      {x && closing && <CloseModal ticket={x} onClose={() => setClosing(false)} onDone={refresh} />}
    </Drawer>
  );
}

function CloseModal({ ticket, onClose, onDone }: { ticket: Ticket; onClose(): void; onDone(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const charge = useEnumOptions('maintenanceChargeTo', MAINTENANCE_CHARGE_TO);
  const methods = useEnumOptions('paymentMethod', PAYMENT_METHODS);
  const [f, setF] = useState({ actualCost: ticket.estimatedCost ? String(ticket.estimatedCost) : '', chargeTo: ticket.chargeTo, method: 'CASH', note: '' });
  const [rating, setRating] = useState(0);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = useMutation({ mutationFn: () => maintenanceApi.close(ticket._id, { actualCost: num(f.actualCost), chargeTo: f.chargeTo, method: f.method, vendorRating: rating || null, note: f.note || null }), onSuccess: () => { toast.success(t('mnt.closed')); onDone(); onClose(); }, onError });
  return (
    <Modal open onClose={onClose} title={t('mnt.closeJob')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} onClick={() => go.mutate()}>{t('mnt.closeJob')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('mnt.actual')} type="number" value={f.actualCost} onChange={set('actualCost')} />
        <Select label={t('mnt.chargeTo')} options={charge} value={f.chargeTo} onChange={set('chargeTo')} />
        <Select label={t('finance.method')} options={methods} value={f.method} onChange={set('method')} />
        {ticket.vendorId && (
          <div><p className="mb-1 text-sm font-medium">{t('mnt.rateVendor')}</p><div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n}`} onClick={() => setRating(n)}><Star className={`h-6 w-6 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-subtle'}`} /></button>)}</div></div>
        )}
        <Textarea label={t('mnt.closingNote')} rows={2} value={f.note} onChange={set('note')} wrapperClassName="sm:col-span-2" />
      </div>
      <p className="mt-2 text-xs text-muted">{t('mnt.closeHint')}</p>
    </Modal>
  );
}

function Vendors() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.MAINTENANCE_MANAGE);
  const [trade, setTrade] = useState('');
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Vendor | 'new' | null>(null);
  const list = useQuery({ queryKey: ['vendors', { trade, page }], queryFn: () => maintenanceApi.vendors({ trade: trade || undefined, page, limit: 20 }), placeholderData: (p) => p });
  const trades = useEnumOptions('maintenanceCategory', MAINTENANCE_CATEGORIES);
  const remove = useMutation({ mutationFn: (id: string) => maintenanceApi.removeVendor(id), onSuccess: () => void qc.invalidateQueries({ queryKey: ['vendors'] }), onError });
  const columns: Column<Vendor>[] = [
    { key: 'name', header: t('common.name'), render: (v) => <div><p className="font-medium">{v.name}</p>{v.companyName && <p className="text-xs text-muted">{v.companyName}</p>}</div> },
    { key: 'mobile', header: t('common.mobile'), render: (v) => <span className="ltr-nums">{v.mobileNumber}</span> },
    { key: 'trades', header: t('mnt.trades'), render: (v) => <span className="text-xs">{v.trades.map((x) => t(`enums.maintenanceCategory.${x}`)).join(', ')}</span> },
    { key: 'rating', header: t('mnt.rating'), render: (v) => (v.rating ? <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{v.rating} <span className="text-xs text-muted">({v.ratingCount})</span></span> : '—') },
    { key: 'jobs', header: t('mnt.jobs'), render: (v) => <span className="ltr-nums">{v.jobsDone}</span> },
    { key: 'active', header: t('common.status'), render: (v) => <Badge color={v.active ? 'green' : 'gray'}>{v.active ? t('mnt.active') : t('mnt.inactive')}</Badge> },
    ...(canManage ? [{ key: 'x', header: '', render: (v: Vendor) => <Button size="sm" variant="ghost" aria-label={t('common.delete')} icon={<Trash2 className="h-4 w-4" />} onClick={(e) => { e.stopPropagation(); if (window.confirm(t('mnt.deleteVendor'))) remove.mutate(v._id); }} /> }] : []),
  ];
  return (
    <div>
      <Card className="mb-4" bodyClassName="flex flex-wrap items-center gap-2 !p-3">
        <Select wrapperClassName="w-52" placeholder={`${t('mnt.trades')}: ${t('common.all')}`} options={trades} value={trade} onChange={(e) => { setTrade(e.target.value); setPage(1); }} />
        {canManage && <Button className="ms-auto" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit('new')}>{t('mnt.addVendor')}</Button>}
      </Card>
      <Card bodyClassName="!p-0">
        <DataTable columns={columns} query={list} page={page} onPage={setPage} onRowClick={canManage ? (v) => setEdit(v) : undefined} empty={<EmptyState title={t('mnt.noVendors')} hint={t('mnt.noVendorsHint')} icon={<Wrench className="h-6 w-6" />} />} />
      </Card>
      {edit && <VendorModal vendor={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function VendorModal({ vendor, onClose }: { vendor?: Vendor; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const v = vendor;
  const [f, setF] = useState({ name: v?.name ?? '', companyName: v?.companyName ?? '', mobileNumber: v?.mobileNumber ?? '', email: v?.email ?? '', city: v?.city ?? '', areas: (v?.areas ?? []).join(', '), notes: v?.notes ?? '' });
  const [trades, setTrades] = useState<string[]>(v?.trades ?? []);
  const [active, setActive] = useState(v?.active ?? true);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = useMutation({
    mutationFn: () => {
      const body = { ...f, companyName: f.companyName || null, email: f.email || null, city: f.city || null, notes: f.notes || null, areas: f.areas.split(',').map((s) => s.trim()).filter(Boolean), trades, active };
      return v ? maintenanceApi.updateVendor(v._id, body) : maintenanceApi.createVendor(body);
    },
    onSuccess: () => { toast.success(t('common.saved')); void qc.invalidateQueries({ queryKey: ['vendors'] }); onClose(); },
    onError,
  });
  return (
    <Modal size="lg" open onClose={onClose} title={v ? t('mnt.editVendor') : t('mnt.addVendor')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} disabled={f.name.trim().length < 2 || !f.mobileNumber} onClick={() => go.mutate()}>{t('common.save')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('common.name')} required value={f.name} onChange={set('name')} />
        <Input label={t('mnt.company')} value={f.companyName} onChange={set('companyName')} />
        <Input label={t('common.mobile')} required value={f.mobileNumber} onChange={set('mobileNumber')} />
        <Input label={t('common.email')} type="email" value={f.email} onChange={set('email')} />
        <Input label={t('proj.city')} value={f.city} onChange={set('city')} />
        <Input label={t('mnt.areas')} hint={t('proj.commaHint')} value={f.areas} onChange={set('areas')} />
        <div className="sm:col-span-2"><p className="mb-1 text-sm font-medium">{t('mnt.trades')}</p><div className="flex flex-wrap gap-3">{MAINTENANCE_CATEGORIES.map((c) => <Checkbox key={c} label={t(`enums.maintenanceCategory.${c}`)} checked={trades.includes(c)} onChange={(x) => setTrades((a) => (x ? [...a, c] : a.filter((y) => y !== c)))} />)}</div></div>
        <Checkbox label={t('mnt.active')} checked={active} onChange={setActive} />
        <Textarea label={t('common.notes')} rows={2} value={f.notes} onChange={set('notes')} wrapperClassName="sm:col-span-2" />
      </div>
    </Modal>
  );
}
