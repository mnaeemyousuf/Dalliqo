import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { previewize } from '@/api/client';
import { Bell, Building, CalendarClock, Calculator, HardHat, Landmark, MapPin, Send, ShieldAlert, ShieldCheck, UserPlus, Wrench } from 'lucide-react';
import {
  CLIENT_PURPOSES,
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_PRIORITIES,
  PROPERTY_TYPES,
  affordability,
  installmentPreview,
  mortgagePayment,
  rentalYield,
} from '@recrm/shared';
import { useSizeLabel } from '@/components/domain';
import { Badge, Button, Card, EmptyState, Input, Segmented, Select, Textarea, type BadgeColor } from '@/components/ui';
import { formatDate, formatPkr, setRegion } from '@/lib/format';
import { useEnumOptions } from '@/lib/hooks';
import { Missing, Shell } from './PublicPages';

const pub = previewize(axios.create({ baseURL: '/api/public', timeout: 30_000 }));
const get = async <T,>(url: string) => {
  const data = (await pub.get<{ data: T }>(url)).data.data;
  const c = (data as { business?: { currency?: string } })?.business?.currency;
  if (c) setRegion({ currency: c });
  return data;
};
const errorText = (e: unknown, fallback: string) => (axios.isAxiosError(e) && (e.response?.data as { message?: string })?.message) || fallback;
const STANDING: Record<string, BadgeColor> = { APPROVED: 'green', PENDING: 'amber', WARNING: 'red' };

interface PublicProject {
  _id: string; slug: string; name: string; type: string; status: string; developerName?: string | null; city?: string | null; address?: string | null; description?: string | null;
  launchDate?: string | null; possessionDate?: string | null; coverUrl?: string | null; galleryUrls: string[]; amenities: string[]; progressPct: number; standing: 'APPROVED' | 'PENDING' | 'WARNING';
  approvals: { authority: string; type: string; status: string; referenceNo?: string | null; issuedAt?: string | null; expiresAt?: string | null }[];
  milestones: { title: string; progressPct: number; plannedDate?: string | null; completedAt?: string | null; latest?: { date: string; note: string; photoUrls: string[] } | null }[];
  unitTypes: { _id: string; name: string; category: string; size: number; sizeUnit: string; bedrooms?: number | null; bathrooms?: number | null; basePrice: number; available: number; from: number | null }[];
  paymentPlans: { _id: string; name: string; downPct: number; possessionPct: number; months: number; everyMonths: number }[];
  escrow?: { bankName: string; accountTitle?: string | null; accountNumber?: string | null } | null;
  stats: { total: number; available: number; sold: number };
}

