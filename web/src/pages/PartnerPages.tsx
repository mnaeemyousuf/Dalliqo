import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Handshake, Link2, MessageCircle, Plus, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { PARTNER_STATUSES, PERMISSIONS, whatsappLink } from '@recrm/shared';
import { partnerApi, projectApi, refName, type Partner } from '@/api/stakeholders';
import { Badge, Button, Card, Checkbox, DataTable, Drawer, EmptyState, ErrorState, Input, MetricTile, Modal, PageHeader, PageLoader, Select, Textarea, type Column } from '@/components/ui';
import { formatDate, formatPkr } from '@/lib/format';
import { useDebounce, useEnumOptions, useOnError, useOpenOnNew, useUrlState } from '@/lib/hooks';
import { useCan } from '@/store/auth';
import { toast } from '@/store/toast';
import { UNIT_COLOR } from './ProjectPages';

const LEAD_COLOR = { REGISTERED: 'blue', VISITED: 'purple', BOOKED: 'green', EXPIRED: 'gray', REJECTED: 'red' } as const;

export function PartnersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [filters, setFilters] = useUrlState({ q: '', status: '', page: '1' });
  const [open, setOpen] = useState(false);
  useOpenOnNew(() => setOpen(true));
  const q = useDebounce(filters.q, 300);
  const page = Number(filters.page);
  const list = useQuery({ queryKey: ['partners', { ...filters, q }], queryFn: () => partnerApi.list({ ...filters, q, page, limit: 20 }), placeholderData: (p) => p });
  const statuses = useEnumOptions('partnerStatus', PARTNER_STATUSES);
  const columns: Column<Partner>[] = [
    { key: 'no', header: '#', render: (p) => <span className="ltr-nums font-bold text-brand-600">{p.partnerNo}</span> },
    { key: 'name', header: t('common.name'), render: (p) => <div><p className="font-medium">{p.name}</p>{p.firmName && <p className="text-xs text-muted">{p.firmName}</p>}</div> },
    { key: 'mobile', header: t('common.mobile'), render: (p) => <span className="ltr-nums">{p.mobileNumber}</span> },
    { key: 'leads', header: t('partner.activeLeads'), render: (p) => <span className="ltr-nums">{p.activeLeads ?? 0}</span> },
    { key: 'units', header: t('partner.bookings'), render: (p) => <span className="ltr-nums">{p.stats?.units ?? 0}</span> },
    { key: 'value', header: t('partner.salesValue'), render: (p) => <span className="ltr-nums">{formatPkr(p.stats?.value ?? 0)}</span> },
    { key: 'due', header: t('partner.due'), render: (p) => (p.stats?.due ? <span className="ltr-nums font-semibold text-amber-600">{formatPkr(p.stats.due)}</span> : <span className="text-subtle">—</span>) },
    { key: 'status', header: t('common.status'), render: (p) => <Badge color={p.status === 'ACTIVE' ? 'green' : 'red'}>{t(`enums.partnerStatus.${p.status}`)}</Badge> },
  ];
  return (
    <div>
      <PageHeader title={t('partner.title')} subtitle={t('partner.subtitle')} actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t('partner.add')}</Button>} />
      <Card className="mb-4" bodyClassName="flex flex-wrap gap-2 !p-3">
        <Input wrapperClassName="min-w-[14rem] flex-1" placeholder={t('partner.search')} value={filters.q} onChange={(e) => setFilters({ q: e.target.value, page: '1' })} />
        <Select wrapperClassName="w-44" placeholder={`${t('common.status')}: ${t('common.all')}`} options={statuses} value={filters.status} onChange={(e) => setFilters({ status: e.target.value, page: '1' })} />
      </Card>
      <Card bodyClassName="!p-0">
        <DataTable columns={columns} query={list} page={page} onPage={(p) => setFilters({ page: String(p) })} onRowClick={(p) => navigate(`/partners/${p._id}`)} empty={<EmptyState title={t('partner.empty')} hint={t('partner.emptyHint')} icon={<Handshake className="h-6 w-6" />} action={<Button onClick={() => setOpen(true)}>{t('partner.add')}</Button>} />} />
      </Card>
      {open && <PartnerFormDrawer onClose={() => setOpen(false)} />}
    </div>
  );
}

