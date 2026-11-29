import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building, CheckCircle2, ClipboardList, FileSearch, Grid3x3, HardHat, Plus, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import {
  APPROVAL_AUTHORITIES,
  APPROVAL_TYPES,
  PAYMENT_METHODS,
  PERMISSIONS,
  PREMIUM_KINDS,
  PROJECT_APPROVAL_STATUSES,
  PROJECT_STATUSES,
  PROJECT_TYPES,
  SIZE_UNITS,
  UNIT_CATEGORIES,
  UNIT_STATUSES,
  installmentPreview,
  type UnitStatus,
} from '@recrm/shared';
import { clientApi } from '@/api/endpoints';
import { partnerApi, projectApi, refName, unitApi, unitLabel, type Project, type ProjectUnit } from '@/api/stakeholders';
import { Badge, Button, Card, Checkbox, Drawer, EmptyState, ErrorState, Input, MetricTile, Modal, PageHeader, PageLoader, Select, Switch, Tabs, Textarea, type BadgeColor } from '@/components/ui';
import { formatDate, formatPkr } from '@/lib/format';
import { useDebounce, useEnumOptions, useOnError, useOpenOnNew, useUrlState } from '@/lib/hooks';
import { useCan } from '@/store/auth';
import { toast } from '@/store/toast';

export const UNIT_COLOR: Record<UnitStatus, BadgeColor> = { AVAILABLE: 'green', HELD: 'amber', BOOKED: 'blue', ALLOTTED: 'purple', POSSESSION: 'gray', BLOCKED: 'red' };
const TILE: Record<UnitStatus, string> = {
  AVAILABLE: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-100',
  HELD: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100',
  BOOKED: 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-900/30 dark:text-sky-100',
  ALLOTTED: 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-700 dark:bg-violet-900/30 dark:text-violet-100',
  POSSESSION: 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100',
  BLOCKED: 'border-red-300 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-900/30 dark:text-red-100',
};
const STANDING_COLOR = { APPROVED: 'green', PENDING: 'amber', WARNING: 'red' } as const;
const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
const day = (v?: string | null) => (v ? String(v).slice(0, 10) : '');

export function StandingBadge({ standing }: { standing?: 'APPROVED' | 'PENDING' | 'WARNING' }) {
  const { t } = useTranslation();
  if (!standing) return null;
  return <Badge color={STANDING_COLOR[standing]}>{standing === 'APPROVED' ? <ShieldCheck className="me-1 inline h-3.5 w-3.5" /> : <ShieldAlert className="me-1 inline h-3.5 w-3.5" />}{t(`proj.standing.${standing}`)}</Badge>;
}

function Progress({ pct }: { pct: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

/* ═════════════ Projects list ═════════════ */

export function ProjectsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const canManage = useCan(PERMISSIONS.PROJECTS_MANAGE);
  const [filters, setFilters] = useUrlState({ q: '', status: '', type: '' });
  const [open, setOpen] = useState(false);
  useOpenOnNew(() => setOpen(true));
  const q = useDebounce(filters.q, 300);
  const list = useQuery({ queryKey: ['projects', { ...filters, q }], queryFn: () => projectApi.list({ ...filters, q, limit: 100 }) });
  const statuses = useEnumOptions('projectStatus', PROJECT_STATUSES);
  const types = useEnumOptions('projectType', PROJECT_TYPES);
  return (
    <div>
      <PageHeader title={t('proj.title')} subtitle={t('proj.subtitle')} actions={canManage && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t('proj.add')}</Button>} />
      <Card className="mb-4" bodyClassName="flex flex-wrap gap-2 !p-3">
        <Input wrapperClassName="min-w-[14rem] flex-1" placeholder={t('proj.search')} value={filters.q} onChange={(e) => setFilters({ q: e.target.value })} />
        <Select wrapperClassName="w-48" placeholder={`${t('common.status')}: ${t('common.all')}`} options={statuses} value={filters.status} onChange={(e) => setFilters({ status: e.target.value })} />
        <Select wrapperClassName="w-48" placeholder={`${t('proj.type')}: ${t('common.all')}`} options={types} value={filters.type} onChange={(e) => setFilters({ type: e.target.value })} />
      </Card>
      {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState onRetry={() => void list.refetch()} /> : !list.data?.items.length ? (
        <EmptyState title={t('proj.empty')} hint={t('proj.emptyHint')} icon={<Building className="h-6 w-6" />} action={canManage && <Button onClick={() => setOpen(true)}>{t('proj.add')}</Button>} />
      ) : (
        <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.data.items.map((p) => (
            <button key={p._id} type="button" onClick={() => navigate(`/projects/${p._id}`)} className="rounded-xl border border-line bg-surface p-4 text-start shadow-sm transition hover:border-brand-400 hover:shadow">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="text-xs text-muted"><span className="ltr-nums">{p.code}</span> · {t(`enums.projectType.${p.type}`)}{p.city ? ` · ${p.city}` : ''}</p>
                </div>
                <Badge color={p.status === 'COMPLETED' ? 'green' : p.status === 'ON_HOLD' ? 'red' : 'blue'}>{t(`enums.projectStatus.${p.status}`)}</Badge>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div><p className="text-lg font-bold text-emerald-600">{p.stats?.available ?? 0}</p><p className="text-muted">{t('proj.available')}</p></div>
                <div><p className="text-lg font-bold text-sky-600">{p.stats?.sold ?? 0}</p><p className="text-muted">{t('proj.sold')}</p></div>
                <div><p className="text-lg font-bold">{p.stats?.total ?? 0}</p><p className="text-muted">{t('proj.units')}</p></div>
              </div>
              <div className="mt-3 flex items-center gap-2 text-xs text-muted"><HardHat className="h-3.5 w-3.5" /><Progress pct={p.progressPct} /><span className="ltr-nums">{p.progressPct}%</span></div>
              {!!p.stats?.bookedValue && <p className="mt-2 text-xs text-muted">{t('proj.bookedValue')}: <span className="ltr-nums font-semibold text-ink">{formatPkr(p.stats.bookedValue)}</span></p>}
            </button>
          ))}
        </div>
      )}
      {open && <ProjectFormDrawer onClose={() => setOpen(false)} />}
    </div>
  );
}