function Bar({ pct }: { pct: number }) {
  return <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, pct)}%` }} /></div>;
}

export function StandingNote({ standing }: { standing: 'APPROVED' | 'PENDING' | 'WARNING' }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1">
      <Badge color={STANDING[standing]}>{standing === 'APPROVED' ? <ShieldCheck className="me-1 inline h-3.5 w-3.5" /> : <ShieldAlert className="me-1 inline h-3.5 w-3.5" />}{t(`proj.standing.${standing}`)}</Badge>
    </span>
  );
}

/* ═════════════ Projects on the agency website ═════════════ */

export function ProjectsStrip({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['public-projects', slug], queryFn: () => get<(Omit<PublicProject, 'approvals' | 'milestones' | 'unitTypes' | 'paymentPlans'> & { available: number; from: number | null })[]>(`/sites/${slug}/projects`), retry: false });
  if (!q.data?.length) return null;
  return (
    <section className="mb-6">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><Building className="h-5 w-5" />{t('buyer.projects')}</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {q.data.map((p) => (
          <Link key={p._id} to={`/w/${slug}/projects/${p.slug}`} className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm transition hover:shadow">
            {p.coverUrl ? <img src={p.coverUrl} alt="" className="h-36 w-full object-cover" /> : <div className="flex h-36 items-center justify-center bg-surface-2"><Building className="h-10 w-10 text-subtle" /></div>}
            <div className="space-y-2 p-3">
              <div className="flex items-start gap-2"><p className="flex-1 font-semibold">{p.name}</p><StandingNote standing={p.standing} /></div>
              <p className="flex items-center gap-1 text-xs text-muted"><MapPin className="h-3.5 w-3.5" />{[p.address, p.city].filter(Boolean).join(', ') || '—'}</p>
              <div className="flex items-center gap-2 text-xs"><HardHat className="h-3.5 w-3.5 text-muted" /><Bar pct={p.progressPct} /><span className="ltr-nums">{p.progressPct}%</span></div>
              <p className="text-sm">{p.from ? <>{t('buyer.from')} <span className="ltr-nums font-semibold">{formatPkr(p.from)}</span> · </> : null}<span className="text-emerald-700">{t('buyer.availableN', { n: p.available })}</span></p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function PublicProjectPage() {
  const { t } = useTranslation();
  const { slug = '', projectSlug = '' } = useParams();
  const size = useSizeLabel();
  const q = useQuery({ queryKey: ['public-project', slug, projectSlug], queryFn: () => get<PublicProject>(`/sites/${slug}/projects/${projectSlug}`), retry: false });
  const site = useQuery({ queryKey: ['public-site', slug], queryFn: () => get<{ slug: string; name: string; tagline?: string | null; phone?: string | null; whatsapp?: string | null; currency?: string }>(`/sites/${slug}`), retry: false });
  useEffect(() => { if (site.data?.currency) setRegion({ currency: site.data.currency }); }, [site.data]);
  useEffect(() => { if (q.data) document.title = `${q.data.name} — ${site.data?.name ?? ''}`; }, [q.data, site.data]);
  if (q.isError) return <Missing message={t('buyer.projectGone')} />;
  if (!q.data) return <Shell site={site.data}><div className="h-64 animate-pulse rounded-xl bg-surface-2" /></Shell>;
  const p = q.data;
  const from = p.unitTypes.filter((u) => u.basePrice > 0).map((u) => u.from ?? u.basePrice);
  return (
    <Shell site={site.data}>
      <Link to={`/w/${slug}`} className="text-sm text-brand-600">← {t('buyer.allListings')}</Link>
      <div className="mt-3 grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {p.coverUrl && <img src={p.coverUrl} alt="" className="h-64 w-full rounded-xl object-cover" />}
          <div>
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-3xl font-extrabold tracking-tight">{p.name}</h1><StandingNote standing={p.standing} /><Badge color="blue">{t(`enums.projectStatus.${p.status}`)}</Badge></div>
            <p className="mt-1 text-sm text-muted">{[t(`enums.projectType.${p.type}`), p.developerName, [p.address, p.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
            {p.description && <p className="mt-3 whitespace-pre-line text-sm">{p.description}</p>}
          </div>
          {!!p.galleryUrls.length && <div className="flex gap-2 overflow-x-auto">{p.galleryUrls.map((g) => <img key={g} src={g} alt="" className="h-28 w-40 flex-none rounded-lg object-cover" />)}</div>}
          <Card title={t('buyer.unitsAndPrices')} bodyClassName="!p-0">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-xs text-muted"><tr><th className="px-4 py-2 text-start">{t('proj.unitType')}</th><th className="px-4 py-2 text-start">{t('proj.size')}</th><th className="px-4 py-2 text-end">{t('buyer.price')}</th><th className="px-4 py-2 text-end">{t('proj.available')}</th></tr></thead>
              <tbody className="divide-y divide-line">{p.unitTypes.map((u) => <tr key={u._id}><td className="px-4 py-2">{u.name}{u.bedrooms ? ` · ${u.bedrooms} ${t('site.beds')}` : ''}</td><td className="px-4 py-2">{size(u.size, u.sizeUnit)}</td><td className="ltr-nums px-4 py-2 text-end">{t('buyer.from')} {formatPkr(u.from ?? u.basePrice)}</td><td className="ltr-nums px-4 py-2 text-end">{u.available ? <span className="text-emerald-700">{u.available}</span> : <span className="text-muted">{t('buyer.soldOut')}</span>}</td></tr>)}</tbody>
            </table>
          </Card>
          {!!p.paymentPlans.length && (
            <Card title={t('buyer.paymentPlans')}>
              <ul className="space-y-2 text-sm">
                {p.paymentPlans.map((pl) => {
                  const pr = installmentPreview(from[0] ?? 0, pl.downPct, pl.possessionPct, pl.months, pl.everyMonths);
                  return <li key={pl._id} className="rounded-lg bg-surface-2 p-3"><p className="font-medium">{pl.name}</p><p className="text-muted">{t('buyer.planLine', { down: pl.downPct, months: pl.months, every: pl.everyMonths, possession: pl.possessionPct })}</p>{from[0] ? <p className="ltr-nums mt-1 text-xs">{t('proj.planPreview', { down: formatPkr(pr.down), count: pr.count, each: formatPkr(pr.installment), possession: formatPkr(pr.possession) })}</p> : null}</li>;
                })}
              </ul>
            </Card>
          )}
          <Card title={<span className="inline-flex items-center gap-2"><HardHat className="h-4 w-4" />{t('buyer.construction')} · <span className="ltr-nums">{p.progressPct}%</span></span>}>
            <Bar pct={p.progressPct} />
            {p.possessionDate && <p className="mt-2 text-sm text-muted">{t('proj.possessionDate')}: {formatDate(p.possessionDate)}</p>}
            <ul className="mt-3 space-y-3 text-sm">
              {p.milestones.map((m) => (
                <li key={m.title}>
                  <div className="flex items-center gap-2"><span className="flex-1">{m.title}</span><span className="ltr-nums text-xs">{m.progressPct}%</span></div>
                  <Bar pct={m.progressPct} />
                  {m.latest && <p className="mt-1 text-xs text-muted">{formatDate(m.latest.date)} — {m.latest.note}</p>}
                  {!!m.latest?.photoUrls.length && <div className="mt-1 flex gap-1">{m.latest.photoUrls.map((s) => <img key={s} src={s} alt="" className="h-14 w-20 rounded object-cover" />)}</div>}
                </li>
              ))}
            </ul>
          </Card>
          <Card title={<span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4" />{t('buyer.approvals')}</span>}>
            {!p.approvals.length ? <p className="text-sm text-amber-700">{t('buyer.noApprovals')}</p> : (
              <ul className="divide-y divide-line text-sm">{p.approvals.map((a, i) => <li key={i} className="flex flex-wrap items-center gap-2 py-1.5"><span className="font-medium">{t(`enums.approvalAuthority.${a.authority}`)}</span><span>{t(`enums.approvalType.${a.type}`)}</span>{a.referenceNo && <span className="ltr-nums text-xs text-muted">{a.referenceNo}</span>}<Badge color={a.status === 'APPROVED' ? 'green' : a.status === 'REJECTED' || a.status === 'EXPIRED' ? 'red' : 'amber'} className="ms-auto">{t(`enums.approvalStatus.${a.status}`)}</Badge></li>)}</ul>
            )}
            <p className="mt-2 text-xs text-muted">{t('buyer.verifyYourself')}</p>
          </Card>
          {p.escrow && (
            <Card title={<span className="inline-flex items-center gap-2"><Landmark className="h-4 w-4" />{t('buyer.escrow')}</span>}>
              <p className="text-sm">{p.escrow.bankName}{p.escrow.accountTitle ? ` · ${p.escrow.accountTitle}` : ''}{p.escrow.accountNumber ? <> · <span className="ltr-nums">{p.escrow.accountNumber}</span></> : null}</p>
              <p className="mt-1 text-xs text-muted">{t('buyer.escrowHint')}</p>
            </Card>
          )}
          {!!p.amenities.length && <Card title={t('site.amenities')}><div className="flex flex-wrap gap-2">{p.amenities.map((a) => <Badge key={a} color="gray">{a}</Badge>)}</div></Card>}
        </div>
        <div className="space-y-4">
          <Card><BuyerRequest slug={slug} projectId={p._id} /></Card>
          <Card><Calculators price={from[0] ?? 0} /></Card>
        </div>
      </div>
    </Shell>
  );
}

/* ═════════════ Buyer tools: visit, alerts, calculators ═════════════ */

export function BuyerRequest({ slug, projectId, propertyId }: { slug: string; projectId?: string; propertyId?: string }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'visit' | 'alert'>('visit');
  const purposes = useEnumOptions('clientPurpose', CLIENT_PURPOSES);
  const types = useEnumOptions('propertyType', PROPERTY_TYPES);
  const [f, setF] = useState({ name: '', phone: '', email: '', when: '', message: '', purpose: 'PURCHASE', propertyType: '', society: '', maxBudget: '', website: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const send = useMutation({
    mutationFn: () =>
      pub.post(`/sites/${slug}/requests`, {
        name: f.name,
        phone: f.phone,
        email: f.email || undefined,
        message: f.message || undefined,
        website: f.website || undefined,
        ...(projectId ? { projectId } : {}),
        ...(propertyId ? { propertyId } : {}),
        ...(mode === 'visit' ? { visitAt: f.when ? new Date(f.when).toISOString() : undefined } : { alert: { purpose: f.purpose, ...(f.propertyType ? { propertyTypes: [f.propertyType] } : {}), ...(f.society ? { societies: [f.society] } : {}), ...(f.maxBudget ? { maxBudget: Number(f.maxBudget) } : {}) } }),
      }),
  });
  if (send.isSuccess) return <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">{mode === 'visit' ? t('buyer.visitThanks') : t('buyer.alertThanks')}</p>;
  const submit = (e: FormEvent) => (e.preventDefault(), send.mutate());
  return (
    <form onSubmit={submit} className="space-y-2">
      <Segmented value={mode} onChange={setMode} options={[{ value: 'visit', label: <span className="inline-flex items-center gap-1"><CalendarClock className="h-4 w-4" />{t('buyer.bookVisit')}</span> }, { value: 'alert', label: <span className="inline-flex items-center gap-1"><Bell className="h-4 w-4" />{t('buyer.alertMe')}</span> }]} />
      <Input aria-label={t('site.yourName')} placeholder={t('site.yourName')} required minLength={2} value={f.name} onChange={set('name')} />
      <Input aria-label={t('site.yourPhone')} placeholder={t('site.yourPhone')} required inputMode="tel" value={f.phone} onChange={set('phone')} />
      <Input aria-label={t('common.email')} type="email" required={mode === 'alert'} placeholder={mode === 'alert' ? t('common.email') : `${t('common.email')} (${t('site.optional')})`} value={f.email} onChange={set('email')} />
      {mode === 'visit' ? (
        <Input label={t('buyer.when')} type="datetime-local" required value={f.when} onChange={set('when')} />
      ) : (
        <>
          <Select aria-label={t('buyer.lookingTo')} options={purposes} value={f.purpose} onChange={set('purpose')} />
          <Select aria-label={t('property.type')} placeholder={`${t('property.type')}: ${t('common.all')}`} options={types} value={f.propertyType} onChange={set('propertyType')} />
          <Input aria-label={t('buyer.society')} placeholder={t('buyer.society')} value={f.society} onChange={set('society')} />
          <Input aria-label={t('buyer.maxBudget')} placeholder={t('buyer.maxBudget')} type="number" value={f.maxBudget} onChange={set('maxBudget')} />
        </>
      )}
      <Textarea aria-label={t('site.message')} placeholder={t('site.message')} rows={2} value={f.message} onChange={set('message')} />
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" value={f.website} onChange={set('website')} />
      {send.isError && <p className="text-sm text-red-600">{errorText(send.error, t('site.sendFailed'))}</p>}
      <Button type="submit" className="w-full" loading={send.isPending} icon={<Send className="h-4 w-4" />}>{mode === 'visit' ? t('buyer.requestVisit') : t('buyer.subscribe')}</Button>
      <p className="text-2xs text-muted">{t('site.privacy')}</p>
    </form>
  );
}

export function Calculators({ price, rent }: { price: number; rent?: boolean }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'loan' | 'plan' | 'afford' | 'yield'>(rent ? 'yield' : 'loan');
  const [v, setV] = useState({ price: String(price || ''), down: '20', rate: '13', years: '15', possession: '10', months: '36', every: '3', income: '', emis: '0', rent: '', costs: '' });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const n = (k: keyof typeof v) => Number(v[k]) || 0;
  const loan = mortgagePayment(n('price') * (1 - n('down') / 100), n('rate'), n('years'));
  const plan = installmentPreview(n('price'), n('down'), n('possession'), n('months'), n('every'));
  const aff = affordability(n('income'), n('emis'), n('rate'), n('years'));
  const y = rentalYield(n('price'), n('rent'), n('costs'));
  const row = (label: string, value: string, strong = false) => <p className="flex justify-between gap-2 text-sm"><span className="text-muted">{label}</span><span className={`ltr-nums ${strong ? 'font-bold' : ''}`}>{value}</span></p>;
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 font-semibold"><Calculator className="h-4 w-4" />{t('buyer.calculators')}</p>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'loan', label: t('buyer.loan') }, { value: 'plan', label: t('buyer.plan') }, { value: 'afford', label: t('buyer.afford') }, { value: 'yield', label: t('buyer.yield') }]} />
      {tab !== 'afford' && <Input label={t('buyer.price')} type="number" value={v.price} onChange={set('price')} />}
      {tab === 'loan' && (
        <>
          <div className="grid grid-cols-3 gap-2"><Input label={t('buyer.downPct')} type="number" value={v.down} onChange={set('down')} /><Input label={t('buyer.ratePct')} type="number" step="0.1" value={v.rate} onChange={set('rate')} /><Input label={t('buyer.years')} type="number" value={v.years} onChange={set('years')} /></div>
          {row(t('buyer.monthly'), formatPkr(loan.monthly), true)}
          {row(t('buyer.totalInterest'), formatPkr(loan.totalInterest))}
          {row(t('buyer.totalPaid'), formatPkr(loan.totalPaid + n('price') * (n('down') / 100)))}
        </>
      )}
      {tab === 'plan' && (
        <>
          <div className="grid grid-cols-2 gap-2"><Input label={t('buyer.downPct')} type="number" value={v.down} onChange={set('down')} /><Input label={t('buyer.possessionPct')} type="number" value={v.possession} onChange={set('possession')} /><Input label={t('buyer.months')} type="number" value={v.months} onChange={set('months')} /><Input label={t('buyer.everyMonths')} type="number" value={v.every} onChange={set('every')} /></div>
          {row(t('buyer.downPayment'), formatPkr(plan.down))}
          {row(t('buyer.eachInstallment', { count: plan.count }), formatPkr(plan.installment), true)}
          {row(t('buyer.onPossession'), formatPkr(plan.possession))}
        </>
      )}
      {tab === 'afford' && (
        <>
          <div className="grid grid-cols-2 gap-2"><Input label={t('buyer.income')} type="number" value={v.income} onChange={set('income')} /><Input label={t('buyer.emis')} type="number" value={v.emis} onChange={set('emis')} /><Input label={t('buyer.ratePct')} type="number" value={v.rate} onChange={set('rate')} /><Input label={t('buyer.years')} type="number" value={v.years} onChange={set('years')} /></div>
          {row(t('buyer.maxInstallment'), formatPkr(aff.maxInstallment))}
          {row(t('buyer.maxLoan'), formatPkr(aff.maxLoan), true)}
          <p className="text-xs text-muted">{t('buyer.affordHint')}</p>
        </>
      )}
      {tab === 'yield' && (
        <>
          <div className="grid grid-cols-2 gap-2"><Input label={t('buyer.monthlyRent')} type="number" value={v.rent} onChange={set('rent')} /><Input label={t('buyer.yearlyCosts')} type="number" value={v.costs} onChange={set('costs')} /></div>
          {row(t('buyer.grossYield'), `${y.grossPct}%`, true)}
          {row(t('buyer.netYield'), `${y.netPct}%`)}
          {row(t('buyer.payback'), y.paybackYears ? t('buyer.yearsN', { n: y.paybackYears }) : '—')}
        </>
      )}
      <p className="text-2xs text-muted">{t('buyer.calcDisclaimer')}</p>
    </div>
  );
}

/* ═════════════ Portal additions: units, repairs, portfolio ═════════════ */

export interface PortalUnits { _id: string; project: { name: string; code: string; status: string; possessionDate?: string | null; progressPct: number; location: string } | null; unit: string; status: string; fileNo?: string | null; size?: number | null; sizeUnit?: string | null; price: number; bookedAt?: string | null; allotmentNo?: string | null; possessionAt?: string | null; milestones: PublicProject['milestones'] }
export interface PortalTicket { _id: string; ticketNo: string; title: string; category: string; priority: string; status: string; createdAt: string; closedAt?: string | null; property?: string; cost?: number | null; updates: { at: string; text: string }[] }
export interface PortalPortfolio { ref: string; value: number; monthlyRent: number; occupied: boolean; collected: number; maintenance: number; grossYieldPct: number }

export function PortalUnitsCard({ units }: { units: PortalUnits[] }) {
  const { t } = useTranslation();
  if (!units.length) return null;
  return (
    <>
      {units.map((u) => (
        <Card key={u._id} title={<span className="inline-flex items-center gap-2"><Building className="h-4 w-4" />{u.project?.name} · <span className="ltr-nums">{u.unit}</span></span>} actions={<Badge color="blue">{t(`enums.unitStatus.${u.status}`, { defaultValue: u.status })}</Badge>}>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {u.fileNo && <div><p className="text-xs text-muted">{t('proj.fileNo')}</p><p className="ltr-nums">{u.fileNo}</p></div>}
            <div><p className="text-xs text-muted">{t('proj.agreedPrice')}</p><p className="ltr-nums font-semibold">{formatPkr(u.price)}</p></div>
            {u.allotmentNo && <div><p className="text-xs text-muted">{t('proj.allotment')}</p><p className="ltr-nums">{u.allotmentNo}</p></div>}
            {u.project?.possessionDate && <div><p className="text-xs text-muted">{t('proj.possessionDate')}</p><p>{formatDate(u.project.possessionDate)}</p></div>}
          </div>
          {u.project && <div className="mt-3 flex items-center gap-2 text-sm"><HardHat className="h-4 w-4 text-muted" />{t('buyer.construction')}<Bar pct={u.project.progressPct} /><span className="ltr-nums font-semibold">{u.project.progressPct}%</span></div>}
          {!!u.milestones.length && (
            <ul className="mt-2 space-y-1 text-xs">{u.milestones.map((m) => <li key={m.title}><span className="font-medium">{m.title}</span> · <span className="ltr-nums">{m.progressPct}%</span>{m.latest ? <span className="text-muted"> — {formatDate(m.latest.date)}: {m.latest.note}</span> : null}</li>)}</ul>
          )}
        </Card>
      ))}
    </>
  );
}

export function PortalRepairs({ token, kind, tickets, leases, units, properties, onSent }: { token: string; kind: 'CLIENT' | 'OWNER'; tickets: PortalTicket[]; leases: { _id: string; leaseNo: string; status: string; property?: { ref?: string } | null }[]; units: PortalUnits[]; properties: { _id: string; ref: string }[]; onSent(): void }) {
  const { t } = useTranslation();
  const categories = useEnumOptions('maintenanceCategory', MAINTENANCE_CATEGORIES);
  const priorities = useEnumOptions('maintenancePriority', MAINTENANCE_PRIORITIES);
  const targets = kind === 'CLIENT'
    ? [...leases.filter((l) => l.status === 'ACTIVE').map((l) => ({ value: `lease:${l._id}`, label: `${l.leaseNo}${l.property?.ref ? ` · ${l.property.ref}` : ''}` })), ...units.map((u) => ({ value: `unit:${u._id}`, label: `${u.project?.name ?? ''} ${u.unit}` }))]
    : properties.map((p) => ({ value: `property:${p._id}`, label: p.ref }));
  const [f, setF] = useState({ target: targets[0]?.value ?? '', title: '', description: '', category: 'GENERAL', priority: 'NORMAL' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const send = useMutation({
    mutationFn: () => {
      const [k, id] = f.target.split(':');
      return pub.post(`/portal/${token}/maintenance`, { title: f.title, description: f.description || undefined, category: f.category, priority: f.priority, ...(k === 'lease' ? { leaseId: id } : k === 'unit' ? { unitId: id } : { propertyId: id }) });
    },
    onSuccess: () => { setF((x) => ({ ...x, title: '', description: '' })); onSent(); },
  });
  if (!targets.length && !tickets.length) return null;
  return (
    <Card title={<span className="inline-flex items-center gap-2"><Wrench className="h-4 w-4" />{t('buyer.repairs')}</span>}>
      {!!tickets.length && (
        <ul className="mb-3 divide-y divide-line text-sm">
          {tickets.map((x) => (
            <li key={x._id} className="py-2">
              <div className="flex flex-wrap items-center gap-2"><span className="ltr-nums font-medium">{x.ticketNo}</span><span>{x.title}</span>{x.property && <span className="text-xs text-muted">{x.property}</span>}<Badge className="ms-auto" color={x.status === 'CLOSED' || x.status === 'RESOLVED' ? 'green' : 'amber'}>{t(`enums.maintenanceStatus.${x.status}`, { defaultValue: x.status })}</Badge></div>
              {x.cost != null && <p className="ltr-nums text-xs text-muted">{t('mnt.actual')}: {formatPkr(x.cost)}</p>}
              {x.updates.map((u, i) => <p key={i} className="text-xs text-muted">{formatDate(u.at)} — {u.text}</p>)}
            </li>
          ))}
        </ul>
      )}
      {!!targets.length && (send.isSuccess ? <p className="text-sm text-emerald-700">{t('buyer.repairSent')}</p> : (
        <form onSubmit={(e) => (e.preventDefault(), send.mutate())} className="grid gap-2 sm:grid-cols-2">
          <Select aria-label={t('buyer.where')} options={targets} value={f.target} onChange={set('target')} wrapperClassName="sm:col-span-2" />
          <Input aria-label={t('mnt.problem')} placeholder={t('buyer.whatsWrong')} required minLength={3} value={f.title} onChange={set('title')} wrapperClassName="sm:col-span-2" />
          <Select aria-label={t('mnt.category')} options={categories} value={f.category} onChange={set('category')} />
          <Select aria-label={t('mnt.priority')} options={priorities} value={f.priority} onChange={set('priority')} />
          <Textarea aria-label={t('mnt.details')} placeholder={t('mnt.details')} rows={2} value={f.description} onChange={set('description')} wrapperClassName="sm:col-span-2" />
          {send.isError && <p className="text-sm text-red-600 sm:col-span-2">{errorText(send.error, t('site.sendFailed'))}</p>}
          <Button type="submit" loading={send.isPending} icon={<Wrench className="h-4 w-4" />} className="sm:col-span-2">{t('buyer.reportRepair')}</Button>
        </form>
      ))}
    </Card>
  );
}

export function PortalPortfolio({ rows }: { rows: PortalPortfolio[] }) {
  const { t } = useTranslation();
  if (!rows.length) return null;
  const total = rows.reduce((s, r) => s + r.value, 0);
  const rent = rows.reduce((s, r) => s + r.monthlyRent, 0);
  return (
    <Card title={t('buyer.portfolio')}>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div><p className="ltr-nums text-lg font-bold">{formatPkr(total)}</p><p className="text-xs text-muted">{t('buyer.value')}</p></div>
        <div><p className="ltr-nums text-lg font-bold">{formatPkr(rent)}</p><p className="text-xs text-muted">{t('buyer.rentPerMonth')}</p></div>
        <div><p className="ltr-nums text-lg font-bold">{total ? Math.round(((rent * 12) / total) * 1000) / 10 : 0}%</p><p className="text-xs text-muted">{t('buyer.grossYield')}</p></div>
      </div>
      <table className="w-full text-sm">
        <thead className="text-xs text-muted"><tr><th className="py-1 text-start">#</th><th className="py-1 text-end">{t('buyer.value')}</th><th className="py-1 text-end">{t('buyer.rentPerMonth')}</th><th className="py-1 text-end">{t('portal.collected')}</th><th className="py-1 text-end">{t('ops.maintenance')}</th><th className="py-1 text-end">{t('buyer.grossYield')}</th></tr></thead>
        <tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.ref}><td className="ltr-nums py-1">{r.ref}</td><td className="ltr-nums py-1 text-end">{formatPkr(r.value)}</td><td className="ltr-nums py-1 text-end">{r.occupied ? formatPkr(r.monthlyRent) : t('buyer.vacant')}</td><td className="ltr-nums py-1 text-end">{formatPkr(r.collected)}</td><td className="ltr-nums py-1 text-end">{formatPkr(r.maintenance)}</td><td className="ltr-nums py-1 text-end">{r.grossYieldPct}%</td></tr>)}</tbody>
      </table>
      <p className="mt-2 text-2xs text-muted">{t('buyer.portfolioHint')}</p>
    </Card>
  );
}

/* ═════════════ Channel partner portal ═════════════ */

interface PartnerView {
  business: { name: string; phone?: string | null; currency?: string };
  partner: { name: string; firmName?: string | null; partnerNo: string; commissionPct?: number | null };
  projects: { _id: string; name: string; code: string; type: string; status: string; location: string; possessionDate?: string | null; progressPct: number; standing: 'APPROVED' | 'PENDING' | 'WARNING'; coverUrl?: string | null; commissionPct: number; leadProtectionDays: number; available: number; unitTypes: { _id: string; name: string; size: number; sizeUnit: string; basePrice: number; available: number; from: number | null }[]; paymentPlans: PublicProject['paymentPlans'] }[];
  leads: { _id: string; name: string; mobile: string; status: string; protectedUntil: string; project: string; createdAt: string }[];
  bookings: { _id: string; project: string; unit: string; status: string; bookedAt?: string | null; price: number; commission: { pct: number; amount: number; status: string } | null }[];
}

export function PartnerPortalPage() {
  const { t } = useTranslation();
  const { token = '' } = useParams();
  const size = useSizeLabel();
  const q = useQuery({ queryKey: ['partner-portal', token], queryFn: () => get<PartnerView>(`/partner/${token}`), retry: false });
  const [f, setF] = useState({ projectId: '', name: '', mobileNumber: '', notes: '' });
  const reg = useMutation({ mutationFn: () => pub.post<{ data: { duplicate: boolean; protectedUntil: string } }>(`/partner/${token}/leads`, { ...f, notes: f.notes || undefined }), onSuccess: () => { setF((x) => ({ ...x, name: '', mobileNumber: '', notes: '' })); void q.refetch(); } });
  useEffect(() => { document.title = t('partnerPortal.title'); }, [t]);
  if (q.isError) return <Missing message={errorText(q.error, t('portal.invalid'))} />;
  if (!q.data) return <Shell><div className="h-64 animate-pulse rounded-xl bg-surface-2" /></Shell>;
  const v = q.data;
  const earned = v.bookings.reduce((s, b) => s + (b.commission && b.commission.status !== 'CANCELLED' ? b.commission.amount : 0), 0);
  const paid = v.bookings.reduce((s, b) => s + (b.commission?.status === 'PAID' ? b.commission.amount : 0), 0);
  return (
    <Shell site={{ slug: '', name: v.business.name, tagline: t('partnerPortal.title'), phone: v.business.phone ?? null, whatsapp: null }}>
      <div className="hero-spectrum relative mb-6 overflow-hidden rounded-[2rem] p-6 text-white shadow-pop sm:p-8">
        <span className="pointer-events-none absolute -end-10 -top-16 h-56 w-56 rounded-full bg-yellow-300/30 blur-3xl [animation:blob_16s_ease-in-out_infinite]" />
        <p className="relative text-xs font-bold uppercase tracking-[0.14em] text-yellow-200">{t('partnerPortal.title')}</p>
        <h1 className="relative mt-1 text-3xl font-extrabold">{t('portal.hello', { name: v.partner.name })}</h1>
        <p className="relative mt-1 text-sm text-white/85">{t('partnerPortal.intro', { business: v.business.name })} <span className="ltr-nums">{v.partner.partnerNo}</span></p>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="metric card card-interactive relative overflow-hidden p-5 text-center"><p className="text-2xl font-extrabold">{v.bookings.length}</p><p className="text-xs text-muted">{t('partner.bookings')}</p></div>
        <div className="metric card card-interactive relative overflow-hidden p-5 text-center"><p className="ltr-nums text-2xl font-extrabold">{formatPkr(earned)}</p><p className="text-xs text-muted">{t('partnerPortal.earned')}</p></div>
        <div className="metric card card-interactive relative overflow-hidden p-5 text-center"><p className="ltr-nums text-2xl font-extrabold text-emerald-600">{formatPkr(paid)}</p><p className="text-xs text-muted">{t('partner.paid')}</p></div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {!v.projects.length && <EmptyState title={t('partnerPortal.noProjects')} />}
          {v.projects.map((p) => (
            <Card key={p._id} title={<span className="flex flex-wrap items-center gap-2">{p.name}<StandingNote standing={p.standing} /></span>} actions={<Badge color="green">{t('buyer.availableN', { n: p.available })}</Badge>}>
              <p className="text-sm text-muted">{[t(`enums.projectType.${p.type}`), p.location].filter(Boolean).join(' · ')} · {t('partnerPortal.commission', { pct: p.commissionPct })} · {t('partnerPortal.protection', { days: p.leadProtectionDays })}</p>
              <div className="mt-2 flex items-center gap-2 text-xs"><HardHat className="h-3.5 w-3.5" /><Bar pct={p.progressPct} /><span className="ltr-nums">{p.progressPct}%</span></div>
              <table className="mt-3 w-full text-sm"><tbody className="divide-y divide-line">{p.unitTypes.map((u) => <tr key={u._id}><td className="py-1">{u.name}</td><td className="py-1 text-muted">{size(u.size, u.sizeUnit)}</td><td className="ltr-nums py-1 text-end">{formatPkr(u.from ?? u.basePrice)}</td><td className="ltr-nums py-1 text-end">{u.available ? <span className="text-emerald-700">{u.available}</span> : <span className="text-muted">{t('buyer.soldOut')}</span>}</td></tr>)}</tbody></table>
              {!!p.paymentPlans.length && <p className="mt-2 text-xs text-muted">{t('buyer.paymentPlans')}: {p.paymentPlans.map((pl) => pl.name).join(' · ')}</p>}
            </Card>
          ))}
          <Card title={t('partnerPortal.myBookings')} bodyClassName="!p-0">
            {!v.bookings.length ? <p className="p-4 text-sm text-muted">{t('partner.noBookings')}</p> : (
              <table className="w-full text-sm"><tbody className="divide-y divide-line">{v.bookings.map((b) => <tr key={b._id}><td className="px-4 py-2">{b.project}</td><td className="ltr-nums px-4 py-2">{b.unit}</td><td className="ltr-nums px-4 py-2 text-end">{formatPkr(b.price)}</td><td className="ltr-nums px-4 py-2 text-end">{b.commission ? `${formatPkr(b.commission.amount)} (${b.commission.pct}%)` : '—'}</td><td className="px-4 py-2 text-end">{b.commission && <Badge color={b.commission.status === 'PAID' ? 'green' : 'amber'}>{t(`enums.payoutStatusPartner.${b.commission.status}`, { defaultValue: b.commission.status })}</Badge>}</td></tr>)}</tbody></table>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title={<span className="inline-flex items-center gap-2"><UserPlus className="h-4 w-4" />{t('partner.registerBuyer')}</span>}>
            {reg.isSuccess && <p className="mb-2 rounded bg-emerald-50 p-2 text-sm text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">{reg.data?.data.data.duplicate ? t('partner.alreadyRegistered') : t('partnerPortal.registeredUntil', { date: formatDate(reg.data?.data.data.protectedUntil) })}</p>}
            <form onSubmit={(e) => (e.preventDefault(), reg.mutate())} className="space-y-2">
              <Select aria-label={t('nav.projects')} placeholder={t('nav.projects')} options={v.projects.map((p) => ({ value: p._id, label: p.name }))} value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })} required />
              <Input aria-label={t('proj.buyer')} placeholder={t('proj.buyer')} required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              <Input aria-label={t('common.mobile')} placeholder={t('common.mobile')} required inputMode="tel" value={f.mobileNumber} onChange={(e) => setF({ ...f, mobileNumber: e.target.value })} />
              <Textarea aria-label={t('common.notes')} placeholder={t('common.notes')} rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
              {reg.isError && <p className="text-sm text-red-600">{errorText(reg.error, t('site.sendFailed'))}</p>}
              <Button type="submit" className="w-full" loading={reg.isPending}>{t('partner.register')}</Button>
              <p className="text-2xs text-muted">{t('partner.protectionExplained')}</p>
            </form>
          </Card>
          <Card title={t('partner.leads')} bodyClassName="!p-0">
            {!v.leads.length ? <p className="p-4 text-sm text-muted">{t('partner.noLeads')}</p> : (
              <ul className="divide-y divide-line text-sm">{v.leads.map((l) => <li key={l._id} className="px-4 py-2"><p className="flex items-center gap-2"><span className="font-medium">{l.name}</span><span className="ltr-nums text-xs text-muted">{l.mobile}</span><Badge className="ms-auto" color={l.status === 'BOOKED' ? 'green' : l.status === 'EXPIRED' || l.status === 'REJECTED' ? 'gray' : 'blue'}>{t(`enums.partnerLeadStatus.${l.status}`, { defaultValue: l.status })}</Badge></p><p className="text-xs text-muted">{l.project} · {t('partner.protectedUntil', { date: formatDate(l.protectedUntil) })}</p></li>)}</ul>
            )}
          </Card>
        </div>
      </div>
    </Shell>
  );
}