function PartnerFormDrawer({ partner, onClose }: { partner?: Partner; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const onError = useOnError();
  const statuses = useEnumOptions('partnerStatus', PARTNER_STATUSES);
  const projects = useQuery({ queryKey: ['projects', 'pick'], queryFn: () => projectApi.list({ limit: 100 }) });
  const p = partner;
  const [f, setF] = useState({ name: p?.name ?? '', firmName: p?.firmName ?? '', mobileNumber: p?.mobileNumber ?? '', email: p?.email ?? '', city: p?.city ?? '', registrationNo: p?.registrationNo ?? '', status: p?.status ?? 'ACTIVE', commissionPct: p?.commissionPct != null ? String(p.commissionPct) : '', notes: p?.notes ?? '' });
  const [projectIds, setProjectIds] = useState<string[]>((p?.projectIds ?? []).map((x) => (typeof x === 'string' ? x : x._id)));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, firmName: f.firmName || null, email: f.email || null, city: f.city || null, registrationNo: f.registrationNo || null, notes: f.notes || null, commissionPct: f.commissionPct === '' ? null : Number(f.commissionPct), projectIds };
      return p ? partnerApi.update(p._id, body) : partnerApi.create(body);
    },
    onSuccess: (r) => { toast.success(t('common.saved')); void qc.invalidateQueries({ queryKey: ['partners'] }); void qc.invalidateQueries({ queryKey: ['partner'] }); onClose(); if (!p) navigate(`/partners/${r._id}`); },
    onError,
  });
  return (
    <Drawer open onClose={onClose} title={p ? t('partner.edit') : t('partner.add')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={save.isPending} disabled={f.name.trim().length < 2 || !f.mobileNumber} onClick={() => save.mutate()}>{t('common.save')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('common.name')} required value={f.name} onChange={set('name')} />
        <Input label={t('partner.firm')} value={f.firmName} onChange={set('firmName')} />
        <Input label={t('common.mobile')} required inputMode="tel" value={f.mobileNumber} onChange={set('mobileNumber')} />
        <Input label={t('common.email')} type="email" value={f.email} onChange={set('email')} />
        <Input label={t('proj.city')} value={f.city} onChange={set('city')} />
        <Input label={t('partner.registration')} value={f.registrationNo} onChange={set('registrationNo')} />
        <Input label={t('partner.commissionPct')} hint={t('partner.commissionHint')} type="number" step="0.1" value={f.commissionPct} onChange={set('commissionPct')} />
        <Select label={t('common.status')} options={statuses} value={f.status} onChange={set('status')} />
        <div className="sm:col-span-2">
          <p className="mb-1 text-sm font-medium">{t('partner.projects')}</p>
          <p className="mb-2 text-xs text-muted">{t('partner.projectsHint')}</p>
          <div className="flex flex-wrap gap-3">{(projects.data?.items ?? []).map((x) => <Checkbox key={x._id} label={x.name} checked={projectIds.includes(x._id)} onChange={(v) => setProjectIds((a) => (v ? [...a, x._id] : a.filter((y) => y !== x._id)))} />)}</div>
        </div>
        <Textarea label={t('common.notes')} rows={2} value={f.notes} onChange={set('notes')} wrapperClassName="sm:col-span-2" />
      </div>
    </Drawer>
  );
}