function ProjectFormDrawer({ project, onClose }: { project?: Project; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const onError = useOnError();
  const types = useEnumOptions('projectType', PROJECT_TYPES);
  const statuses = useEnumOptions('projectStatus', PROJECT_STATUSES);
  const p = project;
  const [f, setF] = useState({
    name: p?.name ?? '', type: p?.type ?? 'HOUSING_SOCIETY', status: p?.status ?? 'PLANNING', developerName: p?.developerName ?? '', city: p?.city ?? '', address: p?.address ?? '',
    description: p?.description ?? '', launchDate: day(p?.launchDate), possessionDate: day(p?.possessionDate), coverUrl: p?.coverUrl ?? '', amenities: (p?.amenities ?? []).join(', '),
    holdHours: String(p?.holdHours ?? 48), partnerCommissionPct: String(p?.partnerCommissionPct ?? 2), leadProtectionDays: String(p?.leadProtectionDays ?? 60),
    slabs: (p?.partnerSlabs ?? []).map((s) => `${s.minBookings}:${s.pct}`).join(', '), published: p?.published ?? false, slug: p?.slug ?? '',
    bankName: p?.escrow?.bankName ?? '', accountTitle: p?.escrow?.accountTitle ?? '', accountNumber: p?.escrow?.accountNumber ?? '',
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: f.name, type: f.type, status: f.status, developerName: f.developerName || null, city: f.city || null, address: f.address || null, description: f.description || null,
        launchDate: f.launchDate || null, possessionDate: f.possessionDate || null, coverUrl: f.coverUrl || null,
        amenities: f.amenities.split(',').map((s) => s.trim()).filter(Boolean),
        holdHours: num(f.holdHours), partnerCommissionPct: num(f.partnerCommissionPct), leadProtectionDays: num(f.leadProtectionDays),
        partnerSlabs: f.slabs.split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const [a, b] = s.split(':'); return { minBookings: Number(a), pct: Number(b) }; }).filter((s) => s.minBookings > 0 && s.pct >= 0),
        published: f.published, slug: f.slug || null,
        escrow: f.bankName ? { bankName: f.bankName, accountTitle: f.accountTitle || null, accountNumber: f.accountNumber || null } : null,
      };
      return p ? projectApi.update(p._id, body) : projectApi.create(body);
    },
    onSuccess: (r) => {
      toast.success(t(p ? 'common.saved' : 'proj.created'));
      void qc.invalidateQueries({ queryKey: ['projects'] });
      void qc.invalidateQueries({ queryKey: ['project'] });
      onClose();
      if (!p) navigate(`/projects/${r._id}`);
    },
    onError,
  });
  return (
    <Drawer open onClose={onClose} title={p ? t('proj.edit') : t('proj.add')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={save.isPending} disabled={f.name.trim().length < 2} onClick={() => save.mutate()}>{t('common.save')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('proj.name')} required value={f.name} onChange={set('name')} wrapperClassName="sm:col-span-2" />
        <Select label={t('proj.type')} options={types} value={f.type} onChange={set('type')} />
        <Select label={t('common.status')} options={statuses} value={f.status} onChange={set('status')} />
        <Input label={t('proj.developer')} hint={t('proj.developerHint')} value={f.developerName} onChange={set('developerName')} />
        <Input label={t('proj.city')} value={f.city} onChange={set('city')} />
        <Input label={t('proj.address')} value={f.address} onChange={set('address')} wrapperClassName="sm:col-span-2" />
        <Input label={t('proj.launchDate')} type="date" value={f.launchDate} onChange={set('launchDate')} />
        <Input label={t('proj.possessionDate')} type="date" value={f.possessionDate} onChange={set('possessionDate')} />
        <Textarea label={t('proj.description')} rows={3} value={f.description} onChange={set('description')} wrapperClassName="sm:col-span-2" />
        <Input label={t('proj.coverUrl')} value={f.coverUrl} onChange={set('coverUrl')} placeholder="https://" wrapperClassName="sm:col-span-2" />
        <Input label={t('proj.amenities')} hint={t('proj.commaHint')} value={f.amenities} onChange={set('amenities')} wrapperClassName="sm:col-span-2" />
        <p className="text-sm font-semibold sm:col-span-2">{t('proj.sellingRules')}</p>
        <Input label={t('proj.holdHours')} type="number" min={1} max={720} value={f.holdHours} onChange={set('holdHours')} />
        <Input label={t('proj.protectionDays')} hint={t('proj.protectionHint')} type="number" min={1} max={365} value={f.leadProtectionDays} onChange={set('leadProtectionDays')} />
        <Input label={t('proj.partnerPct')} type="number" step="0.1" min={0} max={20} value={f.partnerCommissionPct} onChange={set('partnerCommissionPct')} />
        <Input label={t('proj.slabs')} hint={t('proj.slabsHint')} placeholder="5:2.5, 10:3" value={f.slabs} onChange={set('slabs')} />
        <p className="text-sm font-semibold sm:col-span-2">{t('proj.escrow')}</p>
        <Input label={t('proj.bank')} value={f.bankName} onChange={set('bankName')} />
        <Input label={t('proj.accountTitle')} value={f.accountTitle} onChange={set('accountTitle')} />
        <Input label={t('proj.accountNo')} hint={t('proj.accountNoHint')} value={f.accountNumber} onChange={set('accountNumber')} wrapperClassName="sm:col-span-2" />
        <div className="sm:col-span-2"><Switch label={t('proj.publish')} checked={f.published} onChange={(v) => setF((x) => ({ ...x, published: v }))} /></div>
        {f.published && <Input label={t('proj.slug')} hint={t('proj.slugHint')} value={f.slug} onChange={set('slug')} wrapperClassName="sm:col-span-2" />}
      </div>
    </Drawer>
  );
}

/* ═════════════ Project detail ═════════════ */

type Tab = 'inventory' | 'prices' | 'approvals' | 'progress' | 'report' | 'files';

export function ProjectDetailPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.PROJECTS_MANAGE);
  const [tab, setTab] = useState<Tab>('inventory');
  const [edit, setEdit] = useState(false);
  const q = useQuery({ queryKey: ['project', id], queryFn: () => projectApi.get(id) });
  const del = useMutation({ mutationFn: () => projectApi.remove(id), onSuccess: () => { toast.success(t('common.deleted')); void qc.invalidateQueries({ queryKey: ['projects'] }); navigate('/projects'); }, onError });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => void q.refetch()} />;
  const p = q.data;
  return (
    <div>
      <PageHeader
        eyebrow={<span className="ltr-nums">{p.code}</span>}
        title={p.name}
        subtitle={[t(`enums.projectType.${p.type}`), p.developerName, p.city].filter(Boolean).join(' · ')}
        actions={<div className="flex flex-wrap items-center gap-2"><StandingBadge standing={p.standing} /><Badge color="blue">{t(`enums.projectStatus.${p.status}`)}</Badge>{p.published && <Badge color="green">{t('proj.onWebsite')}</Badge>}{canManage && <Button variant="secondary" onClick={() => setEdit(true)}>{t('common.edit')}</Button>}{canManage && <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => window.confirm(t('proj.deleteConfirm')) && del.mutate()} aria-label={t('common.delete')} />}</div>}
      />
      <div className="stagger mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <MetricTile tone="brand" label={t('proj.units')} value={p.stats.total} />
        <MetricTile tone="good" label={t('proj.available')} value={p.stats.available} />
        <MetricTile tone="warn" label={t('proj.held')} value={p.stats.held} />
        <MetricTile label={t('proj.sold')} value={`${p.stats.sold}${p.stats.total ? ` (${Math.round((p.stats.sold / p.stats.total) * 100)}%)` : ''}`} />
        <MetricTile label={t('proj.bookedValue')} value={formatPkr(p.stats.bookedValue)} />
      </div>
      <Card className="mb-4" bodyClassName="flex items-center gap-3 !py-3"><HardHat className="h-4 w-4 text-muted" /><span className="text-sm">{t('proj.construction')}</span><Progress pct={p.progressPct} /><span className="ltr-nums text-sm font-semibold">{p.progressPct}%</span>{p.possessionDate && <span className="whitespace-nowrap text-xs text-muted">{t('proj.possessionDate')}: {formatDate(p.possessionDate)}</span>}</Card>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'inventory', label: <span className="inline-flex items-center gap-1"><Grid3x3 className="h-4 w-4" />{t('proj.inventory')}</span> },
          { value: 'prices', label: t('proj.priceList') },
          { value: 'approvals', label: <span className="inline-flex items-center gap-1"><ShieldCheck className="h-4 w-4" />{t('proj.approvals')}</span> },
          { value: 'progress', label: <span className="inline-flex items-center gap-1"><HardHat className="h-4 w-4" />{t('proj.progress')}</span> },
          { value: 'files', label: <span className="inline-flex items-center gap-1"><FileSearch className="h-4 w-4" />{t('proj.fileRegister')}</span> },
          { value: 'report', label: <span className="inline-flex items-center gap-1"><ClipboardList className="h-4 w-4" />{t('proj.report')}</span> },
        ]}
      />
      <div className="mt-4">
        {tab === 'inventory' && <Inventory project={p} />}
        {tab === 'prices' && <PriceList project={p} />}
        {tab === 'approvals' && <Approvals project={p} />}
        {tab === 'progress' && <ProgressTab project={p} />}
        {tab === 'files' && <FileRegister project={p} />}
        {tab === 'report' && <ReportTab project={p} />}
      </div>
      {edit && <ProjectFormDrawer project={p} onClose={() => setEdit(false)} />}
    </div>
  );
}

