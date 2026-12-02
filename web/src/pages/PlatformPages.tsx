import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Copy, Gauge, Globe, KeyRound, Megaphone, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import {
  ANNOUNCEMENT_LEVELS,
  BILLING_CYCLES,
  MODULES,
  PLATFORM_PERMISSIONS as PP,
  PLATFORM_ROLES,
  QUOTA_KINDS,
  SUBSCRIPTION_STATUSES,
  TENANT_STATUSES,
  type Module,
  type QuotaKind,
  type TenantStatus,
} from '@recrm/shared';
import {
  brandingApi,
  platformApi,
  type Announcement,
  type FeatureFlagRow,
  type Limits,
  type Plan,
  type PlatformSettings,
  type TenantBranding,
  type TenantDetail,
} from '@/api/platform';
import { Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, ErrorState, Input, MetricTile, Modal, PageHeader, PageLoader, Pagination, Select, Switch, Tabs, Textarea, type BadgeColor } from '@/components/ui';
import { formatDate, formatPkr, relativeTime } from '@/lib/format';
import { useOnError } from '@/lib/hooks';
import { useAuth, usePlatformCan } from '@/store/auth';
import { toast } from '@/store/toast';

const TENANT_COLOR: Record<TenantStatus, BadgeColor> = { ACTIVE: 'green', SUSPENDED: 'amber', CLOSED: 'red' };
const SUB_COLOR: Record<string, BadgeColor> = { TRIAL: 'blue', ACTIVE: 'green', PAST_DUE: 'amber', EXPIRED: 'red', CANCELLED: 'gray' };
const LEVEL_COLOR: Record<string, BadgeColor> = { INFO: 'blue', SUCCESS: 'green', WARNING: 'amber', CRITICAL: 'red' };
const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : '');
const num = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v))));
const copy = (text: string, done: string) => void navigator.clipboard?.writeText(text).then(() => toast.success(done));

function usePlans() {
  return useQuery({ queryKey: ['cc', 'plans'], queryFn: platformApi.plans, staleTime: 60_000 });
}

/* ═════════════ Control Center shell ═════════════ */

type CcTab = 'overview' | 'tenants' | 'plans' | 'flags' | 'announcements' | 'settings' | 'staff' | 'audit';

export function ControlCenterPage() {
  const { t } = useTranslation();
  const platform = useAuth((s) => s.platform);
  const [params, setParams] = useSearchParams();
  const has = (p: string) => !!platform?.permissions.includes(p as never);
  const tabs = (
    [
      { value: 'overview', label: t('cc.tabs.overview'), perm: PP.DASHBOARD },
      { value: 'tenants', label: t('cc.tabs.tenants'), perm: PP.TENANTS_READ },
      { value: 'plans', label: t('cc.tabs.plans'), perm: PP.DASHBOARD },
      { value: 'flags', label: t('cc.tabs.flags'), perm: PP.DASHBOARD },
      { value: 'announcements', label: t('cc.tabs.announcements'), perm: PP.DASHBOARD },
      { value: 'settings', label: t('cc.tabs.settings'), perm: PP.DASHBOARD },
      { value: 'staff', label: t('cc.tabs.staff'), perm: PP.STAFF_MANAGE },
      { value: 'audit', label: t('cc.tabs.audit'), perm: PP.AUDIT_READ },
    ] as { value: CcTab; label: string; perm: string }[]
  ).filter((x) => has(x.perm));
  if (!platform) return <EmptyState title={t('platform.only')} />;
  const tab = (tabs.find((x) => x.value === params.get('tab'))?.value ?? tabs[0]?.value ?? 'overview') as CcTab;
  return (
    <div>
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5" />{t(`cc.roles.${platform.role}`)}</span>} title={t('cc.title')} subtitle={t('cc.subtitle')} />
      <div className="mb-4 overflow-x-auto">
        <Tabs tabs={tabs} value={tab} onChange={(v) => setParams({ tab: v })} />
      </div>
      {tab === 'overview' && <OverviewTab />}
      {tab === 'tenants' && <TenantsTab />}
      {tab === 'plans' && <PlansTab />}
      {tab === 'flags' && <FlagsTab />}
      {tab === 'announcements' && <AnnouncementsTab />}
      {tab === 'settings' && <SettingsTab />}
      {tab === 'staff' && <StaffTab />}
      {tab === 'audit' && <AuditTab />}
    </div>
  );
}

/* ═════════════ Overview ═════════════ */