export function PartnerDetailPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const onError = useOnError();
  const canBook = useCan(PERMISSIONS.UNITS_BOOK);
  const [edit, setEdit] = useState(false);
  const [reg, setReg] = useState(false);
  const [portalUrl, setPortalUrl] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['partner', id], queryFn: () => partnerApi.get(id) });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['partner', id] });
  const portal = useMutation({ mutationFn: () => partnerApi.portal(id), onSuccess: (r) => { setPortalUrl(r.url); refresh(); }, onError });
  const revoke = useMutation({ mutationFn: () => partnerApi.revokePortal(id), onSuccess: () => { toast.success(t('partner.portalRevoked')); setPortalUrl(null); refresh(); }, onError });
  const lead = useMutation({ mutationFn: (x: { id: string; status: 'VISITED' | 'REJECTED' }) => partnerApi.updateLead(x.id, { status: x.status }), onSuccess: refresh, onError });
  const del = useMutation({ mutationFn: () => partnerApi.remove(id), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['partners'] }); navigate('/partners'); }, onError });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => void q.refetch()} />;
  const p = q.data;
  const sold = (p.units ?? []).filter((u) => ['BOOKED', 'ALLOTTED', 'POSSESSION'].includes(u.status));
  const due = (p.units ?? []).filter((u) => u.partnerCommission && ['DUE', 'APPROVED'].includes(u.partnerCommission.status)).reduce((s, u) => s + (u.partnerCommission?.amount ?? 0), 0);
  const paid = (p.units ?? []).filter((u) => u.partnerCommission?.status === 'PAID').reduce((s, u) => s + (u.partnerCommission?.amount ?? 0), 0);
  return (
    <div>
      <PageHeader
        eyebrow={<span className="ltr-nums">{p.partnerNo}</span>}
        title={p.name}
        subtitle={[p.firmName, p.city, p.mobileNumber].filter(Boolean).join(' · ')}
        actions={<div className="flex flex-wrap gap-2"><Badge color={p.status === 'ACTIVE' ? 'green' : 'red'}>{t(`enums.partnerStatus.${p.status}`)}</Badge><Button variant="secondary" icon={<UserPlus className="h-4 w-4" />} onClick={() => setReg(true)}>{t('partner.registerBuyer')}</Button><Button variant="secondary" onClick={() => setEdit(true)}>{t('common.edit')}</Button><Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} aria-label={t('common.delete')} onClick={() => window.confirm(t('partner.deleteConfirm')) && del.mutate()} /></div>}
      />
      <div className="stagger mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile tone="brand" label={t('partner.activeLeads')} value={(p.leads ?? []).filter((l) => ['REGISTERED', 'VISITED'].includes(l.status)).length} />
        <MetricTile label={t('partner.bookings')} value={sold.length} />
        <MetricTile tone="warn" label={t('partner.due')} value={formatPkr(due)} />
        <MetricTile tone="good" label={t('partner.paid')} value={formatPkr(paid)} />
      </div>
      <Card className="mb-4" title={<span className="inline-flex items-center gap-2"><Link2 className="h-4 w-4" />{t('partner.portal')}</span>}>
        <p className="text-sm text-muted">{t('partner.portalHint')}</p>
        {portalUrl ? (
          <div className="mt-3 space-y-2">
            <Input readOnly value={portalUrl} onFocus={(e) => e.target.select()} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={<Copy className="h-4 w-4" />} onClick={() => { void navigator.clipboard?.writeText(portalUrl); toast.success(t('common.copied')); }}>{t('common.copy')}</Button>
              <a className="inline-flex items-center gap-1 rounded-md border border-line px-3 py-1.5 text-sm" target="_blank" rel="noreferrer" href={whatsappLink(p.mobileNumber, t('partner.portalMessage', { name: p.name, url: portalUrl }))}><MessageCircle className="h-4 w-4" />WhatsApp</a>
            </div>
            <p className="text-xs text-amber-700">{t('partner.portalOnce')}</p>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" loading={portal.isPending} onClick={() => portal.mutate()}>{p.hasPortal ? t('partner.newLink') : t('partner.createLink')}</Button>
            {p.hasPortal && <Button size="sm" variant="ghost" loading={revoke.isPending} onClick={() => revoke.mutate()}>{t('partner.revoke')}</Button>}
            {p.portalLastOpenedAt && <span className="text-xs text-muted">{t('partner.lastOpened')}: {formatDate(p.portalLastOpenedAt)}</span>}
          </div>
        )}
      </Card>
      <Card className="mb-4" title={t('partner.leads')} bodyClassName="!p-0">
        {!p.leads?.length ? <p className="p-4 text-sm text-muted">{t('partner.noLeads')}</p> : (
          <ul className="divide-y divide-line text-sm">
            {p.leads.map((l) => (
              <li key={l._id} className="flex flex-wrap items-center gap-2 px-4 py-2">
                <span className="font-medium">{l.name}</span>
                <span className="ltr-nums text-muted">{l.mobileNumber}</span>
                <span className="text-xs">{refName(l.projectId, 'name')}</span>
                <Badge color={LEAD_COLOR[l.status]}>{t(`enums.partnerLeadStatus.${l.status}`)}</Badge>
                {['REGISTERED', 'VISITED'].includes(l.status) && <span className="inline-flex items-center gap-1 text-xs text-muted"><ShieldCheck className="h-3.5 w-3.5" />{t('partner.protectedUntil', { date: formatDate(l.protectedUntil) })}</span>}
                {canBook && l.status === 'REGISTERED' && <Button size="sm" variant="ghost" className="ms-auto" onClick={() => lead.mutate({ id: l._id, status: 'VISITED' })}>{t('partner.markVisited')}</Button>}
                {canBook && ['REGISTERED', 'VISITED'].includes(l.status) && <Button size="sm" variant="ghost" onClick={() => lead.mutate({ id: l._id, status: 'REJECTED' })}>{t('partner.reject')}</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title={t('partner.bookingsAndCommission')} bodyClassName="!p-0">
        {!p.units?.length ? <p className="p-4 text-sm text-muted">{t('partner.noBookings')}</p> : (
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-xs text-muted"><tr><th className="px-4 py-2 text-start">{t('nav.projects')}</th><th className="px-4 py-2 text-start">{t('proj.unit')}</th><th className="px-4 py-2 text-start">{t('proj.buyer')}</th><th className="px-4 py-2 text-end">{t('proj.agreedPrice')}</th><th className="px-4 py-2 text-end">{t('proj.commission')}</th><th className="px-4 py-2">{t('common.status')}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {p.units.map((u) => (
                <tr key={u._id}>
                  <td className="px-4 py-2">{refName(u.projectId, 'name')}</td>
                  <td className="ltr-nums px-4 py-2"><Badge color={UNIT_COLOR[u.status]}>{u.block ? `${u.block}-${u.unitNo}` : u.unitNo}</Badge></td>
                  <td className="px-4 py-2">{refName(u.holderId)}</td>
                  <td className="ltr-nums px-4 py-2 text-end">{formatPkr(u.booking?.agreedPrice ?? 0)}</td>
                  <td className="ltr-nums px-4 py-2 text-end">{u.partnerCommission ? `${formatPkr(u.partnerCommission.amount)} (${u.partnerCommission.pct}%)` : '—'}</td>
                  <td className="px-4 py-2 text-center">{u.partnerCommission && <Badge color={u.partnerCommission.status === 'PAID' ? 'green' : u.partnerCommission.status === 'CANCELLED' ? 'gray' : 'amber'}>{t(`enums.payoutStatusPartner.${u.partnerCommission.status}`)}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="mt-2 text-xs text-muted">{t('partner.payFromUnit')}</p>
      {edit && <PartnerFormDrawer partner={p} onClose={() => setEdit(false)} />}
      {reg && <RegisterLeadModal partner={p} onClose={() => setReg(false)} onDone={refresh} />}
    </div>
  );
}

function RegisterLeadModal({ partner, onClose, onDone }: { partner: Partner; onClose(): void; onDone(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const projects = useQuery({ queryKey: ['projects', 'pick'], queryFn: () => projectApi.list({ limit: 100 }) });
  const [f, setF] = useState({ projectId: '', name: '', mobileNumber: '', notes: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = useMutation({ mutationFn: () => partnerApi.registerLead(partner._id, { ...f, notes: f.notes || null }), onSuccess: (r) => { toast.success(r.duplicate ? t('partner.alreadyRegistered') : t('partner.registered')); onDone(); onClose(); }, onError });
  return (
    <Modal open onClose={onClose} title={t('partner.registerBuyer')} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={go.isPending} disabled={!f.projectId || f.name.length < 2 || !f.mobileNumber} onClick={() => go.mutate()}>{t('partner.register')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={t('nav.projects')} placeholder="—" options={(projects.data?.items ?? []).map((x) => ({ value: x._id, label: x.name }))} value={f.projectId} onChange={set('projectId')} wrapperClassName="sm:col-span-2" />
        <Input label={t('proj.buyer')} value={f.name} onChange={set('name')} />
        <Input label={t('common.mobile')} inputMode="tel" value={f.mobileNumber} onChange={set('mobileNumber')} />
        <Textarea label={t('common.notes')} rows={2} value={f.notes} onChange={set('notes')} wrapperClassName="sm:col-span-2" />
      </div>
      <p className="mt-2 text-xs text-muted">{t('partner.protectionExplained')}</p>
    </Modal>
  );
}