function Inventory({ project }: { project: Project }) {
  const { t } = useTranslation();
  const canManage = useCan(PERMISSIONS.PROJECTS_MANAGE);
  const [block, setBlock] = useState('');
  const [status, setStatus] = useState('');
  const [unitTypeId, setUnitTypeId] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [gen, setGen] = useState(false);
  const q = useDebounce(search, 250);
  const units = useQuery({ queryKey: ['units', project._id, { block, status, unitTypeId, q }], queryFn: () => projectApi.units(project._id, { block, status, unitTypeId, q, limit: 1000 }) });
  const statuses = useEnumOptions('unitStatus', UNIT_STATUSES);
  const byBlock = useMemo(() => {
    const m = new Map<string, ProjectUnit[]>();
    for (const u of units.data?.items ?? []) m.set(u.block ?? '—', [...(m.get(u.block ?? '—') ?? []), u]);
    const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    return [...m.entries()].sort(([a], [b]) => natural(a, b)).map(([b, list]) => [b, [...list].sort((x, y) => natural(x.unitNo, y.unitNo))] as const);
  }, [units.data]);
  return (
    <div>
      <Card className="mb-3" bodyClassName="flex flex-wrap items-end gap-2 !p-3">
        <Input wrapperClassName="min-w-[10rem] flex-1" placeholder={t('proj.unitSearch')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select wrapperClassName="w-36" placeholder={`${t('proj.block')}: ${t('common.all')}`} options={(project.blocks ?? []).map((b) => ({ value: b, label: b }))} value={block} onChange={(e) => setBlock(e.target.value)} />
        <Select wrapperClassName="w-40" placeholder={`${t('common.status')}: ${t('common.all')}`} options={statuses} value={status} onChange={(e) => setStatus(e.target.value)} />
        <Select wrapperClassName="w-44" placeholder={`${t('proj.unitType')}: ${t('common.all')}`} options={project.unitTypes.map((u) => ({ value: u._id, label: u.name }))} value={unitTypeId} onChange={(e) => setUnitTypeId(e.target.value)} />
        {canManage && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setGen(true)}>{t('proj.addUnits')}</Button>}
      </Card>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">{UNIT_STATUSES.map((s) => <span key={s} className={`rounded border px-2 py-0.5 ${TILE[s]}`}>{t(`enums.unitStatus.${s}`)}</span>)}</div>
      {units.isLoading ? <PageLoader /> : !units.data?.items.length ? (
        <EmptyState title={t('proj.noUnits')} hint={project.unitTypes.length ? t('proj.noUnitsHint') : t('proj.priceFirst')} icon={<Grid3x3 className="h-6 w-6" />} action={canManage && <Button onClick={() => setGen(true)}>{t('proj.addUnits')}</Button>} />
      ) : (
        <div className="space-y-4">
          {byBlock.map(([b, list]) => (
            <Card key={b} title={<span>{t('proj.block')} {b} <span className="text-xs font-normal text-muted">· {list.length}</span></span>}>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
                {list.map((u) => (
                  <button key={u._id} type="button" onClick={() => setSelected(u._id)} className={`rounded-lg border p-2 text-start text-xs transition hover:ring-2 hover:ring-brand-400 ${TILE[u.status]}`} title={`${unitLabel(u)} · ${t(`enums.unitStatus.${u.status}`)}`}>
                    <p className="ltr-nums font-bold">{u.unitNo}</p>
                    <p className="ltr-nums truncate opacity-80">{formatPkr(u.booking?.agreedPrice ?? u.totalPrice)}</p>
                    {u.holderId ? <p className="truncate opacity-80">{refName(u.holderId)}</p> : u.status === 'HELD' && u.hold ? <p className="truncate opacity-80">{refName(u.hold.clientId) || t('enums.unitStatus.HELD')}</p> : null}
                  </button>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
      {selected && <UnitDrawer unitId={selected} onClose={() => setSelected(null)} />}
      {gen && <GenerateUnitsModal project={project} onClose={() => setGen(false)} />}
    </div>
  );
}

function GenerateUnitsModal({ project, onClose }: { project: Project; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const [f, setF] = useState({ block: '', floor: '', prefix: '', from: '1', to: '50', unitTypeId: project.unitTypes[0]?._id ?? '' });
  const [premiums, setPremiums] = useState<string[]>([]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = useMutation({
    mutationFn: () => projectApi.generate(project._id, { block: f.block || null, floor: f.floor || null, prefix: f.prefix || undefined, from: Number(f.from), to: Number(f.to), unitTypeId: f.unitTypeId || null, premiumIds: premiums }),
    onSuccess: (r) => { toast.success(t('proj.generated', { created: r.created, skipped: r.skipped })); void qc.invalidateQueries({ queryKey: ['units', project._id] }); void qc.invalidateQueries({ queryKey: ['project', project._id] }); onClose(); },
    onError,
  });
  const count = Math.max(0, Number(f.to) - Number(f.from) + 1);
  return (
    <Modal open onClose={onClose} title={t('proj.addUnits')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} disabled={!count || count > 2000} onClick={() => go.mutate()}>{t('proj.createN', { n: count })}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('proj.block')} placeholder="A" value={f.block} onChange={set('block')} />
        <Input label={t('proj.floor')} value={f.floor} onChange={set('floor')} />
        <Input label={t('proj.prefix')} hint={t('proj.prefixHint')} value={f.prefix} onChange={set('prefix')} />
        <Select label={t('proj.unitType')} placeholder="—" options={project.unitTypes.map((u) => ({ value: u._id, label: `${u.name} · ${formatPkr(u.basePrice)}` }))} value={f.unitTypeId} onChange={set('unitTypeId')} />
        <Input label={t('proj.from')} type="number" min={0} value={f.from} onChange={set('from')} />
        <Input label={t('proj.to')} type="number" min={0} value={f.to} onChange={set('to')} />
        {!!project.premiums.length && <div className="sm:col-span-2"><p className="mb-1 text-sm font-medium">{t('proj.premiums')}</p><div className="flex flex-wrap gap-3">{project.premiums.map((p) => <Checkbox key={p._id} label={`${p.name} (${p.kind === 'PERCENT' ? `${p.value}%` : formatPkr(p.value)})`} checked={premiums.includes(p._id)} onChange={(v) => setPremiums((x) => (v ? [...x, p._id] : x.filter((y) => y !== p._id)))} />)}</div></div>}
      </div>
      <p className="mt-3 text-xs text-muted">{t('proj.generateHint')}</p>
    </Modal>
  );
}

function ClientPicker({ label, value, onChange }: { label: string; value: string; onChange(id: string): void }) {
  const { t } = useTranslation();
  const [s, setS] = useState('');
  const q = useDebounce(s, 250);
  const clients = useQuery({ queryKey: ['clients', 'pick', q], queryFn: () => clientApi.list({ q, limit: 30 }) });
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Input label={t('proj.findClient')} placeholder={t('client.searchPlaceholder')} value={s} onChange={(e) => setS(e.target.value)} />
      <Select label={label} placeholder="—" options={(clients.data?.items ?? []).map((c) => ({ value: c._id, label: `${c.fullName} · ${c.mobileNumber}` }))} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

type UnitAction = null | 'hold' | 'book' | 'cancel' | 'transfer' | 'pay' | 'price';

function UnitDrawer({ unitId, onClose }: { unitId: string; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canBook = useCan(PERMISSIONS.UNITS_BOOK);
  const canManage = useCan(PERMISSIONS.PROJECTS_MANAGE);
  const canPartners = useCan(PERMISSIONS.PARTNERS_MANAGE);
  const [action, setAction] = useState<UnitAction>(null);
  const q = useQuery({ queryKey: ['unit', unitId], queryFn: () => unitApi.get(unitId) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['unit', unitId] });
    void qc.invalidateQueries({ queryKey: ['units'] });
    void qc.invalidateQueries({ queryKey: ['project'] });
  };
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => { toast.success(t('common.saved')); refresh(); setAction(null); }, onError });
  const u = q.data;
  const type = u?.project?.unitTypes.find((x) => x._id === u.unitTypeId);
  return (
    <Drawer open onClose={onClose} title={u ? `${u.project?.name ?? ''} · ${unitLabel(u)}` : t('proj.unit')}>
      {!u ? <PageLoader rows={4} /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge color={UNIT_COLOR[u.status]}>{t(`enums.unitStatus.${u.status}`)}</Badge>
            {type && <span className="text-sm">{type.name}</span>}
            {u.fileNo && <span className="ltr-nums text-sm text-muted">{t('proj.fileNo')}: {u.fileNo}</span>}
          </div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-xs text-muted">{t('proj.basePrice')}</dt><dd className="ltr-nums">{formatPkr(u.basePrice)}</dd></div>
            <div><dt className="text-xs text-muted">{t('proj.premiums')}</dt><dd className="ltr-nums">{formatPkr(u.premiumAmount)}</dd></div>
            <div><dt className="text-xs text-muted">{t('proj.listPrice')}</dt><dd className="ltr-nums font-semibold">{formatPkr(u.totalPrice)}</dd></div>
            {u.booking && <div><dt className="text-xs text-muted">{t('proj.agreedPrice')}</dt><dd className="ltr-nums font-semibold">{formatPkr(u.booking.agreedPrice)}</dd></div>}
            {u.holderId && <div className="col-span-2"><dt className="text-xs text-muted">{t('proj.holder')}</dt><dd>{refName(u.holderId)} <span className="ltr-nums text-muted">{refName(u.holderId, 'name') ? '' : (u.holderId as { mobileNumber?: string }).mobileNumber ?? ''}</span></dd></div>}
            {u.hold && u.status === 'HELD' && <div className="col-span-2"><dt className="text-xs text-muted">{t('proj.heldUntil')}</dt><dd>{formatDate(u.hold.until)}{refName(u.hold.clientId) ? ` · ${refName(u.hold.clientId)}` : ''}</dd></div>}
            {u.booking?.partnerId && <div className="col-span-2"><dt className="text-xs text-muted">{t('proj.partner')}</dt><dd>{refName(u.booking.partnerId, 'name')}</dd></div>}
            {u.allotment && <div><dt className="text-xs text-muted">{t('proj.allotment')}</dt><dd className="ltr-nums">{u.allotment.letterNo}</dd></div>}
            {u.possession && <div><dt className="text-xs text-muted">{t('proj.possession')}</dt><dd>{formatDate(u.possession.date)}</dd></div>}
          </dl>
          {u.plan && (
            <Card title={<span>{t('proj.paymentPlan')} · <span className="ltr-nums">{u.plan.planNo}</span></span>}>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div><p className="text-xs text-muted">{t('rental.paid')}</p><p className="ltr-nums font-semibold text-emerald-600">{formatPkr(u.plan.paidTotal)}</p></div>
                <div><p className="text-xs text-muted">{t('finance5b.outstanding')}</p><p className="ltr-nums font-semibold">{formatPkr(u.plan.outstanding)}</p></div>
                <div><p className="text-xs text-muted">{t('rental.overdue')}</p><p className={`ltr-nums font-semibold ${u.plan.overdueAmount ? 'text-red-600' : ''}`}>{formatPkr(u.plan.overdueAmount)}</p></div>
                <div><p className="text-xs text-muted">{t('rental.nextDue')}</p><p>{u.plan.nextDueDate ? formatDate(u.plan.nextDueDate) : '—'}</p></div>
              </div>
              <a className="mt-2 inline-block text-sm text-brand-600" href={`/installments/${u.plan._id}`}>{t('proj.openPlan')}</a>
            </Card>
          )}
          {u.partnerCommission && (
            <Card title={t('proj.partnerCommission')}>
              <p className="text-sm"><span className="ltr-nums font-semibold">{formatPkr(u.partnerCommission.amount)}</span> ({u.partnerCommission.pct}%) · <Badge color={u.partnerCommission.status === 'PAID' ? 'green' : u.partnerCommission.status === 'CANCELLED' ? 'gray' : 'amber'}>{t(`enums.payoutStatusPartner.${u.partnerCommission.status}`)}</Badge></p>
              {canPartners && u.partnerCommission.status === 'DUE' && <Button className="mt-2" size="sm" loading={run.isPending} onClick={() => run.mutate(() => unitApi.approvePayout(u._id))}>{t('proj.approvePayout')}</Button>}
              {canPartners && u.partnerCommission.status === 'APPROVED' && <Button className="mt-2" size="sm" onClick={() => setAction('pay')}>{t('proj.payPayout')}</Button>}
            </Card>
          )}
          {!!u.transfers.length && (
            <Card title={t('proj.transfers')}>
              <ul className="space-y-3 text-sm">{u.transfers.map((tr) => <TransferRow key={tr._id} unit={u} tr={tr} onDone={refresh} />)}</ul>
            </Card>
          )}
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {canBook && u.status === 'AVAILABLE' && <Button variant="secondary" onClick={() => setAction('hold')}>{t('proj.hold')}</Button>}
            {canBook && (u.status === 'AVAILABLE' || u.status === 'HELD') && <Button onClick={() => setAction('book')}>{t('proj.book')}</Button>}
            {canBook && u.status === 'HELD' && <Button variant="secondary" loading={run.isPending} onClick={() => run.mutate(() => unitApi.release(u._id))}>{t('proj.release')}</Button>}
            {canBook && u.status === 'BOOKED' && <Button variant="secondary" loading={run.isPending} onClick={() => run.mutate(() => unitApi.allot(u._id, {}))}>{t('proj.allot')}</Button>}
            {canBook && (u.status === 'BOOKED' || u.status === 'ALLOTTED') && <Button variant="secondary" loading={run.isPending} onClick={() => run.mutate(() => unitApi.possession(u._id, {}))}>{t('proj.handOver')}</Button>}
            {canBook && ['BOOKED', 'ALLOTTED', 'POSSESSION'].includes(u.status) && !u.transfers.some((x) => !['COMPLETED', 'REJECTED'].includes(x.status)) && <Button variant="secondary" onClick={() => setAction('transfer')}>{t('proj.transfer')}</Button>}
            {canManage && (u.status === 'BOOKED' || u.status === 'ALLOTTED') && <Button variant="danger" onClick={() => setAction('cancel')}>{t('proj.cancelBooking')}</Button>}
            {canManage && (u.status === 'AVAILABLE' || u.status === 'BLOCKED') && <Button variant="ghost" onClick={() => setAction('price')}>{t('proj.editUnit')}</Button>}
            {canManage && u.status === 'AVAILABLE' && <Button variant="ghost" loading={run.isPending} onClick={() => run.mutate(() => unitApi.update(u._id, { blocked: true }))}>{t('proj.block_')}</Button>}
            {canManage && u.status === 'BLOCKED' && <Button variant="ghost" loading={run.isPending} onClick={() => run.mutate(() => unitApi.update(u._id, { blocked: false }))}>{t('proj.unblock')}</Button>}
          </div>
          {!!u.history?.length && (
            <details>
              <summary className="cursor-pointer text-sm text-brand-600">{t('proj.history')}</summary>
              <ul className="mt-2 space-y-1 text-xs">{[...u.history].reverse().map((h) => <li key={h._id} className="flex gap-2"><span className="ltr-nums text-muted">{formatDate(h.at)}</span><span>{h.from ? `${t(`enums.unitStatus.${h.from}`)} → ` : ''}{t(`enums.unitStatus.${h.to}`)}</span>{h.note && <span className="text-muted">· {h.note}</span>}</li>)}</ul>
            </details>
          )}
        </div>
      )}
      {u && action === 'hold' && <HoldModal unit={u} onClose={() => setAction(null)} onDone={refresh} />}
      {u && action === 'book' && <BookModal unit={u} onClose={() => setAction(null)} onDone={refresh} />}
      {u && action === 'cancel' && <ReasonModal title={t('proj.cancelBooking')} onClose={() => setAction(null)} onSubmit={(reason) => run.mutateAsync(() => unitApi.cancel(u._id, reason))} />}
      {u && action === 'transfer' && <TransferModal unit={u} onClose={() => setAction(null)} onDone={refresh} />}
      {u && action === 'pay' && <PayoutModal unit={u} onClose={() => setAction(null)} onDone={refresh} />}
      {u && action === 'price' && <UnitEditModal unit={u} onClose={() => setAction(null)} onDone={refresh} />}
    </Drawer>
  );
}

function HoldModal({ unit, onClose, onDone }: { unit: ProjectUnit; onClose(): void; onDone(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const [clientId, setClientId] = useState('');
  const [hours, setHours] = useState(String(unit.project?.holdHours ?? 48));
  const [note, setNote] = useState('');
  const go = useMutation({ mutationFn: () => unitApi.hold(unit._id, { clientId: clientId || null, hours: num(hours), note: note || null }), onSuccess: () => { toast.success(t('proj.heldOk')); onDone(); onClose(); }, onError });
  return (
    <Modal open onClose={onClose} title={t('proj.hold')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} onClick={() => go.mutate()}>{t('proj.hold')}</Button></>}>
      <div className="space-y-3">
        <ClientPicker label={t('proj.forBuyer')} value={clientId} onChange={setClientId} />
        <Input label={t('proj.holdHours')} type="number" min={1} max={720} value={hours} onChange={(e) => setHours(e.target.value)} />
        <Textarea label={t('common.notes')} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="text-xs text-muted">{t('proj.holdHint')}</p>
      </div>
    </Modal>
  );
}

function BookModal({ unit, onClose, onDone }: { unit: ProjectUnit; onClose(): void; onDone(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const holdClient = unit.hold?.clientId && typeof unit.hold.clientId === 'object' ? unit.hold.clientId._id : (unit.hold?.clientId as string | undefined) ?? '';
  const [clientId, setClientId] = useState(holdClient);
  const [partnerId, setPartnerId] = useState('');
  const partners = useQuery({ queryKey: ['partners', 'pick'], queryFn: () => partnerApi.list({ status: 'ACTIVE', limit: 100 }), retry: false });
  const plans = unit.project?.paymentPlans ?? [];
  const [f, setF] = useState({ agreedPrice: String(unit.totalPrice), bookingAmount: String(Math.round(unit.totalPrice * 0.1)), paymentPlanId: plans[0]?._id ?? '', fileNo: unit.fileNo ?? '', startDate: new Date().toISOString().slice(0, 10), notes: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const plan = plans.find((p) => p._id === f.paymentPlanId);
  const preview = plan ? installmentPreview(Number(f.agreedPrice) || 0, plan.downPct, plan.possessionPct, plan.months, plan.everyMonths) : null;
  const go = useMutation({
    mutationFn: () => unitApi.book(unit._id, { clientId, partnerId: partnerId || null, agreedPrice: num(f.agreedPrice), bookingAmount: Number(f.bookingAmount), paymentPlanId: f.paymentPlanId || null, fileNo: f.fileNo || null, startDate: f.startDate, notes: f.notes || null }),
    onSuccess: () => { toast.success(t('proj.bookedOk')); onDone(); onClose(); },
    onError,
  });
  return (
    <Modal size="lg" open onClose={onClose} title={`${t('proj.book')} · ${unitLabel(unit)}`} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} disabled={!clientId || !f.bookingAmount} onClick={() => go.mutate()}>{t('proj.confirmBooking')}</Button></>}>
      <div className="space-y-3">
        <ClientPicker label={t('proj.buyer')} value={clientId} onChange={setClientId} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('proj.agreedPrice')} type="number" value={f.agreedPrice} onChange={set('agreedPrice')} hint={`${t('proj.listPrice')}: ${formatPkr(unit.totalPrice)}`} />
          <Input label={t('proj.bookingAmount')} type="number" required value={f.bookingAmount} onChange={set('bookingAmount')} />
          <Select label={t('proj.paymentPlan')} placeholder={t('proj.noPlan')} options={plans.map((p) => ({ value: p._id, label: p.name }))} value={f.paymentPlanId} onChange={set('paymentPlanId')} />
          <Input label={t('proj.startDate')} type="date" value={f.startDate} onChange={set('startDate')} />
          {partners.data && <Select label={t('proj.partner')} title={t('proj.partnerHint')} placeholder={t('proj.direct')} options={partners.data.items.map((p) => ({ value: p._id, label: `${p.name}${p.firmName ? ` (${p.firmName})` : ''}` }))} value={partnerId} onChange={(e) => setPartnerId(e.target.value)} />}
          <Input label={t('proj.fileNo')} hint={t('proj.fileNoHint')} value={f.fileNo} onChange={set('fileNo')} />
        </div>
        {preview && (
          <div className="rounded-lg bg-surface-2 p-3 text-sm">
            <p className="font-medium">{plan!.name}</p>
            <p className="ltr-nums text-muted">{t('proj.planPreview', { down: formatPkr(preview.down), count: preview.count, each: formatPkr(preview.installment), possession: formatPkr(preview.possession) })}</p>
          </div>
        )}
        <Textarea label={t('common.notes')} rows={2} value={f.notes} onChange={set('notes')} />
      </div>
    </Modal>
  );
}

function ReasonModal({ title, onClose, onSubmit }: { title: string; onClose(): void; onSubmit(reason: string): Promise<unknown> }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={title} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={async () => { setBusy(true); try { await onSubmit(reason); onClose(); } finally { setBusy(false); } }}>{t('common.confirm')}</Button></>}>
      <Textarea label={t('proj.reason')} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Modal>
  );
}

function TransferModal({ unit, onClose, onDone }: { unit: ProjectUnit; onClose(): void; onDone(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const [toClientId, setTo] = useState('');
  const [fee, setFee] = useState('');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const go = useMutation({ mutationFn: () => unitApi.transfer(unit._id, { toClientId, fee: num(fee), price: num(price) ?? null, notes: notes || null }), onSuccess: () => { toast.success(t('proj.transferStarted')); onDone(); onClose(); }, onError });
  return (
    <Modal open onClose={onClose} title={`${t('proj.transfer')} · ${unitLabel(unit)}`} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} disabled={!toClientId} onClick={() => go.mutate()}>{t('proj.startTransfer')}</Button></>}>
      <div className="space-y-3">
        <p className="text-sm">{t('proj.currentHolder')}: <b>{refName(unit.holderId)}</b></p>
        <ClientPicker label={t('proj.newHolder')} value={toClientId} onChange={setTo} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('proj.transferFee')} type="number" value={fee} onChange={(e) => setFee(e.target.value)} />
          <Input label={t('proj.salePrice')} hint={t('proj.salePriceHint')} type="number" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <Textarea label={t('common.notes')} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <p className="text-xs text-muted">{t('proj.transferHint')}</p>
      </div>
    </Modal>
  );
}

function TransferRow({ unit, tr, onDone }: { unit: ProjectUnit; tr: ProjectUnit['transfers'][number]; onDone(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.PROJECTS_MANAGE);
  const canBook = useCan(PERMISSIONS.UNITS_BOOK);
  const open = !['COMPLETED', 'REJECTED'].includes(tr.status);
  const save = useMutation({ mutationFn: (body: Record<string, unknown>) => unitApi.updateTransfer(unit._id, tr._id, body), onSuccess: onDone, onError });
  const complete = useMutation({ mutationFn: () => unitApi.completeTransfer(unit._id, tr._id), onSuccess: () => { toast.success(t('proj.transferDone')); onDone(); }, onError });
  const docs = tr.documentsChecked;
  return (
    <li className="rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="ltr-nums font-semibold">{tr.transferNo}</span>
        <span>{refName(tr.fromClientId)} → {refName(tr.toClientId)}</span>
        <Badge color={tr.status === 'COMPLETED' ? 'green' : tr.status === 'REJECTED' ? 'red' : tr.status === 'APPROVED' ? 'blue' : 'amber'}>{t(`enums.transferStatus.${tr.status}`)}</Badge>
        {!!tr.fee && <span className="ltr-nums text-xs text-muted">{t('proj.transferFee')}: {formatPkr(tr.fee)}</span>}
      </div>
      {open && canBook && (
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {(['cnic', 'biometric', 'affidavit', 'originalFile'] as const).map((k) => <Checkbox key={k} label={t(`proj.doc.${k}`)} checked={docs[k]} disabled={save.isPending} onChange={(v) => save.mutate({ documentsChecked: { [k]: v } })} />)}
          <Checkbox label={t('proj.ndc')} checked={tr.ndcIssued} disabled={save.isPending} onChange={(v) => save.mutate({ ndcIssued: v })} />
        </div>
      )}
      {open && canBook && (
        <div className="mt-2 flex flex-wrap gap-2">
          {tr.status !== 'APPROVED' && <Button size="sm" disabled={!tr.ndcIssued || !Object.values(docs).every(Boolean)} loading={save.isPending} onClick={() => save.mutate({ status: 'APPROVED' })}>{t('proj.approveTransfer')}</Button>}
          {tr.status === 'APPROVED' && canManage && <Button size="sm" loading={complete.isPending} onClick={() => complete.mutate()}>{t('proj.completeTransfer')}</Button>}
          <Button size="sm" variant="ghost" onClick={() => save.mutate({ status: 'REJECTED' })}>{t('proj.rejectTransfer')}</Button>
        </div>
      )}
    </li>
  );
}

function PayoutModal({ unit, onClose, onDone }: { unit: ProjectUnit; onClose(): void; onDone(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const methods = useEnumOptions('paymentMethod', PAYMENT_METHODS);
  const [method, setMethod] = useState('BANK_TRANSFER');
  const [reference, setReference] = useState('');
  const go = useMutation({ mutationFn: () => unitApi.payPayout(unit._id, { method, reference: reference || undefined }), onSuccess: () => { toast.success(t('proj.paidOk')); onDone(); onClose(); }, onError });
  return (
    <Modal open onClose={onClose} title={t('proj.payPayout')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} onClick={() => go.mutate()}>{t('proj.pay', { amount: formatPkr(unit.partnerCommission?.amount ?? 0) })}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={t('finance.method')} options={methods} value={method} onChange={(e) => setMethod(e.target.value)} />
        <Input label={t('finance.reference')} value={reference} onChange={(e) => setReference(e.target.value)} />
      </div>
      <p className="mt-2 text-xs text-muted">{t('proj.payHint')}</p>
    </Modal>
  );
}

function UnitEditModal({ unit, onClose, onDone }: { unit: ProjectUnit; onClose(): void; onDone(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const types = unit.project?.unitTypes ?? [];
  const premiums = unit.project?.premiums ?? [];
  const [f, setF] = useState({ unitNo: unit.unitNo, block: unit.block ?? '', floor: unit.floor ?? '', unitTypeId: unit.unitTypeId ?? '', priceOverride: unit.priceOverride ? String(unit.priceOverride) : '', notes: unit.notes ?? '' });
  const [pIds, setPIds] = useState<string[]>(unit.premiumIds ?? []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = useMutation({ mutationFn: () => unitApi.update(unit._id, { unitNo: f.unitNo, block: f.block || null, floor: f.floor || null, unitTypeId: f.unitTypeId || null, priceOverride: num(f.priceOverride) ?? null, premiumIds: pIds, notes: f.notes || null }), onSuccess: () => { onDone(); onClose(); }, onError });
  return (
    <Modal open onClose={onClose} title={t('proj.editUnit')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} onClick={() => go.mutate()}>{t('common.save')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('proj.unitNo')} value={f.unitNo} onChange={set('unitNo')} />
        <Input label={t('proj.block')} value={f.block} onChange={set('block')} />
        <Input label={t('proj.floor')} value={f.floor} onChange={set('floor')} />
        <Select label={t('proj.unitType')} placeholder="—" options={types.map((u) => ({ value: u._id, label: u.name }))} value={f.unitTypeId} onChange={set('unitTypeId')} />
        <Input label={t('proj.priceOverride')} hint={t('proj.priceOverrideHint')} type="number" value={f.priceOverride} onChange={set('priceOverride')} wrapperClassName="sm:col-span-2" />
        {!!premiums.length && <div className="flex flex-wrap gap-3 sm:col-span-2">{premiums.map((p) => <Checkbox key={p._id} label={p.name} checked={pIds.includes(p._id)} onChange={(v) => setPIds((x) => (v ? [...x, p._id] : x.filter((y) => y !== p._id)))} />)}</div>}
        <Textarea label={t('common.notes')} rows={2} value={f.notes} onChange={set('notes')} wrapperClassName="sm:col-span-2" />
      </div>
    </Modal>
  );
}

/* ───────────── Price list ───────────── */

function PriceList({ project }: { project: Project }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.PROJECTS_MANAGE);
  const categories = useEnumOptions('unitCategory', UNIT_CATEGORIES);
  const units = useEnumOptions('sizeUnit', SIZE_UNITS);
  const kinds = useEnumOptions('premiumKind', PREMIUM_KINDS);
  const [types, setTypes] = useState(project.unitTypes.map((x) => ({ ...x, size: String(x.size), basePrice: String(x.basePrice), bedrooms: x.bedrooms != null ? String(x.bedrooms) : '' })));
  const [prem, setPrem] = useState(project.premiums.map((x) => ({ ...x, value: String(x.value) })));
  const [plans, setPlans] = useState(project.paymentPlans.map((x) => ({ ...x, downPct: String(x.downPct), possessionPct: String(x.possessionPct), months: String(x.months), everyMonths: String(x.everyMonths) })));
  const [reprice, setReprice] = useState(false);
  const save = useMutation({
    mutationFn: () => projectApi.priceList(project._id, {
      unitTypes: types.map((x) => ({ ...(x._id ? { _id: x._id } : {}), name: x.name, category: x.category, size: Number(x.size) || 0, sizeUnit: x.sizeUnit, bedrooms: num(x.bedrooms) ?? null, basePrice: Number(x.basePrice) || 0 })),
      premiums: prem.map((x) => ({ ...(x._id ? { _id: x._id } : {}), name: x.name, kind: x.kind, value: Number(x.value) || 0 })),
      paymentPlans: plans.map((x) => ({ ...(x._id ? { _id: x._id } : {}), name: x.name, downPct: Number(x.downPct) || 0, possessionPct: Number(x.possessionPct) || 0, months: Number(x.months) || 1, everyMonths: Number(x.everyMonths) || 1 })),
      repriceAvailable: reprice,
    }),
    onSuccess: (r) => { toast.success(reprice ? t('proj.repriced', { n: r.repriced }) : t('common.saved')); void qc.invalidateQueries({ queryKey: ['project', project._id] }); void qc.invalidateQueries({ queryKey: ['units', project._id] }); },
    onError,
  });
  const row = 'grid items-end gap-2';
  return (
    <div className="space-y-4">
      <Card title={t('proj.unitTypes')} actions={canManage && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setTypes((x) => [...x, { _id: '', name: '', category: 'PLOT', size: '', sizeUnit: 'MARLA', basePrice: '', bedrooms: '' } as never])}>{t('common.add')}</Button>}>
        {!types.length && <p className="text-sm text-muted">{t('proj.noTypes')}</p>}
        <div className="space-y-2">
          {types.map((x, i) => (
            <div key={i} className={`${row} sm:grid-cols-[2fr_1.2fr_1fr_1fr_0.8fr_1.4fr_auto]`}>
              <Input label={i === 0 ? t('proj.typeName') : undefined} placeholder="5 Marla" value={x.name} onChange={(e) => setTypes((a) => a.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
              <Select label={i === 0 ? t('proj.category') : undefined} options={categories} value={x.category} onChange={(e) => setTypes((a) => a.map((y, j) => (j === i ? { ...y, category: e.target.value as never } : y)))} />
              <Input label={i === 0 ? t('proj.size') : undefined} type="number" value={x.size} onChange={(e) => setTypes((a) => a.map((y, j) => (j === i ? { ...y, size: e.target.value } : y)))} />
              <Select label={i === 0 ? t('proj.sizeUnit') : undefined} options={units} value={x.sizeUnit} onChange={(e) => setTypes((a) => a.map((y, j) => (j === i ? { ...y, sizeUnit: e.target.value as never } : y)))} />
              <Input label={i === 0 ? t('proj.beds') : undefined} type="number" value={x.bedrooms} onChange={(e) => setTypes((a) => a.map((y, j) => (j === i ? { ...y, bedrooms: e.target.value } : y)))} />
              <Input label={i === 0 ? t('proj.basePrice') : undefined} type="number" value={x.basePrice} onChange={(e) => setTypes((a) => a.map((y, j) => (j === i ? { ...y, basePrice: e.target.value } : y)))} />
              {canManage && <Button variant="ghost" aria-label={t('common.delete')} icon={<Trash2 className="h-4 w-4" />} onClick={() => setTypes((a) => a.filter((_, j) => j !== i))} />}
            </div>
          ))}
        </div>
      </Card>
      <Card title={t('proj.premiums')} actions={canManage && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setPrem((x) => [...x, { _id: '', name: '', kind: 'PERCENT', value: '' } as never])}>{t('common.add')}</Button>}>
        <p className="mb-2 text-xs text-muted">{t('proj.premiumsHint')}</p>
        <div className="space-y-2">
          {prem.map((x, i) => (
            <div key={i} className={`${row} sm:grid-cols-[2fr_1fr_1fr_auto]`}>
              <Input placeholder={t('proj.premiumName')} value={x.name} onChange={(e) => setPrem((a) => a.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
              <Select options={kinds} value={x.kind} onChange={(e) => setPrem((a) => a.map((y, j) => (j === i ? { ...y, kind: e.target.value as never } : y)))} />
              <Input type="number" value={x.value} onChange={(e) => setPrem((a) => a.map((y, j) => (j === i ? { ...y, value: e.target.value } : y)))} />
              {canManage && <Button variant="ghost" aria-label={t('common.delete')} icon={<Trash2 className="h-4 w-4" />} onClick={() => setPrem((a) => a.filter((_, j) => j !== i))} />}
            </div>
          ))}
        </div>
      </Card>
      <Card title={t('proj.paymentPlans')} actions={canManage && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setPlans((x) => [...x, { _id: '', name: '', downPct: '20', possessionPct: '10', months: '36', everyMonths: '3' } as never])}>{t('common.add')}</Button>}>
        <div className="space-y-2">
          {plans.map((x, i) => (
            <div key={i} className={`${row} sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]`}>
              <Input label={i === 0 ? t('proj.planName') : undefined} value={x.name} onChange={(e) => setPlans((a) => a.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
              <Input label={i === 0 ? t('proj.downPct') : undefined} type="number" value={x.downPct} onChange={(e) => setPlans((a) => a.map((y, j) => (j === i ? { ...y, downPct: e.target.value } : y)))} />
              <Input label={i === 0 ? t('proj.possessionPct') : undefined} type="number" value={x.possessionPct} onChange={(e) => setPlans((a) => a.map((y, j) => (j === i ? { ...y, possessionPct: e.target.value } : y)))} />
              <Input label={i === 0 ? t('proj.months') : undefined} type="number" value={x.months} onChange={(e) => setPlans((a) => a.map((y, j) => (j === i ? { ...y, months: e.target.value } : y)))} />
              <Input label={i === 0 ? t('proj.everyMonths') : undefined} type="number" value={x.everyMonths} onChange={(e) => setPlans((a) => a.map((y, j) => (j === i ? { ...y, everyMonths: e.target.value } : y)))} />
              {canManage && <Button variant="ghost" aria-label={t('common.delete')} icon={<Trash2 className="h-4 w-4" />} onClick={() => setPlans((a) => a.filter((_, j) => j !== i))} />}
            </div>
          ))}
        </div>
      </Card>
      {canManage && (
        <div className="flex flex-wrap items-center gap-3">
          <Checkbox label={t('proj.repriceAvailable')} checked={reprice} onChange={setReprice} />
          <Button loading={save.isPending} onClick={() => save.mutate()}>{t('proj.savePrices')}</Button>
        </div>
      )}
    </div>
  );
}

/* ───────────── Approvals ───────────── */

function Approvals({ project }: { project: Project }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.PROJECTS_MANAGE);
  const [edit, setEdit] = useState<Project['approvals'][number] | 'new' | null>(null);
  const remove = useMutation({ mutationFn: (aid: string) => projectApi.removeApproval(project._id, aid), onSuccess: () => void qc.invalidateQueries({ queryKey: ['project', project._id] }), onError });
  return (
    <div className="space-y-3">
      <Card bodyClassName="flex flex-wrap items-center gap-3"><StandingBadge standing={project.standing} /><p className="text-sm text-muted">{t(`proj.standingHint.${project.standing ?? 'PENDING'}`)}</p>{canManage && <Button className="ms-auto" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit('new')}>{t('proj.addApproval')}</Button>}</Card>
      {!project.approvals.length ? <EmptyState title={t('proj.noApprovals')} hint={t('proj.noApprovalsHint')} icon={<ShieldAlert className="h-6 w-6" />} /> : (
        <Card bodyClassName="!p-0">
          <ul className="divide-y divide-line">
            {project.approvals.map((a) => (
              <li key={a._id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="font-semibold">{t(`enums.approvalAuthority.${a.authority}`)}</span>
                <span>{t(`enums.approvalType.${a.type}`)}</span>
                {a.referenceNo && <span className="ltr-nums text-muted">{a.referenceNo}</span>}
                <Badge color={a.status === 'APPROVED' ? 'green' : a.status === 'REJECTED' || a.status === 'EXPIRED' ? 'red' : 'amber'}>{t(`enums.approvalStatus.${a.status}`)}</Badge>
                {a.expiresAt && <span className="text-xs text-muted">{t('proj.expires')}: {formatDate(a.expiresAt)}</span>}
                {canManage && <span className="ms-auto flex gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(a)}>{t('common.edit')}</Button><Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} aria-label={t('common.delete')} onClick={() => remove.mutate(a._id)} /></span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="text-xs text-muted">{t('proj.approvalDisclaimer')}</p>
      {edit && <ApprovalModal project={project} approval={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ApprovalModal({ project, approval, onClose }: { project: Project; approval?: Project['approvals'][number]; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const authorities = useEnumOptions('approvalAuthority', APPROVAL_AUTHORITIES);
  const types = useEnumOptions('approvalType', APPROVAL_TYPES);
  const statuses = useEnumOptions('approvalStatus', PROJECT_APPROVAL_STATUSES);
  const [f, setF] = useState({ authority: approval?.authority ?? 'LDA', type: approval?.type ?? 'NOC', status: approval?.status ?? 'APPLIED', referenceNo: approval?.referenceNo ?? '', issuedAt: day(approval?.issuedAt), expiresAt: day(approval?.expiresAt), notes: approval?.notes ?? '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = useMutation({
    mutationFn: () => projectApi.saveApproval(project._id, { ...(approval ? { _id: approval._id } : {}), authority: f.authority, type: f.type, status: f.status, referenceNo: f.referenceNo || null, issuedAt: f.issuedAt || null, expiresAt: f.expiresAt || null, notes: f.notes || null }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['project', project._id] }); onClose(); },
    onError,
  });
  return (
    <Modal open onClose={onClose} title={approval ? t('proj.editApproval') : t('proj.addApproval')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} onClick={() => go.mutate()}>{t('common.save')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={t('proj.authority')} options={authorities} value={f.authority} onChange={set('authority')} />
        <Select label={t('proj.approvalType')} options={types} value={f.type} onChange={set('type')} />
        <Select label={t('common.status')} options={statuses} value={f.status} onChange={set('status')} />
        <Input label={t('proj.referenceNo')} value={f.referenceNo} onChange={set('referenceNo')} />
        <Input label={t('proj.issued')} type="date" value={f.issuedAt} onChange={set('issuedAt')} />
        <Input label={t('proj.expires')} type="date" value={f.expiresAt} onChange={set('expiresAt')} />
        <Textarea label={t('common.notes')} rows={2} value={f.notes} onChange={set('notes')} wrapperClassName="sm:col-span-2" />
      </div>
      <p className="mt-2 text-xs text-muted">{t('proj.uploadHint')}</p>
    </Modal>
  );
}

/* ───────────── Construction progress ───────────── */

function ProgressTab({ project }: { project: Project }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const canManage = useCan(PERMISSIONS.PROJECTS_MANAGE);
  const [title, setTitle] = useState('');
  const [post, setPost] = useState<string | null>(null);
  const add = useMutation({ mutationFn: () => projectApi.saveMilestone(project._id, { title }), onSuccess: () => { setTitle(''); void qc.invalidateQueries({ queryKey: ['project', project._id] }); }, onError });
  const toggle = useMutation({ mutationFn: (m: Project['milestones'][number]) => projectApi.saveMilestone(project._id, { _id: m._id, title: m.title, shared: !m.shared }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['project', project._id] }), onError });
  return (
    <div className="space-y-3">
      {canManage && (
        <Card bodyClassName="flex flex-wrap items-end gap-2 !p-3">
          <Input wrapperClassName="min-w-[14rem] flex-1" label={t('proj.newMilestone')} placeholder={t('proj.milestonePlaceholder')} value={title} onChange={(e) => setTitle(e.target.value)} />
          <Button loading={add.isPending} disabled={title.trim().length < 2} onClick={() => add.mutate()}>{t('common.add')}</Button>
        </Card>
      )}
      {!project.milestones.length ? <EmptyState title={t('proj.noMilestones')} hint={t('proj.noMilestonesHint')} icon={<HardHat className="h-6 w-6" />} /> : project.milestones.map((m) => (
        <Card key={m._id} title={<span className="flex items-center gap-2">{m.progressPct >= 100 && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}{m.title}</span>} actions={canManage && <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => toggle.mutate(m)}>{m.shared ? t('proj.sharedWithBuyers') : t('proj.internal')}</Button><Button size="sm" onClick={() => setPost(m._id)}>{t('proj.postUpdate')}</Button></div>}>
          <div className="flex items-center gap-3"><Progress pct={m.progressPct} /><span className="ltr-nums text-sm font-semibold">{m.progressPct}%</span></div>
          {!!m.updates.length && (
            <ul className="mt-3 space-y-2 text-sm">
              {m.updates.slice(0, 5).map((u) => (
                <li key={u._id} className="rounded-lg bg-surface-2 p-2">
                  <p><span className="ltr-nums text-xs text-muted">{formatDate(u.date)} · {u.progressPct}%</span> — {u.note}</p>
                  {!!u.photoUrls.length && <div className="mt-1 flex flex-wrap gap-1">{u.photoUrls.map((src) => <a key={src} href={src} target="_blank" rel="noreferrer"><img src={src} alt="" className="h-14 w-20 rounded object-cover" /></a>)}</div>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
      {post && <ProgressModal project={project} milestoneId={post} onClose={() => setPost(null)} />}
    </div>
  );
}

function ProgressModal({ project, milestoneId, onClose }: { project: Project; milestoneId: string; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onError = useOnError();
  const m = project.milestones.find((x) => x._id === milestoneId)!;
  const [pct, setPct] = useState(String(m.progressPct));
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState('');
  const go = useMutation({ mutationFn: () => projectApi.progress(project._id, milestoneId, { note, progressPct: Number(pct), photoUrls: photos.split(/\s+/).map((s) => s.trim()).filter(Boolean) }), onSuccess: () => { toast.success(t('proj.posted')); void qc.invalidateQueries({ queryKey: ['project', project._id] }); onClose(); }, onError });
  return (
    <Modal open onClose={onClose} title={`${t('proj.postUpdate')} · ${m.title}`} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} disabled={note.trim().length < 2} onClick={() => go.mutate()}>{t('proj.post')}</Button></>}>
      <div className="space-y-3">
        <Input label={t('proj.progressPct')} type="number" min={0} max={100} value={pct} onChange={(e) => setPct(e.target.value)} />
        <Textarea label={t('proj.whatHappened')} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        <Textarea label={t('proj.photoLinks')} placeholder={t('proj.photoLinksHint')} rows={2} value={photos} onChange={(e) => setPhotos(e.target.value)} />
        {m.shared && <p className="text-xs text-muted">{t('proj.buyersSee')}</p>}
      </div>
    </Modal>
  );
}

/* ───────────── File register & report ───────────── */

function FileRegister({ project }: { project: Project }) {
  const { t } = useTranslation();
  const [fileNo, setFileNo] = useState('');
  const look = useMutation({ mutationFn: () => projectApi.file(project._id, fileNo.trim()) });
  const r = look.data;
  return (
    <div className="space-y-3">
      <Card bodyClassName="flex flex-wrap items-end gap-2 !p-3">
        <Input wrapperClassName="min-w-[14rem] flex-1" label={t('proj.fileNo')} placeholder={`${project.code}-00001`} value={fileNo} onChange={(e) => setFileNo(e.target.value)} />
        <Button loading={look.isPending} disabled={!fileNo.trim()} onClick={() => look.mutate()}>{t('proj.verifyFile')}</Button>
      </Card>
      <p className="text-xs text-muted">{t('proj.fileHint')}</p>
      {look.isError && <EmptyState title={t('proj.fileNotFound')} icon={<FileSearch className="h-6 w-6" />} />}
      {r && (
        <Card title={<span className="ltr-nums">{fileNo} · {r.unitNo}</span>} actions={<Badge color={UNIT_COLOR[r.status]}>{t(`enums.unitStatus.${r.status}`)}</Badge>}>
          <p className="text-sm">{t('proj.currentHolder')}: <b>{refName(r.holder)}</b>{r.bookedAt ? ` · ${t('proj.bookedOn')} ${formatDate(r.bookedAt)}` : ''}</p>
          {r.transfers.length ? <ul className="mt-2 space-y-1 text-sm">{r.transfers.map((tr) => <li key={tr._id} className="flex flex-wrap gap-2"><span className="ltr-nums">{tr.transferNo}</span><span>{refName(tr.fromClientId)} → {refName(tr.toClientId)}</span><Badge color={tr.status === 'COMPLETED' ? 'green' : 'amber'}>{t(`enums.transferStatus.${tr.status}`)}</Badge>{tr.completedAt && <span className="text-xs text-muted">{formatDate(tr.completedAt)}</span>}</li>)}</ul> : <p className="mt-2 text-sm text-muted">{t('proj.noTransfers')}</p>}
        </Card>
      )}
    </div>
  );
}

function ReportTab({ project }: { project: Project }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['project-report', project._id], queryFn: () => projectApi.report(project._id) });
  if (q.isLoading) return <PageLoader />;
  if (!q.data) return <ErrorState onRetry={() => void q.refetch()} />;
  const r = q.data;
  return (
    <div className="space-y-4">
      <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile tone="brand" label={t('proj.receivable')} value={formatPkr(r.collections.total)} />
        <MetricTile tone="good" label={t('proj.collected')} value={formatPkr(r.collections.paid)} />
        <MetricTile label={t('finance5b.outstanding')} value={formatPkr(r.collections.outstanding)} />
        <MetricTile tone="bad" label={t('rental.overdue')} value={formatPkr(r.collections.overdue)} />
      </div>
      <Card title={t('proj.byType')} bodyClassName="!p-0">
        <table className="w-full text-sm"><thead className="bg-surface-2 text-xs text-muted"><tr><th className="px-4 py-2 text-start">{t('proj.unitType')}</th><th className="px-4 py-2 text-end">{t('proj.units')}</th><th className="px-4 py-2 text-end">{t('proj.sold')}</th><th className="px-4 py-2 text-end">{t('proj.available')}</th><th className="px-4 py-2 text-end">{t('proj.soldValue')}</th></tr></thead>
          <tbody className="divide-y divide-line">{r.byType.map((x) => <tr key={String(x._id)}><td className="px-4 py-2">{x.name}</td><td className="ltr-nums px-4 py-2 text-end">{x.total}</td><td className="ltr-nums px-4 py-2 text-end">{x.sold}</td><td className="ltr-nums px-4 py-2 text-end">{x.available}</td><td className="ltr-nums px-4 py-2 text-end">{formatPkr(x.soldValue)}</td></tr>)}</tbody></table>
      </Card>
      <Card title={t('proj.byMonth')}>
        {!r.byMonth.length ? <p className="text-sm text-muted">{t('proj.noSales')}</p> : (
          <div className="flex h-40 items-end gap-2">
            {r.byMonth.map((m) => {
              const max = Math.max(...r.byMonth.map((x) => x.units));
              return <div key={m._id} className="flex flex-1 flex-col items-center gap-1" title={`${m._id}: ${m.units} · ${formatPkr(m.value)}`}><span className="ltr-nums text-xs">{m.units}</span><div className="w-full rounded-t bg-brand-500" style={{ height: `${(m.units / max) * 100}%`, minHeight: 4 }} /><span className="ltr-nums text-2xs text-muted">{m._id.slice(2)}</span></div>;
            })}
          </div>
        )}
      </Card>
      <Card title={t('proj.byPartner')} bodyClassName="!p-0">
        {!r.byPartner.length ? <p className="p-4 text-sm text-muted">{t('proj.noPartnerSales')}</p> : (
          <table className="w-full text-sm"><thead className="bg-surface-2 text-xs text-muted"><tr><th className="px-4 py-2 text-start">{t('proj.partner')}</th><th className="px-4 py-2 text-end">{t('proj.units')}</th><th className="px-4 py-2 text-end">{t('proj.soldValue')}</th><th className="px-4 py-2 text-end">{t('proj.commission')}</th><th className="px-4 py-2 text-end">{t('proj.paid')}</th></tr></thead>
            <tbody className="divide-y divide-line">{r.byPartner.map((x) => <tr key={x._id}><td className="px-4 py-2">{x.partner?.name ?? '—'}</td><td className="ltr-nums px-4 py-2 text-end">{x.units}</td><td className="ltr-nums px-4 py-2 text-end">{formatPkr(x.value)}</td><td className="ltr-nums px-4 py-2 text-end">{formatPkr(x.commission)}</td><td className="ltr-nums px-4 py-2 text-end">{formatPkr(x.paid)}</td></tr>)}</tbody></table>
        )}
      </Card>
    </div>
  );
}