function OverviewTab() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['cc', 'dashboard'], queryFn: platformApi.dashboard, refetchInterval: 60_000 });
  const plans = usePlans();
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => void q.refetch()} />;
  const d = q.data;
  const s = d.system;
  const planName = (k: string) => plans.data?.find((p) => p.key === k)?.name ?? k;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <MetricTile label={t('cc.metrics.tenants')} value={d.tenants.total} tone="brand" />
        <MetricTile label={t('cc.metrics.active7')} value={d.tenants.activeLast7Days} />
        <MetricTile label={t('cc.metrics.new30')} value={d.tenants.newLast30Days} tone="good" />
        <MetricTile label={t('cc.metrics.users')} value={`${d.users.activeLast30Days} / ${d.users.total}`} />
        <MetricTile label={t('cc.metrics.suspended')} value={d.tenants.byStatus.SUSPENDED ?? 0} tone={(d.tenants.byStatus.SUSPENDED ?? 0) ? 'warn' : 'default'} />
        <MetricTile label={t('cc.metrics.mrr')} value={formatPkr(d.revenue.estimatedMonthly)} tone="good" />
      </div>
      <p className="text-xs text-muted">{t('cc.mrrNote')}</p>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t('cc.byPlan')}>
          <ul className="space-y-2 text-sm">
            {Object.entries(d.subscriptions.byPlan).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
              <li key={k} className="flex items-center justify-between"><span>{planName(k)}</span><span className="ltr-nums font-semibold">{n}</span></li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {Object.entries(d.subscriptions.byStatus).map(([k, n]) => <Badge key={k} color={SUB_COLOR[k] ?? 'gray'}>{t(`subscription.status.${k}`)} · {n}</Badge>)}
          </div>
        </Card>
        <Card title={t('cc.expiring')}>
          {d.expiringSoon.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.expiringSoon.map((x) => (
                <li key={x._id} className="flex items-center justify-between gap-2 py-2">
                  <Link className="truncate text-brand-600 hover:underline" to={`/platform/tenants/${x._id}`}>{x.name}</Link>
                  <span className="shrink-0 text-xs text-muted">{planName(x.plan)} · {formatDate(x.endsAt)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">{t('cc.noneExpiring')}</p>}
        </Card>
        <Card title={t('cc.topToday')}>
          {d.topTenantsToday.length ? (
            <ul className="space-y-2 text-sm">
              {d.topTenantsToday.map((x) => (
                <li key={x.businessId} className="flex items-center justify-between gap-2"><Link className="truncate hover:underline" to={`/platform/tenants/${x.businessId}`}>{x.name}</Link><span className="ltr-nums text-muted">{x.requests.toLocaleString()}</span></li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">{t('cc.noTraffic')}</p>}
        </Card>
      </div>
      <Card title={<span className="inline-flex items-center gap-2"><Gauge className="h-4 w-4" />{t('cc.system')}</span>}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
          <MetricTile label={t('cc.sys.db')} value={s.database.ok ? `${s.database.pingMs} ms` : t('cc.sys.down')} tone={s.database.ok ? 'good' : 'bad'} />
          <MetricTile label={t('cc.sys.reqHour')} value={s.requests.lastHour.toLocaleString()} />
          <MetricTile label={t('cc.sys.avg')} value={s.requests.avgMsLast5Minutes != null ? `${s.requests.avgMsLast5Minutes} ms` : '—'} />
          <MetricTile label="p95" value={s.requests.p95MsLast5Minutes != null ? `≤ ${s.requests.p95MsLast5Minutes} ms` : '—'} />
          <MetricTile label={t('cc.sys.errors')} value={s.requests.serverErrorsLastHour} tone={s.requests.serverErrorsLastHour ? 'bad' : 'good'} />
          <MetricTile label={t('cc.sys.loop')} value={`${s.eventLoopDelayMs.p99} ms`} tone={s.eventLoopDelayMs.p99 > 200 ? 'warn' : 'default'} />
          <MetricTile label={t('cc.sys.memory')} value={`${s.memoryMb.rss} MB`} />
          <MetricTile label={t('cc.sys.uptime')} value={`${Math.floor(s.uptimeSeconds / 3600)} h`} />
        </div>
        <RequestBars rows={s.requests.perMinute.map((m) => ({ label: m.at.slice(11, 16), count: m.count, bad: m.errors }))} />
        <p className="mt-2 text-xs text-muted">{t('cc.sysNote', { node: s.node, pid: s.pid })}</p>
      </Card>
    </div>
  );
}

function RequestBars({ rows }: { rows: { label: string; count: number; bad?: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return null;
  return (
    <div className="mt-4 flex h-20 items-end gap-[2px]" aria-hidden>
      {rows.map((r, i) => (
        <div key={i} title={`${r.label}: ${r.count}${r.bad ? ` (${r.bad} errors)` : ''}`} className={r.bad ? 'flex-1 rounded-t bg-red-500/70' : 'flex-1 rounded-t bg-brand-500/60'} style={{ height: `${Math.max(2, (r.count / max) * 100)}%` }} />
      ))}
    </div>
  );
}

/* ═════════════ Tenants ═════════════ */

function TenantsTab() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const canManage = usePlatformCan(PP.TENANTS_MANAGE);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState('');
  const [provisioning, setProvisioning] = useState(false);
  const plans = usePlans();
  const list = useQuery({ queryKey: ['cc', 'tenants', page, q, status, plan], queryFn: () => platformApi.tenants({ page, limit: 25, q, status, plan }) });
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Input wrapperClassName="w-full sm:w-64" placeholder={t('cc.searchTenants')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <Select wrapperClassName="w-40" options={[{ value: '', label: t('cc.allStatuses') }, ...TENANT_STATUSES.map((s) => ({ value: s, label: t(`cc.tenantStatus.${s}`) }))]} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
        <Select wrapperClassName="w-44" options={[{ value: '', label: t('cc.allPlans') }, ...(plans.data ?? []).map((p) => ({ value: p.key, label: p.name }))]} value={plan} onChange={(e) => { setPlan(e.target.value); setPage(1); }} />
        <div className="flex-1" />
        {canManage && <Button onClick={() => setProvisioning(true)}><Plus className="h-4 w-4" />{t('cc.newTenant')}</Button>}
      </div>
      {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState onRetry={() => void list.refetch()} /> : (
        <Card bodyClassName="!p-0">
          {list.data!.items.length === 0 ? <EmptyState title={t('cc.noTenants')} /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-2 text-start text-xs uppercase text-muted">
                  <tr>
                    <th className="px-4 py-2 text-start">{t('cc.tenant')}</th>
                    <th className="px-4 py-2 text-start">{t('subscription.plan')}</th>
                    <th className="px-4 py-2 text-start">{t('common.status')}</th>
                    <th className="px-4 py-2 text-end">{t('cc.users')}</th>
                    <th className="px-4 py-2 text-start">{t('cc.renews')}</th>
                    <th className="px-4 py-2 text-start">{t('cc.lastActive')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {list.data!.items.map((b) => (
                    <tr key={b._id} className="cursor-pointer hover:bg-surface-2" onClick={() => navigate(`/platform/tenants/${b._id}`)}>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold">{b.name}</p>
                        <p className="ltr-nums text-xs text-muted">{b.customDomain ?? b.url.replace(/^https?:\/\//, '')}</p>
                      </td>
                      <td className="px-4 py-2.5">{b.planName ?? b.plan}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {b.status !== 'ACTIVE' && <Badge color={TENANT_COLOR[b.status]}>{t(`cc.tenantStatus.${b.status}`)}</Badge>}
                          <Badge color={SUB_COLOR[b.subscriptionStatus] ?? 'gray'}>{t(`subscription.status.${b.subscriptionStatus}`)}</Badge>
                        </div>
                      </td>
                      <td className="ltr-nums px-4 py-2.5 text-end">{b.users}</td>
                      <td className="px-4 py-2.5 text-xs">{formatDate(b.subscriptionStatus === 'TRIAL' ? b.trialEndsAt : b.currentPeriodEnd) || '—'}</td>
                      <td className="px-4 py-2.5 text-xs text-muted">{b.lastActiveAt ? relativeTime(b.lastActiveAt) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
      {list.data && <Pagination page={page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} limit={25} onChange={setPage} />}
      <ProvisionModal open={provisioning} onClose={() => setProvisioning(false)} plans={plans.data ?? []} />
    </div>
  );
}

function ProvisionModal({ open, onClose, plans }: { open: boolean; onClose(): void; plans: Plan[] }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const qc = useQueryClient();
  const blank = { businessName: '', subdomain: '', ownerName: '', ownerEmail: '', ownerMobile: '', plan: 'STARTER', status: 'TRIAL', trialDays: '', currentPeriodEnd: '', cycle: 'MONTHLY', sendInvite: true };
  const [f, setF] = useState(blank);
  const [done, setDone] = useState<{ url: string; ownerEmail: string; temporaryPassword: string; invited: boolean; businessId: string } | null>(null);
  const create = useMutation({
    mutationFn: () =>
      platformApi.provision({
        businessName: f.businessName,
        subdomain: f.subdomain || undefined,
        ownerName: f.ownerName,
        ownerEmail: f.ownerEmail,
        ownerMobile: f.ownerMobile || undefined,
        plan: f.plan,
        status: f.status,
        trialDays: f.status === 'TRIAL' && f.trialDays ? Number(f.trialDays) : undefined,
        currentPeriodEnd: f.status === 'ACTIVE' && f.currentPeriodEnd ? f.currentPeriodEnd : undefined,
        cycle: f.status === 'ACTIVE' ? f.cycle : undefined,
        sendInvite: f.sendInvite,
      }),
    onSuccess: (r) => {
      setDone(r);
      void qc.invalidateQueries({ queryKey: ['cc'] });
    },
    onError,
  });
  const close = () => {
    setF(blank);
    setDone(null);
    onClose();
  };
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open={open} onClose={close} size="lg" title={t('cc.newTenant')} footer={done ? <Button onClick={close}>{t('common.close')}</Button> : <Button loading={create.isPending} onClick={() => create.mutate()}>{t('cc.provision')}</Button>}>
      {done ? (
        <div className="space-y-3 text-sm">
          <p className="font-semibold text-green-700 dark:text-green-400">{t('cc.provisioned')}</p>
          <p>{t('cc.provisionedHint')}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border border-line p-3">
            <dt className="text-muted">{t('cc.address')}</dt><dd className="ltr-nums break-all">{done.url}</dd>
            <dt className="text-muted">{t('auth.email')}</dt><dd className="ltr-nums">{done.ownerEmail}</dd>
            <dt className="text-muted">{t('cc.tempPassword')}</dt>
            <dd className="flex items-center gap-2"><code className="rounded bg-surface-2 px-2 py-0.5">{done.temporaryPassword}</code><Button size="sm" variant="ghost" onClick={() => copy(done.temporaryPassword, t('cc.copied'))}><Copy className="h-3.5 w-3.5" /></Button></dd>
          </dl>
          <p className="text-xs text-muted">{done.invited ? t('cc.inviteSent') : t('cc.inviteNotSent')}</p>
          <Link className="text-brand-600 hover:underline" to={`/platform/tenants/${done.businessId}`} onClick={close}>{t('cc.openTenant')}</Link>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('cc.businessName')} value={f.businessName} onChange={set('businessName')} required />
          <Input label={t('cc.subdomainOptional')} dir="ltr" value={f.subdomain} onChange={(e) => setF({ ...f, subdomain: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
          <Input label={t('cc.ownerName')} value={f.ownerName} onChange={set('ownerName')} required />
          <Input label={t('cc.ownerEmail')} type="email" dir="ltr" value={f.ownerEmail} onChange={set('ownerEmail')} required />
          <Input label={t('cc.ownerMobile')} dir="ltr" value={f.ownerMobile} onChange={set('ownerMobile')} />
          <Select label={t('subscription.plan')} options={plans.filter((p) => p.active).map((p) => ({ value: p.key, label: p.name }))} value={f.plan} onChange={set('plan')} />
          <Select label={t('common.status')} options={[{ value: 'TRIAL', label: t('subscription.status.TRIAL') }, { value: 'ACTIVE', label: t('subscription.status.ACTIVE') }]} value={f.status} onChange={set('status')} />
          {f.status === 'TRIAL' ? (
            <Input label={t('cc.trialDays')} type="number" min={0} max={365} placeholder={String(plans.find((p) => p.key === f.plan)?.trialDays ?? 14)} value={f.trialDays} onChange={set('trialDays')} />
          ) : (
            <>
              <Select label={t('subscription.billing')} options={BILLING_CYCLES.map((c) => ({ value: c, label: t(`subscription.cycle.${c}`) }))} value={f.cycle} onChange={set('cycle')} />
              <Input label={t('platform.paidUntil')} type="date" value={f.currentPeriodEnd} onChange={set('currentPeriodEnd')} />
            </>
          )}
          <div className="sm:col-span-2"><Checkbox label={t('cc.sendInvite')} checked={f.sendInvite} onChange={(v) => setF({ ...f, sendInvite: v })} /></div>
        </div>
      )}
    </Modal>
  );
}

/* ═════════════ Tenant detail ═════════════ */

type TenantTab = 'overview' | 'subscription' | 'license' | 'branding' | 'flags' | 'users' | 'activity';

export function TenantDetailPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const onError = useOnError();
  const navigate = useNavigate();
  const platform = useAuth((s) => s.platform);
  const can = (p: string) => !!platform?.permissions.includes(p as never);
  const [tab, setTab] = useState<TenantTab>('overview');
  const [confirm, setConfirm] = useState<TenantStatus | 'PURGE' | null>(null);
  const [reason, setReason] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const q = useQuery({ queryKey: ['cc', 'tenant', id], queryFn: () => platformApi.tenant(id), enabled: !!platform });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['cc'] });
  const status = useMutation({
    mutationFn: (s: TenantStatus) => platformApi.setStatus(id, s, reason),
    onSuccess: () => { toast.success(t('common.saved')); setConfirm(null); setReason(''); refresh(); },
    onError,
  });
  const purge = useMutation({
    mutationFn: () => platformApi.purge(id, confirmName),
    onSuccess: () => { toast.success(t('cc.purged')); refresh(); navigate('/platform?tab=tenants'); },
    onError,
  });
  if (!platform) return <EmptyState title={t('platform.only')} />;
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => void q.refetch()} />;
  const b = q.data;
  const tabs = (
    [
      { value: 'overview', label: t('cc.tabs.overview') },
      { value: 'subscription', label: t('cc.tt.subscription'), perm: PP.BILLING_MANAGE },
      { value: 'license', label: t('cc.tt.license'), perm: PP.BILLING_MANAGE },
      { value: 'branding', label: t('cc.tt.branding'), perm: PP.TENANTS_MANAGE },
      { value: 'flags', label: t('cc.tabs.flags'), perm: PP.FLAGS_MANAGE },
      { value: 'users', label: t('cc.users'), perm: PP.TENANT_USERS_MANAGE },
      { value: 'activity', label: t('cc.tt.activity') },
    ] as { value: TenantTab; label: string; perm?: string }[]
  ).filter((x) => !x.perm || can(x.perm));
  return (
    <div>
      <Link to="/platform?tab=tenants" className="mb-2 inline-block text-sm text-brand-600 hover:underline">← {t('cc.tabs.tenants')}</Link>
      <PageHeader
        title={b.name}
        subtitle={<span className="ltr-nums">{b.customDomain?.verified ? b.customDomain.host : b.url.replace(/^https?:\/\//, '')}</span>}
        actions={
          <div className="flex flex-wrap gap-2">
            <Badge color={TENANT_COLOR[b.status]}>{t(`cc.tenantStatus.${b.status}`)}</Badge>
            <Badge color={SUB_COLOR[b.license.status] ?? 'gray'}>{b.license.planName ?? b.license.plan} · {t(`subscription.status.${b.license.status}`)}</Badge>
            {can(PP.TENANTS_MANAGE) && b.status === 'ACTIVE' && <Button size="sm" variant="secondary" onClick={() => setConfirm('SUSPENDED')}>{t('cc.suspend')}</Button>}
            {can(PP.TENANTS_MANAGE) && b.status !== 'ACTIVE' && <Button size="sm" variant="secondary" onClick={() => setConfirm('ACTIVE')}>{t('cc.reactivate')}</Button>}
            {can(PP.TENANTS_DELETE) && b.status !== 'CLOSED' && <Button size="sm" variant="danger" onClick={() => setConfirm('CLOSED')}>{t('cc.close')}</Button>}
            {can(PP.TENANTS_DELETE) && b.status === 'CLOSED' && <Button size="sm" variant="danger" onClick={() => setConfirm('PURGE')}><Trash2 className="h-4 w-4" />{t('cc.purge')}</Button>}
          </div>
        }
      />
      {b.statusReason && b.status !== 'ACTIVE' && <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">{t('cc.reason')}: {b.statusReason}</p>}
      <div className="mb-4 overflow-x-auto"><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>
      {tab === 'overview' && <TenantOverview b={b} />}
      {tab === 'subscription' && <TenantSubscription b={b} onSaved={refresh} />}
      {tab === 'license' && <TenantLicense b={b} onSaved={refresh} />}
      {tab === 'branding' && <TenantBrandingEditor b={b} onSaved={refresh} />}
      {tab === 'flags' && <TenantFlags b={b} />}
      {tab === 'users' && <TenantUsers b={b} onSaved={refresh} />}
      {tab === 'activity' && <AuditList rows={b.audit} />}

      <Modal
        open={confirm === 'SUSPENDED' || confirm === 'ACTIVE' || confirm === 'CLOSED'}
        onClose={() => setConfirm(null)}
        title={confirm === 'SUSPENDED' ? t('cc.suspend') : confirm === 'CLOSED' ? t('cc.close') : t('cc.reactivate')}
        footer={<Button variant={confirm === 'ACTIVE' ? 'primary' : 'danger'} loading={status.isPending} onClick={() => status.mutate(confirm as TenantStatus)}>{t('common.confirm')}</Button>}
      >
        <p className="mb-3 text-sm">{confirm === 'SUSPENDED' ? t('cc.suspendHint') : confirm === 'CLOSED' ? t('cc.closeHint') : t('cc.reactivateHint')}</p>
        {confirm !== 'ACTIVE' && <Input label={t('cc.reason')} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Modal>
      <Modal open={confirm === 'PURGE'} onClose={() => setConfirm(null)} title={t('cc.purge')} footer={<Button variant="danger" disabled={confirmName !== b.name} loading={purge.isPending} onClick={() => purge.mutate()}>{t('cc.purgeNow')}</Button>}>
        <p className="mb-3 text-sm">{t('cc.purgeHint')}</p>
        <Input label={t('cc.typeName', { name: b.name })} value={confirmName} onChange={(e) => setConfirmName(e.target.value)} />
      </Modal>
    </div>
  );
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / Math.max(limit, 1)) * 100)) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs"><span>{label}</span><span className="ltr-nums text-muted">{used.toLocaleString()} / {limit == null ? '∞' : limit.toLocaleString()}</span></div>
      <div className="h-1.5 rounded-full bg-surface-2"><div className={pct >= 90 ? 'h-1.5 rounded-full bg-red-500' : 'h-1.5 rounded-full bg-brand-500'} style={{ width: `${limit == null ? 0 : pct}%` }} /></div>
    </div>
  );
}

function TenantOverview({ b }: { b: TenantDetail }) {
  const { t } = useTranslation();
  const l = b.license;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title={t('cc.usage')} className="lg:col-span-2">
        <div className="grid gap-3 sm:grid-cols-2">
          {QUOTA_KINDS.map((k) => <UsageBar key={k} label={t(`cc.quota.${k}`)} used={b.usage[k] ?? 0} limit={l.limits[k] ?? null} />)}
        </div>
        <p className="mt-4 mb-1 text-xs text-muted">{t('cc.requests30')}</p>
        <RequestBars rows={b.requests.map((r) => ({ label: r.day, count: r.count }))} />
      </Card>
      <Card title={t('cc.details')}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted">{t('subscription.plan')}</dt><dd>{l.planName ?? l.plan}</dd>
          <dt className="text-muted">{t('cc.renews')}</dt><dd>{formatDate(l.status === 'TRIAL' ? l.trialEndsAt : l.currentPeriodEnd) || '—'}</dd>
          <dt className="text-muted">{t('cc.modules')}</dt><dd className="flex min-w-0 flex-wrap gap-1">{l.modules.map((m) => <Badge key={m} dot={false}>{t(`subscription.modules.${m}`, m)}</Badge>)}</dd>
          <dt className="text-muted">{t('cc.whiteLabel')}</dt><dd>{l.whiteLabel ? t('common.yes') : t('common.no')}</dd>
          <dt className="text-muted">{t('cc.city')}</dt><dd>{b.city ?? '—'}</dd>
          <dt className="text-muted">{t('cc.created')}</dt><dd>{formatDate(b.createdAt)}</dd>
          <dt className="text-muted">{t('cc.lastActive')}</dt><dd>{b.lastActiveAt ? relativeTime(b.lastActiveAt) : '—'}</dd>
          <dt className="text-muted">{t('cc.currency')}</dt><dd>{b.currency} · {b.timezone}</dd>
        </dl>
      </Card>
    </div>
  );
}

function TenantSubscription({ b, onSaved }: { b: TenantDetail; onSaved(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const plans = usePlans();
  const [f, setF] = useState({ plan: b.license.plan, status: b.license.status === 'EXPIRED' ? 'ACTIVE' : b.license.status, cycle: b.cycle ?? 'MONTHLY', currentPeriodEnd: day(b.license.currentPeriodEnd), trialEndsAt: day(b.license.trialEndsAt), amount: '', reference: '', note: '' });
  const save = useMutation({
    mutationFn: () =>
      platformApi.setSubscription(b._id, {
        plan: f.plan,
        status: f.status,
        cycle: f.cycle || null,
        currentPeriodEnd: f.currentPeriodEnd || null,
        ...(f.status === 'TRIAL' ? { trialEndsAt: f.trialEndsAt || null } : {}),
        amount: f.amount ? Number(f.amount) : null,
        reference: f.reference || null,
        note: f.note || null,
      }),
    onSuccess: () => { toast.success(t('common.saved')); setF({ ...f, amount: '', reference: '', note: '' }); onSaved(); },
    onError,
  });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={t('cc.changeSubscription')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={t('subscription.plan')} options={(plans.data ?? []).map((p) => ({ value: p.key, label: `${p.name}${p.active ? '' : ` (${t('cc.inactive')})`}` }))} value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} />
          <Select label={t('common.status')} options={SUBSCRIPTION_STATUSES.map((s) => ({ value: s, label: t(`subscription.status.${s}`) }))} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as typeof f.status })} />
          <Select label={t('subscription.billing')} options={BILLING_CYCLES.map((c) => ({ value: c, label: t(`subscription.cycle.${c}`) }))} value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value as typeof f.cycle })} />
          {f.status === 'TRIAL' ? <Input label={t('cc.trialEnds')} type="date" value={f.trialEndsAt} onChange={(e) => setF({ ...f, trialEndsAt: e.target.value })} /> : <Input label={t('platform.paidUntil')} type="date" value={f.currentPeriodEnd} onChange={(e) => setF({ ...f, currentPeriodEnd: e.target.value })} />}
          <Input label={t('platform.amount')} type="number" min={0} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          <Input label={t('platform.reference')} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
          <Textarea wrapperClassName="sm:col-span-2" label={t('cc.note')} rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </div>
        <p className="mt-3 text-xs text-muted">{t('cc.noPaymentsNote')}</p>
        <Button className="mt-3" loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>
      </Card>
      <Card title={t('cc.billingHistory')}>
        {b.history.length ? (
          <ul className="divide-y divide-line text-sm">
            {b.history.map((h) => (
              <li key={h._id} className="py-2">
                <div className="flex justify-between gap-2"><span className="font-medium">{t(`subscription.events.${h.type}`, h.type)} · {h.plan}</span><span className="text-xs text-muted">{formatDate(h.at)}</span></div>
                {(h.amount || h.reference || h.note || h.periodEnd) && <p className="text-xs text-muted">{[h.amount ? formatPkr(h.amount) : null, h.reference, h.periodEnd ? `→ ${formatDate(h.periodEnd)}` : null, h.note].filter(Boolean).join(' · ')}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">—</p>}
      </Card>
    </div>
  );
}

function LimitsEditor({ value, onChange, placeholderFrom }: { value: Record<string, string>; onChange(v: Record<string, string>): void; placeholderFrom?: Limits }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {QUOTA_KINDS.map((k) => (
        <Input key={k} label={t(`cc.quota.${k}`)} type="number" min={0} dir="ltr" placeholder={placeholderFrom ? (placeholderFrom[k] == null ? '∞' : String(placeholderFrom[k])) : '∞'} value={value[k] ?? ''} onChange={(e) => onChange({ ...value, [k]: e.target.value })} />
      ))}
    </div>
  );
}

function TenantLicense({ b, onSaved }: { b: TenantDetail; onSaved(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const plans = usePlans();
  const plan = plans.data?.find((p) => p.key === b.license.plan);
  const o = b.licenseOverride;
  const [add, setAdd] = useState<Module[]>(o.addModules ?? []);
  const [remove, setRemove] = useState<Module[]>(o.removeModules ?? []);
  const [limits, setLimits] = useState<Record<string, string>>(Object.fromEntries(Object.entries(o.limits ?? {}).map(([k, v]) => [k, v == null ? '' : String(v)])));
  const [unlimited, setUnlimited] = useState<string[]>(Object.entries(o.limits ?? {}).filter(([, v]) => v === null).map(([k]) => k));
  const [addOns, setAddOns] = useState<string[]>(o.addOns ?? []);
  const [price, setPrice] = useState(o.customPriceMonthly != null ? String(o.customPriceMonthly) : '');
  const [note, setNote] = useState(o.note ?? '');
  const save = useMutation({
    mutationFn: () => {
      const l: Record<string, number | null> = {};
      for (const k of QUOTA_KINDS) {
        if (unlimited.includes(k)) l[k] = null;
        else if ((limits[k] ?? '') !== '') l[k] = num(limits[k]);
      }
      return platformApi.setLicense(b._id, { addModules: add, removeModules: remove, limits: l, addOns, customPriceMonthly: price === '' ? null : Number(price), note: note || null });
    },
    onSuccess: () => { toast.success(t('common.saved')); onSaved(); },
    onError,
  });
  const inPlan = (m: Module) => !!plan?.modules.includes(m);
  const state = (m: Module) => (remove.includes(m) ? 'off' : add.includes(m) ? 'on' : 'plan');
  const cycle = (m: Module) => {
    const s = state(m);
    if (inPlan(m)) setRemove(s === 'off' ? remove.filter((x) => x !== m) : [...remove, m]);
    else setAdd(s === 'on' ? add.filter((x) => x !== m) : [...add, m]);
  };
  return (
    <div className="space-y-4">
      <Card title={t('cc.modules')}>
        <p className="mb-3 text-xs text-muted">{t('cc.modulesHint')}</p>
        <div className="flex flex-wrap gap-2">
          {MODULES.filter((m) => m !== 'crm').map((m) => {
            const on = (inPlan(m) && state(m) !== 'off') || state(m) === 'on';
            return (
              <button key={m} type="button" onClick={() => cycle(m)} className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line text-muted line-through'}`}>
                {t(`subscription.modules.${m}`, m)}{state(m) !== 'plan' ? ' *' : ''}
              </button>
            );
          })}
        </div>
      </Card>
      <Card title={t('cc.limitOverrides')}>
        <p className="mb-3 text-xs text-muted">{t('cc.limitsHint')}</p>
        <LimitsEditor value={limits} onChange={setLimits} placeholderFrom={plan?.limits} />
        <div className="mt-3 flex flex-wrap gap-3">
          {QUOTA_KINDS.map((k) => <Checkbox key={k} label={`${t(`cc.quota.${k}`)}: ∞`} checked={unlimited.includes(k)} onChange={(v) => setUnlimited(v ? [...unlimited, k] : unlimited.filter((x) => x !== k))} />)}
        </div>
      </Card>
      <Card title={t('cc.addOnsAndPrice')}>
        {plan?.addOns?.length ? (
          <div className="mb-3 flex flex-wrap gap-3">
            {plan.addOns.map((a) => <Checkbox key={a.key} label={`${a.name} (+${formatPkr(a.priceMonthly)})`} checked={addOns.includes(a.key)} onChange={(v) => setAddOns(v ? [...addOns, a.key] : addOns.filter((x) => x !== a.key))} />)}
          </div>
        ) : <p className="mb-3 text-xs text-muted">{t('cc.noAddOns')}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('cc.customPrice')} type="number" min={0} placeholder={plan ? String(plan.priceMonthly) : ''} value={price} onChange={(e) => setPrice(e.target.value)} />
          <Input label={t('cc.note')} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </Card>
      <Button loading={save.isPending} onClick={() => save.mutate()}>{t('cc.saveLicense')}</Button>
    </div>
  );
}

export function BrandingFields({ value, onChange }: { value: TenantBranding; onChange(v: TenantBranding): void }) {
  const { t } = useTranslation();
  const field = (k: keyof TenantBranding, props: Record<string, unknown> = {}) => (
    <Input label={t(`cc.brand.${k}`)} value={(value[k] as string | null | undefined) ?? ''} onChange={(e) => onChange({ ...value, [k]: e.target.value })} {...props} />
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {field('displayName')}
      {field('emailFromName')}
      {field('logoUrl', { dir: 'ltr', placeholder: 'https://…' })}
      {field('faviconUrl', { dir: 'ltr', placeholder: 'https://…' })}
      <div className="flex items-end gap-2">
        {field('primaryColor', { dir: 'ltr', placeholder: '#1D4ED8', wrapperClassName: 'flex-1' })}
        <input type="color" aria-label={t('cc.brand.primaryColor')} className="mb-1 h-9 w-10 cursor-pointer rounded border border-line" value={/^#[0-9a-f]{6}$/i.test(value.primaryColor ?? '') ? value.primaryColor! : '#1d4ed8'} onChange={(e) => onChange({ ...value, primaryColor: e.target.value.toUpperCase() })} />
      </div>
      <div className="flex items-end gap-2">
        {field('accentColor', { dir: 'ltr', placeholder: '#F59E0B', wrapperClassName: 'flex-1' })}
        <input type="color" aria-label={t('cc.brand.accentColor')} className="mb-1 h-9 w-10 cursor-pointer rounded border border-line" value={/^#[0-9a-f]{6}$/i.test(value.accentColor ?? '') ? value.accentColor! : '#f59e0b'} onChange={(e) => onChange({ ...value, accentColor: e.target.value.toUpperCase() })} />
      </div>
      {field('loginTitle')}
      {field('loginSubtitle')}
      {field('supportEmail', { dir: 'ltr', type: 'email' })}
      {field('supportPhone', { dir: 'ltr' })}
      <div className="sm:col-span-2"><Switch label={t('cc.brand.hidePoweredBy')} checked={!!value.hidePoweredBy} onChange={(v) => onChange({ ...value, hidePoweredBy: v })} /></div>
    </div>
  );
}

export function DomainBox({ domain, onSet, onVerify, busy }: { domain: TenantDetail['customDomain']; onSet(host: string | null): void; onVerify(): void; busy?: boolean }) {
  const { t } = useTranslation();
  const [host, setHost] = useState(domain?.host ?? '');
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Input wrapperClassName="min-w-[220px] flex-1" label={t('cc.customDomain')} dir="ltr" placeholder="crm.youragency.pk" value={host} onChange={(e) => setHost(e.target.value.trim().toLowerCase())} />
        <Button variant="secondary" loading={busy} onClick={() => onSet(host || null)}>{t('common.save')}</Button>
        {domain && <Button variant="ghost" onClick={() => onSet(null)}>{t('cc.removeDomain')}</Button>}
      </div>
      {domain && (
        <div className="rounded-xl border border-line p-3 text-sm">
          <div className="mb-2 flex items-center gap-2"><Globe className="h-4 w-4" /><span className="ltr-nums font-medium">{domain.host}</span><Badge color={domain.verified ? 'green' : 'amber'}>{domain.verified ? t('cc.verified') : t('cc.notVerified')}</Badge></div>
          {!domain.verified && (
            <>
              <p className="mb-2 text-xs text-muted">{t('cc.domainSteps')}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-xs" dir="ltr">
                <dt>Type</dt><dd>TXT</dd>
                <dt>Name</dt><dd className="break-all">{domain.record.name} <button className="text-brand-600" onClick={() => copy(domain.record.name, t('cc.copied'))}><Copy className="inline h-3 w-3" /></button></dd>
                <dt>Value</dt><dd className="break-all">{domain.record.value} <button className="text-brand-600" onClick={() => copy(domain.record.value, t('cc.copied'))}><Copy className="inline h-3 w-3" /></button></dd>
              </dl>
              <p className="mt-2 text-xs text-muted">{t('cc.domainCname')}</p>
              <Button size="sm" className="mt-2" loading={busy} onClick={onVerify}>{t('cc.verifyNow')}</Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TenantBrandingEditor({ b, onSaved }: { b: TenantDetail; onSaved(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const [v, setV] = useState<TenantBranding>(b.branding ?? {});
  const save = useMutation({ mutationFn: () => platformApi.setBranding(b._id, v), onSuccess: () => { toast.success(t('common.saved')); onSaved(); }, onError });
  const dom = useMutation({ mutationFn: (host: string | null) => platformApi.setDomain(b._id, host), onSuccess: () => { toast.success(t('common.saved')); onSaved(); }, onError });
  const verify = useMutation({ mutationFn: () => platformApi.verifyDomain(b._id), onSuccess: () => { toast.success(t('cc.verified')); onSaved(); }, onError });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={t('cc.tt.branding')}>
        {!b.license.whiteLabel && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">{t('cc.notWhiteLabel')}</p>}
        <BrandingFields value={v} onChange={setV} />
        <Button className="mt-3" loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>
      </Card>
      <Card title={t('cc.customDomain')}>
        <DomainBox domain={b.customDomain} onSet={(h) => dom.mutate(h)} onVerify={() => verify.mutate()} busy={dom.isPending || verify.isPending} />
      </Card>
    </div>
  );
}

function TenantFlags({ b }: { b: TenantDetail }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const qc = useQueryClient();
  const flags = useQuery({ queryKey: ['cc', 'flags'], queryFn: platformApi.flags });
  const set = useMutation({ mutationFn: ({ key, enabled }: { key: string; enabled: boolean | null }) => platformApi.setTenantFlag(b._id, key, enabled), onSuccess: () => { toast.success(t('common.saved')); void qc.invalidateQueries({ queryKey: ['cc'] }); }, onError });
  if (flags.isLoading) return <PageLoader rows={3} />;
  return (
    <Card bodyClassName="!p-0">
      <ul className="divide-y divide-line">
        {(flags.data ?? []).map((f) => {
          const o = f.tenants.find((x) => String(x.businessId) === String(b._id));
          const value = o ? (o.enabled ? 'on' : 'off') : 'inherit';
          const effective = b.license.features?.[f.key];
          return (
            <li key={f.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1"><p className="font-mono text-sm">{f.key}</p><p className="text-xs text-muted">{f.description}</p></div>
              <Badge color={effective ? 'green' : 'gray'}>{effective ? t('cc.on') : t('cc.off')}</Badge>
              <Select wrapperClassName="w-44" value={value} options={[{ value: 'inherit', label: t('cc.inherit') }, { value: 'on', label: t('cc.forceOn') }, { value: 'off', label: t('cc.forceOff') }]} onChange={(e) => set.mutate({ key: f.key, enabled: e.target.value === 'inherit' ? null : e.target.value === 'on' })} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function TenantUsers({ b, onSaved }: { b: TenantDetail; onSaved(): void }) {
  const { t } = useTranslation();
  const onError = useOnError();
  const [temp, setTemp] = useState<{ name: string; password: string } | null>(null);
  const [owner, setOwner] = useState<string | null>(null);
  const reset = useMutation({ mutationFn: (u: { id: string; name: string }) => platformApi.resetPassword(b._id, u.id).then((r) => ({ ...r, name: u.name })), onSuccess: (r) => setTemp({ name: r.name, password: r.temporaryPassword }), onError });
  const status = useMutation({ mutationFn: ({ id, active }: { id: string; active: boolean }) => platformApi.setMemberStatus(b._id, id, active), onSuccess: () => { toast.success(t('common.saved')); onSaved(); }, onError });
  const makeOwner = useMutation({ mutationFn: (id: string) => platformApi.makeOwner(b._id, id), onSuccess: () => { toast.success(t('common.saved')); setOwner(null); onSaved(); }, onError });
  return (
    <Card bodyClassName="!p-0">
      <ul className="divide-y divide-line">
        {b.members.map((m) => (
          <li key={m._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{m.user?.fullName ?? '—'} <span className="text-xs font-normal text-muted">· {t(`enums.role.${m.role}`, m.role)}</span></p>
              <p className="ltr-nums text-xs text-muted">{m.user?.email} · {m.user?.lastLoginAt ? relativeTime(m.user.lastLoginAt) : t('cc.neverSignedIn')}</p>
            </div>
            <Badge color={m.status === 'ACTIVE' ? 'green' : 'gray'}>{m.status}</Badge>
            {m.user && <Button size="sm" variant="secondary" loading={reset.isPending} onClick={() => reset.mutate({ id: m.user!._id, name: m.user!.fullName })}><KeyRound className="h-3.5 w-3.5" />{t('cc.resetPassword')}</Button>}
            {m.role !== 'OWNER' && <Button size="sm" variant="ghost" onClick={() => status.mutate({ id: m._id, active: m.status !== 'ACTIVE' })}>{m.status === 'ACTIVE' ? t('cc.disable') : t('cc.enable')}</Button>}
            {m.role !== 'OWNER' && m.status === 'ACTIVE' && <Button size="sm" variant="ghost" onClick={() => setOwner(m._id)}>{t('cc.makeOwner')}</Button>}
          </li>
        ))}
      </ul>
      <Modal open={!!temp} onClose={() => setTemp(null)} title={t('cc.resetPassword')} footer={<Button onClick={() => setTemp(null)}>{t('common.close')}</Button>}>
        <p className="mb-2 text-sm">{t('cc.tempPasswordFor', { name: temp?.name })}</p>
        <div className="flex items-center gap-2"><code className="rounded bg-surface-2 px-2 py-1">{temp?.password}</code><Button size="sm" variant="ghost" onClick={() => temp && copy(temp.password, t('cc.copied'))}><Copy className="h-3.5 w-3.5" /></Button></div>
        <p className="mt-2 text-xs text-muted">{t('cc.tempPasswordHint')}</p>
      </Modal>
      <ConfirmDialog open={!!owner} title={t('cc.makeOwner')} message={t('cc.makeOwnerHint')} danger={false} loading={makeOwner.isPending} onConfirm={() => owner && makeOwner.mutate(owner)} onClose={() => setOwner(null)} />
    </Card>
  );
}

function AuditList({ rows }: { rows: TenantDetail['audit'] }) {
  const { t } = useTranslation();
  if (!rows.length) return <EmptyState title={t('cc.noActivity')} />;
  return (
    <Card bodyClassName="!p-0">
      <ul className="divide-y divide-line text-sm">
        {rows.map((a) => (
          <li key={a._id} className="px-4 py-2.5">
            <div className="flex flex-wrap justify-between gap-2"><span className="font-mono text-xs">{a.action}</span><span className="text-xs text-muted">{formatDate(a.at)} · {relativeTime(a.at)}</span></div>
            <p className="text-xs text-muted">{a.actorEmail ?? '—'}{a.ip ? ` · ${a.ip}` : ''}</p>
            {a.details && Object.keys(a.details).length > 0 && <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-2 text-[11px]" dir="ltr">{JSON.stringify(a.details)}</pre>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ═════════════ Plans ═════════════ */

type PlanForm = { key: string; name: string; description: string; modules: Module[]; limits: Record<string, string>; priceMonthly: string; priceAnnual: string; trialDays: string; graceDays: string; whiteLabel: boolean; isPublic: boolean; active: boolean; sortOrder: string };

const toForm = (p?: Plan): PlanForm => ({
  key: p?.key ?? '',
  name: p?.name ?? '',
  description: p?.description ?? '',
  modules: p?.modules ?? ['crm', 'matching'],
  limits: Object.fromEntries(QUOTA_KINDS.map((k) => [k, p?.limits[k] == null ? '' : String(p.limits[k])])),
  priceMonthly: String(p?.priceMonthly ?? 0),
  priceAnnual: String(p?.priceAnnual ?? 0),
  trialDays: String(p?.trialDays ?? 14),
  graceDays: String(p?.graceDays ?? 7),
  whiteLabel: p?.whiteLabel ?? false,
  isPublic: p?.isPublic ?? true,
  active: p?.active ?? true,
  sortOrder: String(p?.sortOrder ?? 100),
});

function PlansTab() {
  const { t } = useTranslation();
  const onError = useOnError();
  const qc = useQueryClient();
  const canEdit = usePlatformCan(PP.BILLING_MANAGE);
  const plans = usePlans();
  const [editing, setEditing] = useState<{ original: Plan | null; f: PlanForm } | null>(null);
  const [deleting, setDeleting] = useState<Plan | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const f = editing!.f;
      const body = {
        name: f.name,
        description: f.description || null,
        modules: Array.from(new Set<Module>(['crm', ...f.modules])),
        limits: Object.fromEntries(QUOTA_KINDS.map((k) => [k, num(f.limits[k] ?? '')])) as Record<QuotaKind, number | null>,
        priceMonthly: Number(f.priceMonthly) || 0,
        priceAnnual: Number(f.priceAnnual) || 0,
        trialDays: Number(f.trialDays) || 0,
        graceDays: Number(f.graceDays) || 0,
        whiteLabel: f.whiteLabel,
        isPublic: f.isPublic,
        active: f.active,
        sortOrder: Number(f.sortOrder) || 0,
      };
      return editing!.original ? platformApi.updatePlan(editing!.original.key, body) : platformApi.createPlan({ key: f.key.toUpperCase(), ...body });
    },
    onSuccess: () => { toast.success(t('common.saved')); setEditing(null); void qc.invalidateQueries({ queryKey: ['cc'] }); },
    onError,
  });
  const remove = useMutation({ mutationFn: (key: string) => platformApi.deletePlan(key), onSuccess: () => { toast.success(t('common.deleted')); setDeleting(null); void qc.invalidateQueries({ queryKey: ['cc'] }); }, onError });
  if (plans.isLoading) return <PageLoader />;
  const f = editing?.f;
  const setF = (patch: Partial<PlanForm>) => editing && setEditing({ ...editing, f: { ...editing.f, ...patch } });
  return (
    <div>
      <div className="mb-3 flex justify-between gap-2">
        <p className="text-sm text-muted">{t('cc.plansHint')}</p>
        {canEdit && <Button onClick={() => setEditing({ original: null, f: toForm() })}><Plus className="h-4 w-4" />{t('cc.newPlan')}</Button>}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(plans.data ?? []).map((p) => (
          <Card key={p.key} title={<span className="flex items-center gap-2">{p.name}<span className="font-mono text-xs text-muted">{p.key}</span></span>} actions={canEdit ? <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setEditing({ original: p, f: toForm(p) })}>{t('common.edit')}</Button><Button size="sm" variant="ghost" disabled={!!p.tenants} onClick={() => setDeleting(p)}><Trash2 className="h-3.5 w-3.5" /></Button></div> : undefined}>
            <p className="ltr-nums text-lg font-semibold">{formatPkr(p.priceMonthly)}<span className="text-xs font-normal text-muted"> / {t('subscription.cycle.MONTHLY')}</span></p>
            <div className="my-2 flex flex-wrap gap-1">
              {!p.active && <Badge color="gray">{t('cc.inactive')}</Badge>}
              {!p.isPublic && <Badge color="purple">{t('cc.private')}</Badge>}
              {p.whiteLabel && <Badge color="blue">{t('cc.whiteLabel')}</Badge>}
              <Badge color="green">{t('cc.tenantsCount', { n: p.tenants ?? 0 })}</Badge>
            </div>
            <p className="text-xs text-muted">{p.modules.map((m) => t(`subscription.modules.${m}`, m)).join(' · ')}</p>
            <p className="mt-1 text-xs text-muted">{QUOTA_KINDS.map((k) => `${t(`cc.quota.${k}`)}: ${p.limits[k] == null ? '∞' : p.limits[k]}`).join(' · ')}</p>
            <p className="mt-1 text-xs text-muted">{t('cc.trialGrace', { trial: p.trialDays, grace: p.graceDays })}</p>
          </Card>
        ))}
      </div>
      <Modal open={!!editing} onClose={() => setEditing(null)} size="lg" title={editing?.original ? `${t('common.edit')} · ${editing.original.name}` : t('cc.newPlan')} footer={<Button loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>}>
        {f && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label={t('cc.planKey')} dir="ltr" disabled={!!editing?.original} value={f.key} onChange={(e) => setF({ key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} hint="GOLD_2027" />
              <Input label={t('common.name')} value={f.name} onChange={(e) => setF({ name: e.target.value })} />
              <Input label={t('cc.sortOrder')} type="number" value={f.sortOrder} onChange={(e) => setF({ sortOrder: e.target.value })} />
              <Textarea wrapperClassName="sm:col-span-3" rows={2} label={t('cc.description')} value={f.description} onChange={(e) => setF({ description: e.target.value })} />
              <Input label={t('cc.priceMonthly')} type="number" min={0} value={f.priceMonthly} onChange={(e) => setF({ priceMonthly: e.target.value })} />
              <Input label={t('cc.priceAnnual')} type="number" min={0} value={f.priceAnnual} onChange={(e) => setF({ priceAnnual: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <Input label={t('cc.trialDays')} type="number" min={0} value={f.trialDays} onChange={(e) => setF({ trialDays: e.target.value })} />
                <Input label={t('cc.graceDays')} type="number" min={0} value={f.graceDays} onChange={(e) => setF({ graceDays: e.target.value })} />
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">{t('cc.modules')}</p>
              <div className="flex flex-wrap gap-3">
                {MODULES.filter((m) => m !== 'crm').map((m) => <Checkbox key={m} label={t(`subscription.modules.${m}`, m)} checked={f.modules.includes(m)} onChange={(v) => setF({ modules: v ? [...f.modules, m] : f.modules.filter((x) => x !== m) })} />)}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">{t('cc.limits')} <span className="text-xs font-normal text-muted">({t('cc.blankUnlimited')})</span></p>
              <LimitsEditor value={f.limits} onChange={(limits) => setF({ limits })} />
            </div>
            <div className="flex flex-wrap gap-4">
              <Switch label={t('cc.whiteLabel')} checked={f.whiteLabel} onChange={(v) => setF({ whiteLabel: v })} />
              <Switch label={t('cc.public')} checked={f.isPublic} onChange={(v) => setF({ isPublic: v })} />
              <Switch label={t('cc.active')} checked={f.active} onChange={(v) => setF({ active: v })} />
            </div>
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!deleting} title={t('cc.deletePlan')} message={deleting?.name} loading={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting.key)} onClose={() => setDeleting(null)} />
    </div>
  );
}

/* ═════════════ Feature flags ═════════════ */

function FlagsTab() {
  const { t } = useTranslation();
  const onError = useOnError();
  const qc = useQueryClient();
  const canEdit = usePlatformCan(PP.FLAGS_MANAGE);
  const flags = useQuery({ queryKey: ['cc', 'flags'], queryFn: platformApi.flags });
  const [adding, setAdding] = useState({ key: '', description: '' });
  const save = useMutation({ mutationFn: ({ key, body }: { key: string; body: Record<string, unknown> }) => platformApi.saveFlag(key, body), onSuccess: () => { toast.success(t('common.saved')); setAdding({ key: '', description: '' }); void qc.invalidateQueries({ queryKey: ['cc', 'flags'] }); }, onError });
  const remove = useMutation({ mutationFn: (key: string) => platformApi.deleteFlag(key), onSuccess: () => void qc.invalidateQueries({ queryKey: ['cc', 'flags'] }), onError });
  if (flags.isLoading) return <PageLoader />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('cc.flagsHint')}</p>
      <Card bodyClassName="!p-0">
        <ul className="divide-y divide-line">
          {(flags.data ?? []).map((f: FeatureFlagRow) => (
            <li key={f.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm">{f.key}</p>
                <p className="text-xs text-muted">{f.description}</p>
                <p className="text-xs text-muted">{f.plans.length ? t('cc.flagPlans', { plans: f.plans.join(', ') }) : t('cc.flagAllPlans')}{f.tenants.length ? ` · ${t('cc.flagOverrides', { n: f.tenants.length })}` : ''}</p>
              </div>
              {canEdit && <Input wrapperClassName="w-56" placeholder={t('cc.plansComma')} defaultValue={f.plans.join(', ')} onBlur={(e) => { const plans = e.target.value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean); if (plans.join() !== f.plans.join()) save.mutate({ key: f.key, body: { plans } }); }} />}
              <Switch checked={f.enabled} disabled={!canEdit} onChange={(v) => save.mutate({ key: f.key, body: { enabled: v } })} />
              {canEdit && <Button size="sm" variant="ghost" onClick={() => remove.mutate(f.key)}><Trash2 className="h-3.5 w-3.5" /></Button>}
            </li>
          ))}
        </ul>
      </Card>
      {canEdit && (
        <Card title={t('cc.newFlag')}>
          <div className="flex flex-wrap items-end gap-2">
            <Input wrapperClassName="w-56" label={t('cc.flagKey')} dir="ltr" value={adding.key} onChange={(e) => setAdding({ ...adding, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} />
            <Input wrapperClassName="min-w-[200px] flex-1" label={t('cc.description')} value={adding.description} onChange={(e) => setAdding({ ...adding, description: e.target.value })} />
            <Button disabled={adding.key.length < 2} loading={save.isPending} onClick={() => save.mutate({ key: adding.key, body: { description: adding.description || null, enabled: false } })}>{t('common.add')}</Button>
          </div>
          <p className="mt-2 text-xs text-muted">{t('cc.newFlagHint')}</p>
        </Card>
      )}
    </div>
  );
}

/* ═════════════ Announcements ═════════════ */

function AnnouncementsTab() {
  const { t } = useTranslation();
  const onError = useOnError();
  const qc = useQueryClient();
  const canEdit = usePlatformCan(PP.ANNOUNCEMENTS_MANAGE);
  const list = useQuery({ queryKey: ['cc', 'announcements'], queryFn: platformApi.announcements });
  const blank = { title: '', body: '', level: 'INFO', linkUrl: '', linkLabel: '', plans: '', startsAt: '', endsAt: '', active: true };
  const [editing, setEditing] = useState<{ id: string | null; f: typeof blank } | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const f = editing!.f;
      const body = { title: f.title, body: f.body, level: f.level, linkUrl: f.linkUrl || null, linkLabel: f.linkLabel || null, plans: f.plans.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean), startsAt: f.startsAt || null, endsAt: f.endsAt || null, active: f.active };
      return editing!.id ? platformApi.updateAnnouncement(editing!.id, body) : platformApi.createAnnouncement(body);
    },
    onSuccess: () => { toast.success(t('common.saved')); setEditing(null); void qc.invalidateQueries({ queryKey: ['cc', 'announcements'] }); },
    onError,
  });
  const remove = useMutation({ mutationFn: (id: string) => platformApi.deleteAnnouncement(id), onSuccess: () => void qc.invalidateQueries({ queryKey: ['cc', 'announcements'] }), onError });
  const edit = (a?: Announcement) => setEditing({ id: a?._id ?? null, f: a ? { title: a.title, body: a.body, level: a.level, linkUrl: a.linkUrl ?? '', linkLabel: a.linkLabel ?? '', plans: (a.plans ?? []).join(', '), startsAt: day(a.startsAt), endsAt: day(a.endsAt), active: a.active !== false } : blank });
  const f = editing?.f;
  const setF = (p: Partial<typeof blank>) => editing && setEditing({ ...editing, f: { ...editing.f, ...p } });
  return (
    <div>
      <div className="mb-3 flex justify-between gap-2"><p className="text-sm text-muted">{t('cc.announcementsHint')}</p>{canEdit && <Button onClick={() => edit()}><Megaphone className="h-4 w-4" />{t('cc.newAnnouncement')}</Button>}</div>
      {list.isLoading ? <PageLoader /> : !(list.data ?? []).length ? <EmptyState title={t('cc.noAnnouncements')} /> : (
        <Card bodyClassName="!p-0">
          <ul className="divide-y divide-line">
            {list.data!.map((a) => (
              <li key={a._id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <Badge color={LEVEL_COLOR[a.level]}>{t(`cc.level.${a.level}`)}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{a.title} {a.active === false && <span className="text-xs font-normal text-muted">({t('cc.inactive')})</span>}</p>
                  <p className="text-sm text-muted">{a.body}</p>
                  <p className="mt-1 text-xs text-muted">{a.plans?.length ? a.plans.join(', ') : t('cc.flagAllPlans')}{a.businessIds?.length ? ` · ${t('cc.tenantsCount', { n: a.businessIds.length })}` : ''}{a.startsAt ? ` · ${formatDate(a.startsAt)}` : ''}{a.endsAt ? ` → ${formatDate(a.endsAt)}` : ''}</p>
                </div>
                {canEdit && <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => edit(a)}>{t('common.edit')}</Button><Button size="sm" variant="ghost" onClick={() => remove.mutate(a._id)}><Trash2 className="h-3.5 w-3.5" /></Button></div>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? t('common.edit') : t('cc.newAnnouncement')} footer={<Button loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>}>
        {f && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input wrapperClassName="sm:col-span-2" label={t('cc.annTitle')} value={f.title} onChange={(e) => setF({ title: e.target.value })} />
            <Textarea wrapperClassName="sm:col-span-2" rows={3} label={t('cc.annBody')} value={f.body} onChange={(e) => setF({ body: e.target.value })} />
            <Select label={t('cc.annLevel')} options={ANNOUNCEMENT_LEVELS.map((l) => ({ value: l, label: t(`cc.level.${l}`) }))} value={f.level} onChange={(e) => setF({ level: e.target.value })} />
            <Input label={t('cc.plansComma')} dir="ltr" value={f.plans} onChange={(e) => setF({ plans: e.target.value })} hint={t('cc.blankAll')} />
            <Input label={t('cc.linkUrl')} dir="ltr" value={f.linkUrl} onChange={(e) => setF({ linkUrl: e.target.value })} />
            <Input label={t('cc.linkLabel')} value={f.linkLabel} onChange={(e) => setF({ linkLabel: e.target.value })} />
            <Input label={t('cc.startsAt')} type="date" value={f.startsAt} onChange={(e) => setF({ startsAt: e.target.value })} />
            <Input label={t('cc.endsAt')} type="date" value={f.endsAt} onChange={(e) => setF({ endsAt: e.target.value })} />
            <Switch label={t('cc.active')} checked={f.active} onChange={(v) => setF({ active: v })} />
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ═════════════ Settings ═════════════ */

function SettingsTab() {
  const { t } = useTranslation();
  const onError = useOnError();
  const canEdit = usePlatformCan(PP.SETTINGS_MANAGE);
  const q = useQuery({ queryKey: ['cc', 'settings'], queryFn: platformApi.settings });
  const plans = usePlans();
  if (q.isLoading || !q.data) return <PageLoader />;
  return <SettingsForm initial={q.data} plans={plans.data ?? []} canEdit={canEdit} onError={onError} />;
}

function SettingsForm({ initial, plans, canEdit, onError }: { initial: PlatformSettings; plans: Plan[]; canEdit: boolean; onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [f, setF] = useState({ ...initial, supportEmail: initial.supportEmail ?? '', supportPhone: initial.supportPhone ?? '', maintenanceMessage: initial.maintenanceMessage ?? '', reminders: initial.renewalReminderDays.join(', '), minBuild: String(initial.mobileMinBuild ?? 0), latestBuild: String(initial.mobileLatestBuild ?? 0), downloadUrl: initial.mobileDownloadUrl ?? '', releaseNotes: initial.mobileReleaseNotes ?? '' });
  const save = useMutation({
    mutationFn: () =>
      platformApi.saveSettings({
        productName: f.productName,
        supportEmail: f.supportEmail || null,
        supportPhone: f.supportPhone || null,
        signupPlanKey: f.signupPlanKey,
        signupTrialDays: Number(f.signupTrialDays) || 0,
        signupsOpen: f.signupsOpen,
        renewalReminderDays: f.reminders.split(',').map((s) => Number(s.trim())).filter((n) => n > 0),
        maintenanceMessage: f.maintenanceMessage || null,
        mobileMinBuild: Number(f.minBuild) || 0,
        mobileLatestBuild: Number(f.latestBuild) || 0,
        mobileDownloadUrl: f.downloadUrl || null,
        mobileReleaseNotes: f.releaseNotes || null,
      }),
    onSuccess: () => { toast.success(t('common.saved')); void qc.invalidateQueries({ queryKey: ['cc', 'settings'] }); },
    onError,
  });
  return (
    <Card>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('cc.productName')} value={f.productName} disabled={!canEdit} onChange={(e) => setF({ ...f, productName: e.target.value })} />
        <Input label={t('cc.supportEmail')} type="email" dir="ltr" value={f.supportEmail} disabled={!canEdit} onChange={(e) => setF({ ...f, supportEmail: e.target.value })} />
        <Input label={t('cc.supportPhone')} dir="ltr" value={f.supportPhone} disabled={!canEdit} onChange={(e) => setF({ ...f, supportPhone: e.target.value })} />
        <Select label={t('cc.signupPlan')} disabled={!canEdit} options={plans.filter((p) => p.active).map((p) => ({ value: p.key, label: p.name }))} value={f.signupPlanKey} onChange={(e) => setF({ ...f, signupPlanKey: e.target.value })} />
        <Input label={t('cc.signupTrialDays')} type="number" min={0} value={String(f.signupTrialDays)} disabled={!canEdit} onChange={(e) => setF({ ...f, signupTrialDays: Number(e.target.value) })} />
        <Input label={t('cc.reminderDays')} dir="ltr" value={f.reminders} disabled={!canEdit} onChange={(e) => setF({ ...f, reminders: e.target.value })} hint="7, 3, 1" />
        <Textarea wrapperClassName="sm:col-span-2" rows={2} label={t('cc.maintenanceMessage')} value={f.maintenanceMessage} disabled={!canEdit} onChange={(e) => setF({ ...f, maintenanceMessage: e.target.value })} />
        <Switch label={t('cc.signupsOpen')} checked={f.signupsOpen} disabled={!canEdit} onChange={(v) => setF({ ...f, signupsOpen: v })} />
        <p className="text-sm font-semibold sm:col-span-2">{t('cc.mobileApp')}</p>
        <Input label={t('cc.minBuild')} type="number" min={0} value={f.minBuild} disabled={!canEdit} onChange={(e) => setF({ ...f, minBuild: e.target.value })} hint={t('cc.minBuildHint')} />
        <Input label={t('cc.latestBuild')} type="number" min={0} value={f.latestBuild} disabled={!canEdit} onChange={(e) => setF({ ...f, latestBuild: e.target.value })} />
        <Input wrapperClassName="sm:col-span-2" label={t('cc.downloadUrl')} dir="ltr" value={f.downloadUrl} disabled={!canEdit} onChange={(e) => setF({ ...f, downloadUrl: e.target.value })} />
        <Textarea wrapperClassName="sm:col-span-2" rows={2} label={t('cc.releaseNotes')} value={f.releaseNotes} disabled={!canEdit} onChange={(e) => setF({ ...f, releaseNotes: e.target.value })} />
      </div>
      {canEdit && <Button className="mt-4" loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>}
    </Card>
  );
}

/* ═════════════ Staff ═════════════ */

function StaffTab() {
  const { t } = useTranslation();
  const onError = useOnError();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['cc', 'staff'], queryFn: platformApi.staff });
  const [f, setF] = useState({ email: '', role: 'SUPPORT' });
  const save = useMutation({ mutationFn: (body: Record<string, unknown>) => platformApi.saveStaff(body), onSuccess: () => { toast.success(t('common.saved')); setF({ email: '', role: 'SUPPORT' }); void qc.invalidateQueries({ queryKey: ['cc', 'staff'] }); }, onError });
  if (q.isLoading || !q.data) return <PageLoader />;
  return (
    <div className="space-y-3">
      <Card title={t('cc.addStaff')}>
        <div className="flex flex-wrap items-end gap-2">
          <Input wrapperClassName="min-w-[240px] flex-1" label={t('auth.email')} type="email" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Select wrapperClassName="w-48" label={t('cc.role')} options={PLATFORM_ROLES.map((r) => ({ value: r, label: t(`cc.roles.${r}`) }))} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} />
          <Button loading={save.isPending} disabled={!f.email} onClick={() => save.mutate({ email: f.email, role: f.role })}><Users className="h-4 w-4" />{t('common.save')}</Button>
        </div>
        <p className="mt-2 text-xs text-muted">{t('cc.staffHint')}</p>
      </Card>
      <Card bodyClassName="!p-0">
        <ul className="divide-y divide-line">
          {q.data.bootstrapEmails.map((e) => (
            <li key={e} className="flex items-center gap-3 px-4 py-3"><span className="ltr-nums flex-1">{e}</span><Badge color="purple">{t('cc.roles.SUPER_ADMIN')}</Badge><span className="text-xs text-muted">{t('cc.bootstrap')}</span></li>
          ))}
          {q.data.staff.map((s) => (
            <li key={s._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1"><p className="font-medium">{s.userId?.fullName ?? '—'}</p><p className="ltr-nums text-xs text-muted">{s.userId?.email}</p></div>
              <Select wrapperClassName="w-44" options={PLATFORM_ROLES.map((r) => ({ value: r, label: t(`cc.roles.${r}`) }))} value={s.role} onChange={(e) => s.userId && save.mutate({ email: s.userId.email, role: e.target.value, active: s.active })} />
              <Switch checked={s.active} onChange={(v) => s.userId && save.mutate({ email: s.userId.email, role: s.role, active: v })} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/* ═════════════ Audit ═════════════ */

function AuditTab() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const q = useQuery({ queryKey: ['cc', 'audit', page, action, actor], queryFn: () => platformApi.audit({ page, limit: 50, action, actor }) });
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Input wrapperClassName="w-56" placeholder={t('cc.actionPrefix')} dir="ltr" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} />
        <Input wrapperClassName="w-56" placeholder={t('cc.actorEmail')} dir="ltr" value={actor} onChange={(e) => { setActor(e.target.value); setPage(1); }} />
      </div>
      {q.isLoading ? <PageLoader /> : <AuditList rows={q.data?.items ?? []} />}
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} limit={50} onChange={setPage} />}
    </div>
  );
}

/* ═════════════ Tenant-side: own branding & domain (Settings) ═════════════ */

export function TenantBrandingSettings() {
  const { t } = useTranslation();
  const onError = useOnError();
  const refresh = useAuth((s) => s.refreshEntitlements);
  const q = useQuery({ queryKey: ['branding'], queryFn: brandingApi.get });
  const [v, setV] = useState<TenantBranding | null>(null);
  const value = v ?? q.data?.branding ?? {};
  const save = useMutation({ mutationFn: () => brandingApi.save(value), onSuccess: () => { toast.success(t('common.saved')); void refresh(); }, onError });
  const dom = useMutation({ mutationFn: (h: string | null) => brandingApi.setDomain(h), onSuccess: () => { toast.success(t('common.saved')); void q.refetch(); }, onError });
  const verify = useMutation({ mutationFn: () => brandingApi.verifyDomain(), onSuccess: () => { toast.success(t('cc.verified')); void q.refetch(); }, onError });
  if (q.isLoading) return <PageLoader rows={3} />;
  if (!q.data?.whiteLabel) return <EmptyState icon={<Building2 className="h-6 w-6" />} title={t('cc.brandingLocked')} hint={t('cc.brandingLockedHint')} />;
  return (
    <div className="space-y-4">
      <Card title={t('cc.tt.branding')}>
        <BrandingFields value={value} onChange={setV} />
        <Button className="mt-3" loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>
      </Card>
      <Card title={t('cc.customDomain')}>
        <DomainBox domain={q.data.customDomain} onSet={(h) => dom.mutate(h)} onVerify={() => verify.mutate()} busy={dom.isPending || verify.isPending} />
      </Card>
    </div>
  );
}
