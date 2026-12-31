import { useMemo, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import {
  BadgeCheck, Bell, CalendarDays, CheckCircle2, Circle, Download, FileText, KeyRound, Landmark, Mail, MessageCircle, Plus, Printer, Search, Send, Star, Upload,
} from 'lucide-react';
import { Avatar, Badge, Button, Card, Drawer, Input, MetricTile, Modal, PageHeader, Table, Tabs, Textarea, type BadgeColor, type Column } from '@/components/ui';
import { formatDate, formatPkr } from '@/lib/format';
import { toast } from '@/store/toast';
import * as S from './sample';

// ── Shared pieces ────────────────────────────────────────────────────────────

const human = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const TONE: Record<string, BadgeColor> = {
  AVAILABLE: 'green', HELD: 'amber', BOOKED: 'blue', ALLOTTED: 'purple', BLOCKED: 'gray',
  CONFIRMED: 'green', PENDING_PAYMENT: 'amber', NEW: 'blue', APPROVAL: 'amber', APPROVED: 'green', REFUND_SCHEDULED: 'blue', NOTICE_SENT: 'red',
  NOC_ISSUED: 'green', DOCS_PENDING: 'amber', SENT: 'blue', SIGNED: 'green', DELIVERED: 'green', ISSUED: 'blue', VERIFIED: 'green', REVIEW: 'amber', MISSING: 'red',
  HANDED_OVER: 'green', READY: 'blue', NOT_READY: 'amber', OPEN: 'red', IN_PROGRESS: 'amber', FIXED: 'green', HIGH: 'red', MEDIUM: 'amber', LOW: 'gray',
  RFQ_SENT: 'blue', DRAFT: 'gray', PARTLY_RECEIVED: 'amber', RECEIVED: 'green', BILLED: 'purple', MUTATED: 'green', REGISTRY: 'blue', TOKEN: 'amber', NEGOTIATION: 'gray',
  MATCHED: 'green', SUGGESTED: 'amber', UNMATCHED: 'red', IN_HAND: 'blue', DEPOSITED: 'green', BOUNCED: 'red', OVERDUE: 'red', PAID: 'green', TO_DEPOSIT: 'amber', COLLECTED: 'blue',
  IN_FIELD: 'blue', IN_OFFICE: 'green', LEAVE: 'gray',
};
export const Status = ({ s }: { s: string }) => <Badge color={TONE[s] ?? 'gray'}>{human(s)}</Badge>;
const money = (n: number) => <span className="ltr-nums">{formatPkr(n)}</span>;
// Sample rows are plain literals; columns read them loosely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
const col = (key: string, header: ReactNode, render: (r: Row) => ReactNode, className?: string): Column<Row> => ({ key, header, render, className });
const saved = (what = 'Saved') => toast.info(`${what} (preview)`, 'Release 2 shows the screens with sample data. Saving is switched on in release 3.');

function NewBadge() {
  return <span className="rounded-full bg-brand-50 px-2 py-0.5 text-2xs font-bold uppercase tracking-wider text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">New</span>;
}
function Header({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  return <PageHeader eyebrow={<span className="inline-flex items-center gap-2">Enterprise suite <NewBadge /></span>} title={title} subtitle={subtitle} actions={actions} />;
}
function Kpis({ items }: { items: [string, ReactNode, ('default' | 'good' | 'warn' | 'bad' | 'brand')?][] }) {
  return <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">{items.map(([l, v, t]) => <MetricTile key={l} label={l} value={v} tone={t} />)}</div>;
}
function Bar({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'good' | 'warn' | 'bad' }) {
  const c = { brand: 'bg-brand-500', good: 'bg-emerald-500', warn: 'bg-amber-500', bad: 'bg-red-500' }[tone];
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.06] dark:bg-white/[0.08]"><div className={clsx('h-full rounded-full', c)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>;
}
function Check({ ok }: { ok: boolean }) {
  return ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Done" /> : <Circle className="h-4 w-4 text-subtle" aria-label="Pending" />;
}

/** A form dialog: fields are shown, saving is simulated. */
function FormDialog({ open, onClose, title, fields, cta = 'Save' }: { open: boolean; onClose(): void; title: string; fields: (string | [string, 'textarea' | 'date' | 'number'])[]; cta?: string }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => (saved(cta), onClose())}>{cta}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((f) => {
          const [label, kind] = typeof f === 'string' ? [f, 'text'] : f;
          return kind === 'textarea' ? <Textarea key={label} label={label} rows={3} wrapperClassName="sm:col-span-2" /> : <Input key={label} label={label} type={kind} />;
        })}
      </div>
    </Modal>
  );
}
function useDialog() {
  const [open, setOpen] = useState<string | null>(null);
  return { open, show: (k: string) => setOpen(k), close: () => setOpen(null) };
}

// ── Sales desk ───────────────────────────────────────────────────────────────

const UNIT_BG: Record<S.UnitStatus, string> = {
  AVAILABLE: 'bg-emerald-500/15 text-emerald-800 ring-emerald-500/30 dark:text-emerald-200',
  HELD: 'bg-amber-500/15 text-amber-800 ring-amber-500/30 dark:text-amber-200',
  BOOKED: 'bg-sky-500/15 text-sky-800 ring-sky-500/30 dark:text-sky-200',
  ALLOTTED: 'bg-violet-500/15 text-violet-800 ring-violet-500/30 dark:text-violet-200',
  BLOCKED: 'bg-slate-500/15 text-slate-600 ring-slate-500/30 dark:text-slate-300',
};

export function SalesDeskPage() {
  const [tab, setTab] = useState('board');
  const [unit, setUnit] = useState<S.Unit | null>(null);
  const [filter, setFilter] = useState<S.UnitStatus | ''>('');
  const d = useDialog();
  const count = (s: S.UnitStatus) => S.UNITS.filter((u) => u.status === s).length;
  const sold = S.UNITS.filter((u) => u.status === 'BOOKED' || u.status === 'ALLOTTED');
  return (
    <>
      <Header
        title="Sales desk"
        subtitle="Live inventory for Yousuf Residencia: holds, bookings, allocations to agents and partners, cancellations, swaps, letters and KYC."
        actions={<><Button variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => d.show('eoi')}>New EOI</Button><Button icon={<Plus className="h-4 w-4" />} onClick={() => d.show('book')}>New booking</Button></>}
      />
      <Kpis items={[['Units available', `${count('AVAILABLE')} / ${S.UNITS.length}`, 'good'], ['On hold (expiring)', count('HELD'), 'warn'], ['Sold (booked + allotted)', sold.length, 'brand'], ['Sales value', formatPkr(sold.reduce((s, u) => s + u.price, 0))]]} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'board', label: 'Inventory board' }, { value: 'eoi', label: 'EOI & pre-launch', count: S.EOI.length }, { value: 'alloc', label: 'Allocations' },
          { value: 'cancel', label: 'Cancellations & refunds', count: S.CANCELLATIONS.length }, { value: 'swap', label: 'Swaps & transfers' }, { value: 'letters', label: 'Letters' }, { value: 'kyc', label: 'KYC' },
        ]}
      />
      <div className="mt-5">
        {tab === 'board' && (
          <Card
            title="Yousuf Residencia — units by block"
            actions={
              <div className="flex flex-wrap gap-1.5">
                {(['', 'AVAILABLE', 'HELD', 'BOOKED', 'ALLOTTED', 'BLOCKED'] as const).map((s) => (
                  <button key={s} type="button" onClick={() => setFilter(s)} className={clsx('rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset', filter === s ? 'bg-ink text-canvas ring-ink' : s ? UNIT_BG[s] : 'ring-line text-muted')}>
                    {s ? `${human(s)} · ${count(s)}` : 'All'}
                  </button>
                ))}
              </div>
            }
          >
            {['A', 'B'].map((b) => (
              <div key={b} className="mb-5 last:mb-0">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Block {b}</p>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-8 lg:grid-cols-[repeat(16,minmax(0,1fr))]">
                  {S.UNITS.filter((u) => u.block === b).map((u) => (
                    <button
                      key={u._id}
                      type="button"
                      onClick={() => setUnit(u)}
                      title={`${u.no} · ${u.type} · ${human(u.status)}`}
                      className={clsx('rounded-lg px-1 py-2 text-center text-xs font-semibold ring-1 ring-inset transition hover:scale-105', UNIT_BG[u.status], filter && filter !== u.status && 'opacity-20')}
                    >
                      {u.no.split('-')[1]}
                      <span className="block text-[10px] font-normal opacity-70">{u.size.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </Card>
        )}
        {tab === 'eoi' && (
          <Card title="Yousuf Heights — expressions of interest (balloting queue)" actions={<Button size="sm" variant="secondary" onClick={() => saved('Balloting started')}>Run balloting</Button>}>
            <Table rows={S.EOI} columns={[col('no', 'EOI', (r) => <span className="font-medium">{r.no}</span>), col('c', 'Client', (r) => r.client), col('p', 'Preference', (r) => r.preference), col('a', 'Token', (r) => money(r.amount)), col('g', 'Agent / partner', (r) => r.agent), col('d', 'Received', (r) => formatDate(r.at)), col('s', 'Status', (r) => <Status s={r.status} />)]} />
          </Card>
        )}
        {tab === 'alloc' && (
          <Card title="Inventory allocated to agents and channel partners" actions={<Button size="sm" onClick={() => d.show('alloc')}>Allocate units</Button>}>
            <Table
              rows={S.ALLOCATIONS}
              columns={[
                col('to', 'Allocated to', (r) => <span className="flex items-center gap-2"><Avatar name={r.to} size="sm" />{r.to}</span>), col('k', 'Type', (r) => r.kind), col('u', 'Units', (r) => r.units),
                col('s', 'Sold / target', (r) => <div className="w-32"><p className="mb-1 text-xs">{r.sold} sold · target {r.target}</p><Bar value={(r.sold / r.target) * 100} tone={r.sold >= r.target ? 'good' : 'brand'} /></div>),
                col('h', 'On hold', (r) => r.held), col('c', 'Commission', (r) => r.commission),
              ]}
            />
          </Card>
        )}
        {tab === 'cancel' && (
          <Card title="Cancellations and refunds" actions={<Button size="sm" variant="secondary" onClick={() => d.show('cancel')}>Start cancellation</Button>}>
            <Table rows={S.CANCELLATIONS} columns={[col('u', 'Unit', (r) => r.unit), col('c', 'Client', (r) => r.client), col('r', 'Reason', (r) => r.reason), col('p', 'Paid', (r) => money(r.paid)), col('d', 'Deduction', (r) => money(r.deduction)), col('f', 'Refund', (r) => <span className="font-semibold">{money(r.refund)}</span>), col('s', 'Status', (r) => <Status s={r.status} />)]} />
            <p className="mt-3 text-xs text-muted">Deduction follows the booking terms (10% of amount paid; full forfeiture after the third unpaid installment notice). Refunds go to approvals before payment.</p>
          </Card>
        )}
        {tab === 'swap' && (
          <Card title="Unit swaps and ownership transfers" actions={<Button size="sm" variant="secondary" onClick={() => d.show('swap')}>New swap / transfer</Button>}>
            <Table rows={S.SWAPS} columns={[col('k', 'Type', (r) => r.kind), col('f', 'From', (r) => r.from), col('t', 'To', (r) => r.to), col('c', 'Client / unit', (r) => r.client), col('d', 'Difference payable', (r) => (r.difference ? money(r.difference) : '—')), col('a', 'Date', (r) => formatDate(r.at)), col('s', 'Status', (r) => <Status s={r.status} />)]} />
          </Card>
        )}
        {tab === 'letters' && <LettersTab />}
        {tab === 'kyc' && (
          <Card title="Buyer KYC and documents">
            <Table rows={S.KYC} columns={[col('c', 'Client', (r) => r.client), col('n', 'CNIC', (r) => <span className="ltr-nums font-mono text-xs">{r.cnic}</span>), col('cc', 'CNIC copy', (r) => <Check ok={r.cnicCopy} />), col('p', 'Photo', (r) => <Check ok={r.photo} />), col('nm', 'Nominee', (r) => <Check ok={r.nominee} />), col('f', 'Tax filer (ATL)', (r) => (r.filer ? 'Filer' : 'Non-filer')), col('s', 'Status', (r) => <Status s={r.status} />)]} />
          </Card>
        )}
      </div>
      <Drawer
        open={!!unit}
        onClose={() => setUnit(null)}
        title={unit ? `Unit ${unit.no}` : ''}
        footer={unit && (
          <div className="flex flex-wrap justify-end gap-2">
            {unit.status === 'AVAILABLE' && <><Button variant="secondary" onClick={() => (saved('Held for 48 hours'), setUnit(null))}>Hold 48 h</Button><Button onClick={() => (setUnit(null), d.show('book'))}>Book</Button></>}
            {unit.status === 'HELD' && <><Button variant="secondary" onClick={() => (saved('Hold released'), setUnit(null))}>Release</Button><Button onClick={() => (setUnit(null), d.show('book'))}>Convert to booking</Button></>}
            {(unit.status === 'BOOKED' || unit.status === 'ALLOTTED') && <><Button variant="secondary" onClick={() => (setUnit(null), setTab('letters'))}>Letters</Button><Button variant="secondary" onClick={() => (setUnit(null), d.show('swap'))}>Swap / transfer</Button></>}
          </div>
        )}
      >
        {unit && (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {([['Status', <Status key="s" s={unit.status} />], ['Type', unit.type], ['Size', unit.size], ['Price', money(unit.price)], ['Buyer', unit.holder ?? '—'], ['Agent / partner', unit.agent ?? '—'], ['Hold expires', unit.holdUntil ? formatDate(unit.holdUntil) : '—'], ['Payment plan', '20% down · 36 monthly · 10% possession']] as [string, ReactNode][]).map(([k, v]) => (
              <div key={k} className="rounded-lg bg-ink/[0.03] p-3 dark:bg-white/[0.04]"><dt className="text-2xs uppercase tracking-wide text-muted">{k}</dt><dd className="mt-0.5 font-medium">{v}</dd></div>
            ))}
          </dl>
        )}
      </Drawer>
      <FormDialog open={d.open === 'book'} onClose={d.close} title="New booking" cta="Create booking" fields={['Unit', 'Client', 'Agent / partner', ['Down payment (PKR)', 'number'], 'Payment plan', ['Booking date', 'date'], ['Notes', 'textarea']]} />
      <FormDialog open={d.open === 'eoi'} onClose={d.close} title="New expression of interest" cta="Save EOI" fields={['Client', 'Project', 'Unit preference', ['Token amount (PKR)', 'number'], 'Agent / partner', ['Notes', 'textarea']]} />
      <FormDialog open={d.open === 'alloc'} onClose={d.close} title="Allocate units" cta="Allocate" fields={['Agent or partner', 'Units (e.g. A-20 to A-26)', ['Target', 'number'], 'Commission plan', ['Valid until', 'date']]} />
      <FormDialog open={d.open === 'cancel'} onClose={d.close} title="Start a cancellation" cta="Send for approval" fields={['Unit', 'Reason', ['Deduction (PKR)', 'number'], ['Refund date', 'date'], ['Notes', 'textarea']]} />
      <FormDialog open={d.open === 'swap'} onClose={d.close} title="Swap or transfer" cta="Send for approval" fields={['Type (swap / transfer)', 'Current unit or owner', 'New unit or owner', ['Transfer fee (PKR)', 'number'], ['Notes', 'textarea']]} />
    </>
  );
}

function LettersTab() {
  const [preview, setPreview] = useState<(typeof S.LETTERS)[number] | null>(null);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
      <Card title="Letters issued">
        <Table rows={S.LETTERS} onRowClick={setPreview} columns={[col('k', 'Letter', (r) => <span className="font-medium">{r.kind}</span>), col('u', 'Unit', (r) => r.unit), col('c', 'Client', (r) => r.client), col('ch', 'Sent by', (r) => r.channel), col('d', 'Date', (r) => formatDate(r.at)), col('s', 'Status', (r) => <Status s={r.status} />)]} />
      </Card>
      <Card title="Templates">
        <ul className="space-y-2 text-sm">
          {['Booking confirmation', 'Allotment letter', 'Demand letter (installment)', 'Demand letter (possession dues)', 'Reminder & final notice', 'Cancellation notice', 'Possession letter', 'Bank loan NOC', 'Transfer NOC', 'Welcome letter'].map((t) => (
            <li key={t} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-ink/[0.04]"><FileText className="h-4 w-4 text-brand-600" />{t}</li>
          ))}
        </ul>
        <Button variant="secondary" className="mt-3 w-full" onClick={() => saved('Batch demand letters queued')}>Generate this month's demand letters</Button>
      </Card>
      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview?.kind ?? ''} size="lg" footer={<><Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => saved('Sent to printer')}>Print</Button><Button icon={<Send className="h-4 w-4" />} onClick={() => (saved('Letter sent'), setPreview(null))}>Send to client</Button></>}>
        {preview && (
          <div className="rounded-xl bg-white p-6 text-sm leading-relaxed text-slate-800 ring-1 ring-slate-200">
            <p className="text-lg font-bold text-slate-900">Yousuf Estate &amp; Builders</p>
            <p className="text-xs text-slate-500">Gulshan-e-Iqbal, Karachi · +92 300 1234567</p>
            <p className="mt-4 text-xs text-slate-500">Ref: YR/{preview.unit}/{new Date(preview.at).getFullYear()} · {formatDate(preview.at)}</p>
            <p className="mt-3">Dear {preview.client},</p>
            <p className="mt-2 font-semibold">Subject: {preview.kind} — Unit {preview.unit}, Yousuf Residencia</p>
            <p className="mt-2">This letter confirms the {preview.kind.toLowerCase()} for unit {preview.unit} in Yousuf Residencia, Scheme 33, Karachi, against your booking and the payment plan agreed. Please keep it with your file documents and quote the reference above in all correspondence.</p>
            <p className="mt-2">Payments are accepted by bank transfer to Meezan Bank, account 0101-0123456789, or at our office against an official receipt.</p>
            <p className="mt-6">For Yousuf Estate &amp; Builders</p>
            <p className="mt-8 border-t border-slate-300 pt-1 text-xs text-slate-500">Authorised signatory</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ── Possession & handover ────────────────────────────────────────────────────

export function HandoverPage() {
  const [tab, setTab] = useState('ready');
  const d = useDialog();
  return (
    <>
      <Header title="Possession & handover" subtitle="Readiness of each allotted unit, snag lists with contractors, and the key handover schedule." actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => d.show('snag')}>Log a snag</Button>} />
      <Kpis items={[['Handed over', S.HANDOVER.filter((h) => h.status === 'HANDED_OVER').length, 'good'], ['Ready for handover', S.HANDOVER.filter((h) => h.status === 'READY').length, 'brand'], ['Open snags', S.SNAGS.filter((s) => s.status !== 'FIXED').length, 'warn'], ['Dues blocking possession', formatPkr(S.HANDOVER.reduce((s, h) => s + h.dues, 0)), 'bad']]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'ready', label: 'Readiness' }, { value: 'snags', label: 'Snag list', count: S.SNAGS.length }, { value: 'keys', label: 'Key handover' }]} />
      <div className="mt-5">
        {tab === 'ready' && (
          <Card title="Readiness checklist per unit">
            <Table rows={S.HANDOVER} columns={[col('u', 'Unit', (r) => <span className="font-medium">{r.unit}</span>), col('c', 'Owner', (r) => r.client), col('d', 'Dues clear', (r) => (r.dues ? <span className="text-red-600">{formatPkr(r.dues)} due</span> : <Check ok />)), col('doc', 'Documents', (r) => <Check ok={r.docs} />), col('i', 'Inspection', (r) => r.inspection), col('s', 'Open snags', (r) => r.snags), col('st', 'Status', (r) => <Status s={r.status} />)]} />
          </Card>
        )}
        {tab === 'snags' && (
          <Card title="Snags reported at inspection">
            <Table rows={S.SNAGS} columns={[col('u', 'Unit', (r) => r.unit), col('i', 'Item', (r) => <span className="font-medium">{r.item}</span>), col('a', 'Trade', (r) => r.area), col('sv', 'Severity', (r) => <Status s={r.severity} />), col('c', 'Contractor', (r) => r.contractor), col('d', 'Due', (r) => formatDate(r.due)), col('s', 'Status', (r) => <Status s={r.status} />)]} />
          </Card>
        )}
        {tab === 'keys' && (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {S.HANDOVER.filter((h) => h.status !== 'NOT_READY').map((h) => (
              <Card key={h._id}>
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10"><KeyRound className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">Unit {h.unit} · {h.client}</p>
                    <p className="text-xs text-muted">{formatDate(h.date)} · possession letter, utility meters, keys ×3, owner's manual</p>
                    <div className="mt-2"><Status s={h.status} /></div>
                  </div>
                </div>
                {h.status === 'READY' && <Button size="sm" className="mt-3 w-full" onClick={() => saved('Handover recorded with signature')}>Record handover</Button>}
              </Card>
            ))}
          </div>
        )}
      </div>
      <FormDialog open={d.open === 'snag'} onClose={d.close} title="Log a snag" cta="Assign to contractor" fields={['Unit', 'Trade', 'Item', 'Severity', 'Contractor', ['Due date', 'date'], ['Details', 'textarea']]} />
    </>
  );
}

// ── Procurement ──────────────────────────────────────────────────────────────

export function ProcurementPage() {
  const [tab, setTab] = useState('pr');
  const d = useDialog();
  const budget = S.BOQ.reduce((s, b) => s + b.budget, 0);
  const spent = S.BOQ.reduce((s, b) => s + b.spent, 0);
  return (
    <>
      <Header title="Procurement" subtitle="Purchase requests, orders, goods received, BOQ budget against actual, site stock and suppliers." actions={<><Button variant="secondary" onClick={() => d.show('pr')}>New request</Button><Button icon={<Plus className="h-4 w-4" />} onClick={() => d.show('po')}>New purchase order</Button></>} />
      <Kpis items={[['BOQ budget', formatPkr(budget)], ['Spent to date', formatPkr(spent), 'brand'], ['Cost to complete', formatPkr(budget - spent), 'warn'], ['Open purchase orders', S.PURCHASE_ORDERS.filter((p) => p.status !== 'BILLED' && p.status !== 'RECEIVED').length]]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'pr', label: 'Requests', count: S.PURCHASE_REQUESTS.length }, { value: 'po', label: 'Purchase orders' }, { value: 'boq', label: 'BOQ vs actual' }, { value: 'stock', label: 'Site stock' }, { value: 'sup', label: 'Suppliers' }]} />
      <div className="mt-5">
        {tab === 'pr' && <Card><Table rows={S.PURCHASE_REQUESTS} columns={[col('n', 'No.', (r) => <span className="font-medium">{r.no}</span>), col('i', 'Item', (r) => r.item), col('s', 'Site', (r) => r.site), col('b', 'Requested by', (r) => r.by), col('d', 'Needed by', (r) => formatDate(r.needed)), col('st', 'Status', (r) => <Status s={r.status} />)]} /></Card>}
        {tab === 'po' && <Card><Table rows={S.PURCHASE_ORDERS} columns={[col('n', 'PO', (r) => <span className="font-medium">{r.no}</span>), col('s', 'Supplier', (r) => r.supplier), col('i', 'Items', (r) => r.items), col('a', 'Amount', (r) => money(r.amount)), col('d', 'Delivery', (r) => formatDate(r.delivery)), col('r', 'Received', (r) => <div className="w-24"><p className="mb-1 text-xs">{r.received}%</p><Bar value={r.received} tone={r.received === 100 ? 'good' : 'brand'} /></div>), col('st', 'Status', (r) => <Status s={r.status} />)]} /></Card>}
        {tab === 'boq' && (
          <Card title="Yousuf Residencia — budget heads">
            <Table rows={S.BOQ} columns={[col('h', 'Head', (r) => <span className="font-medium">{r.head}</span>), col('b', 'Budget', (r) => money(r.budget)), col('c', 'Committed', (r) => money(r.committed)), col('s', 'Spent', (r) => money(r.spent)), col('p', 'Progress', (r) => <div className="w-36"><p className="mb-1 text-xs">{Math.round((r.spent / r.budget) * 100)}% spent</p><Bar value={(r.spent / r.budget) * 100} tone={r.committed > r.budget ? 'bad' : 'brand'} /></div>), col('ctc', 'To complete', (r) => money(r.budget - r.spent))]} />
          </Card>
        )}
        {tab === 'stock' && <Card><Table rows={S.STOCK} columns={[col('m', 'Material', (r) => <span className="font-medium">{r.material}</span>), col('h', 'In hand', (r) => `${r.inHand.toLocaleString()} ${r.unit}`), col('w', 'Issued this week', (r) => `${r.issuedWeek.toLocaleString()} ${r.unit}`), col('r', 'Reorder level', (r) => `${r.reorder.toLocaleString()} ${r.unit}`), col('s', 'Store', (r) => r.site), col('a', '', (r) => (r.inHand < r.reorder ? <Badge color="red">Reorder</Badge> : <Badge color="green">OK</Badge>))]} /></Card>}
        {tab === 'sup' && <Card><Table rows={S.SUPPLIERS} columns={[col('n', 'Supplier', (r) => <span className="font-medium">{r.name}</span>), col('c', 'Category', (r) => r.category), col('r', 'Rating', (r) => <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{r.rating}</span>), col('o', 'Open POs', (r) => r.open), col('s', 'Spend (project)', (r) => money(r.spend)), col('t', 'Terms', (r) => r.terms)]} /></Card>}
      </div>
      <FormDialog open={d.open === 'pr'} onClose={d.close} title="New purchase request" cta="Send for approval" fields={['Item', ['Quantity', 'number'], 'Site', 'BOQ head', ['Needed by', 'date'], ['Notes', 'textarea']]} />
      <FormDialog open={d.open === 'po'} onClose={d.close} title="New purchase order" cta="Issue PO" fields={['Supplier', 'Against request', 'Items', ['Amount (PKR)', 'number'], ['Delivery date', 'date'], 'Payment terms']} />
    </>
  );
}

// ── Land bank ────────────────────────────────────────────────────────────────

const LAND_STAGES = ['NEGOTIATION', 'TOKEN', 'REGISTRY', 'MUTATED'];
export function LandBankPage() {
  const d = useDialog();
  return (
    <>
      <Header title="Land bank" subtitle="Land acquisition from first negotiation to registry and mutation, with payments and title documents." actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => d.show('land')}>Add parcel</Button>} />
      <Kpis items={[['Parcels', S.LAND.length], ['Total area', `${S.LAND.reduce((s, l) => s + l.area, 0)} kanal`, 'brand'], ['Committed', formatPkr(S.LAND.reduce((s, l) => s + l.price, 0))], ['Paid to sellers', formatPkr(S.LAND.reduce((s, l) => s + l.paid, 0)), 'good']]} />
      <div className="mb-6 grid gap-3 md:grid-cols-4">
        {LAND_STAGES.map((st, i) => (
          <div key={st} className="card p-4">
            <p className="text-2xs font-semibold uppercase tracking-wide text-muted">{i + 1}. {human(st)}</p>
            {S.LAND.filter((l) => l.stage === st).map((l) => <p key={l._id} className="mt-2 rounded-lg bg-ink/[0.03] p-2 text-sm dark:bg-white/[0.04]"><span className="font-medium">{l.ref}</span> · {l.area} kanal<span className="block text-xs text-muted">{l.location}</span></p>)}
          </div>
        ))}
      </div>
      <Card title="Parcels">
        <Table rows={S.LAND} columns={[col('r', 'Ref', (r) => <span className="font-medium">{r.ref}</span>), col('l', 'Location', (r) => r.location), col('k', 'Khasra no.', (r) => r.khasra), col('a', 'Area', (r) => `${r.area} kanal`), col('o', 'Seller', (r) => r.owner), col('p', 'Paid / price', (r) => <div className="w-36"><p className="mb-1 text-xs ltr-nums">{formatPkr(r.paid)} / {formatPkr(r.price)}</p><Bar value={(r.paid / r.price) * 100} tone="good" /></div>), col('d', 'Title docs', (r) => `${r.docs} / 9`), col('s', 'Stage', (r) => <Status s={r.stage} />)]} />
        <p className="mt-3 text-xs text-muted">Title documents tracked: fard, sale agreement, CNICs, title search, NOC, registry deed, mutation, survey map, possession.</p>
      </Card>
      <FormDialog open={d.open === 'land'} onClose={d.close} title="Add land parcel" cta="Add parcel" fields={['Location', 'Khasra no.', ['Area (kanal)', 'number'], 'Seller', ['Agreed price (PKR)', 'number'], 'Stage', ['Notes', 'textarea']]} />
    </>
  );
}

// ── Accounts & books ─────────────────────────────────────────────────────────

export function BooksPage() {
  const [tab, setTab] = useState('coa');
  const [account, setAccount] = useState('1110');
  const d = useDialog();
  const sum = (t: string) => S.ACCOUNTS.filter((a) => a.type === t).reduce((s, a) => s + a.balance, 0);
  const tb = S.ACCOUNTS.filter((a) => a.level > 0 || a.balance);
  const debitSide = (t: string) => t === 'ASSET' || t === 'EXPENSE';
  const ledger = S.JOURNAL.flatMap((j) => j.lines.filter(([a]) => a.startsWith(account)).map(([, dr, cr]) => ({ _id: `${j._id}${dr}${cr}`, date: j.date, no: j.no, memo: j.memo, dr, cr })));
  return (
    <>
      <Header title="Accounts & books" subtitle="Double-entry books: chart of accounts, journal, ledgers, trial balance, bank reconciliation, cheques, payables, tax and owner statements." actions={<><Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => saved('Export ready')}>Export</Button><Button icon={<Plus className="h-4 w-4" />} onClick={() => d.show('jv')}>Journal entry</Button></>} />
      <Kpis items={[['Cash & bank', formatPkr(1_240_000 + 38_650_000 + 21_300_000), 'good'], ['Receivable (installments)', formatPkr(84_900_000), 'brand'], ['Payable (suppliers + commission)', formatPkr(14_820_000 + 3_460_000), 'warn'], ['Net income (this year)', formatPkr(sum('INCOME') - sum('EXPENSE')), 'good']]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'coa', label: 'Chart of accounts' }, { value: 'jv', label: 'Journal' }, { value: 'gl', label: 'Ledger' }, { value: 'tb', label: 'Trial balance' }, { value: 'bank', label: 'Bank reconciliation' }, { value: 'chq', label: 'Cheques (PDC)' }, { value: 'ap', label: 'Payables' }, { value: 'tax', label: 'Tax (WHT)' }, { value: 'own', label: 'Owner statements' }]} />
      <div className="mt-5">
        {tab === 'coa' && (
          <Card>
            <table className="w-full text-sm">
              <tbody>
                {S.ACCOUNTS.map((a) => (
                  <tr key={a.code} className="border-b border-line last:border-0">
                    <td className={clsx('py-2.5 ps-4', a.level === 0 && 'font-semibold')} style={{ paddingInlineStart: `${1 + a.level * 1.5}rem` }}><span className="me-3 font-mono text-xs text-muted">{a.code}</span>{a.name}</td>
                    <td className="py-2.5 text-xs text-muted">{human(a.type)}</td>
                    <td className="py-2.5 pe-4 text-end ltr-nums">{a.level ? formatPkr(a.balance) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
        {tab === 'jv' && (
          <div className="space-y-3">
            {S.JOURNAL.map((j) => (
              <Card key={j._id} title={<span>{j.no} · {j.memo}</span>} actions={<span className="text-xs text-muted">{formatDate(j.date)} · {j.by} · {j.source}</span>}>
                <table className="w-full text-sm">
                  <thead><tr className="text-2xs uppercase tracking-wide text-muted"><th className="pb-1 text-start">Account</th><th className="pb-1 text-end">Debit</th><th className="pb-1 text-end">Credit</th></tr></thead>
                  <tbody>{j.lines.map(([a, dr, cr]) => <tr key={a}><td className={clsx('py-1', cr && 'ps-6')}>{a}</td><td className="py-1 text-end ltr-nums">{dr ? formatPkr(dr) : ''}</td><td className="py-1 text-end ltr-nums">{cr ? formatPkr(cr) : ''}</td></tr>)}</tbody>
                </table>
              </Card>
            ))}
          </div>
        )}
        {tab === 'gl' && (
          <Card title="Account ledger" actions={<select className="input !h-9 !w-72" value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Account">{S.ACCOUNTS.filter((a) => a.level).map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}</select>}>
            {ledger.length ? <Table rows={ledger} columns={[col('d', 'Date', (r) => formatDate(r.date)), col('n', 'Voucher', (r) => r.no), col('m', 'Narration', (r) => r.memo), col('dr', 'Debit', (r) => (r.dr ? money(r.dr) : '')), col('cr', 'Credit', (r) => (r.cr ? money(r.cr) : ''))]} /> : <p className="py-8 text-center text-sm text-muted">No entries this week for this account.</p>}
          </Card>
        )}
        {tab === 'tb' && (
          <Card title="Trial balance — 31 December 2026">
            <Table
              rows={tb.map((a) => ({ ...a, _id: a.code }))}
              columns={[col('c', 'Code', (r) => <span className="font-mono text-xs">{r.code}</span>), col('n', 'Account', (r) => r.name), col('d', 'Debit', (r) => (debitSide(r.type) ? money(r.balance) : '')), col('cr', 'Credit', (r) => (!debitSide(r.type) ? money(r.balance) : ''))]}
            />
            <p className="mt-3 flex justify-end gap-8 border-t border-line pt-3 text-sm font-semibold ltr-nums">
              <span>Debit {formatPkr(tb.filter((a) => debitSide(a.type)).reduce((s, a) => s + a.balance, 0))}</span>
              <span>Credit {formatPkr(tb.filter((a) => !debitSide(a.type)).reduce((s, a) => s + a.balance, 0))}</span>
            </p>
          </Card>
        )}
        {tab === 'bank' && (
          <Card title="Meezan Bank & HBL — statement lines" actions={<Button size="sm" variant="secondary" icon={<Upload className="h-4 w-4" />} onClick={() => saved('Statement imported')}>Import statement</Button>}>
            <Table rows={S.BANK} columns={[col('d', 'Date', (r) => formatDate(r.date)), col('ds', 'Description', (r) => <span className="font-mono text-xs">{r.desc}</span>), col('a', 'Amount', (r) => <span className={clsx('ltr-nums', r.amount < 0 && 'text-red-600')}>{formatPkr(r.amount)}</span>), col('m', 'Matched to', (r) => r.matched || '—'), col('s', 'Status', (r) => <Status s={r.status} />), col('x', '', (r) => (r.status !== 'MATCHED' ? <Button size="sm" variant="secondary" onClick={() => saved('Matched')}>{r.status === 'SUGGESTED' ? 'Accept match' : 'Match'}</Button> : null))]} />
          </Card>
        )}
        {tab === 'chq' && <Card title="Post-dated cheques"><Table rows={S.CHEQUES} columns={[col('n', 'Cheque', (r) => <span className="font-mono text-xs">{r.no}</span>), col('b', 'Bank', (r) => r.bank), col('f', 'From', (r) => r.from), col('u', 'Unit', (r) => r.unit), col('a', 'Amount', (r) => money(r.amount)), col('d', 'Due', (r) => formatDate(r.due)), col('s', 'Status', (r) => <Status s={r.status} />)]} /></Card>}
        {tab === 'ap' && <Card title="Supplier bills"><Table rows={S.BILLS} columns={[col('n', 'Bill', (r) => r.no), col('s', 'Supplier', (r) => r.supplier), col('a', 'Amount', (r) => money(r.amount)), col('w', 'WHT deducted', (r) => money(r.wht)), col('p', 'Net payable', (r) => money(r.amount - r.wht)), col('d', 'Due', (r) => formatDate(r.due)), col('st', 'Status', (r) => <Status s={r.status} />)]} /></Card>}
        {tab === 'tax' && <Card title="Withholding tax — deducted and collected"><Table rows={S.TAX} columns={[col('s', 'Section', (r) => <span className="font-medium">{r.section}</span>), col('b', 'Base', (r) => money(r.base)), col('r', 'Rate', (r) => r.rate), col('a', 'Tax', (r) => money(r.amount)), col('p', 'Period', (r) => r.period), col('st', 'Status', (r) => <Status s={r.status} />)]} /><p className="mt-3 text-xs text-muted">Rates shown are sample values; the tax tables are set per business in Settings.</p></Card>}
        {tab === 'own' && <Card title="Landlord statements — December 2026" actions={<Button size="sm" onClick={() => saved('Statements sent to owners')}>Send all</Button>}><Table rows={S.OWNER_STATEMENTS} columns={[col('o', 'Owner', (r) => <span className="font-medium">{r.owner}</span>), col('p', 'Properties', (r) => r.properties), col('r', 'Rent collected', (r) => money(r.rent)), col('f', 'Management fee', (r) => money(r.fees)), col('e', 'Expenses', (r) => money(r.expenses)), col('n', 'Net to owner', (r) => <span className="font-semibold">{money(r.net)}</span>), col('s', 'Status', (r) => <Status s={r.status} />)]} /></Card>}
      </div>
      <FormDialog open={d.open === 'jv'} onClose={d.close} title="New journal entry" cta="Post entry" fields={[['Date', 'date'], 'Reference', 'Debit account', ['Debit amount', 'number'], 'Credit account', ['Credit amount', 'number'], ['Narration', 'textarea']]} />
    </>
  );
}

// ── Commissions ──────────────────────────────────────────────────────────────

export function CommissionsPage() {
  const [tab, setTab] = useState('earners');
  return (
    <>
      <Header title="Commissions & payouts" subtitle="Commission plans with slabs and splits, monthly payout runs with tax deduction, and statements for every agent and partner." actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => saved('Payout run drafted')}>New payout run</Button>} />
      <Kpis items={[['Earned this year', formatPkr(S.EARNERS.reduce((s, e) => s + e.earned, 0)), 'brand'], ['Paid', formatPkr(S.EARNERS.reduce((s, e) => s + e.paid, 0)), 'good'], ['Pending', formatPkr(S.EARNERS.reduce((s, e) => s + e.pending, 0)), 'warn'], ['Plans', S.COMMISSION_PLANS.length]]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'earners', label: 'Agents & partners' }, { value: 'runs', label: 'Payout runs' }, { value: 'plans', label: 'Plans & slabs' }]} />
      <div className="mt-5">
        {tab === 'earners' && <Card><Table rows={S.EARNERS} columns={[col('n', 'Name', (r) => <span className="flex items-center gap-2"><Avatar name={r.name} size="sm" /><span className="font-medium">{r.name}</span></span>), col('k', 'Type', (r) => r.kind), col('d', 'Deals', (r) => r.deals), col('e', 'Earned', (r) => money(r.earned)), col('p', 'Paid', (r) => money(r.paid)), col('pe', 'Pending', (r) => <span className="font-semibold">{money(r.pending)}</span>), col('s', '', () => <Button size="sm" variant="secondary" onClick={() => saved('Statement sent')}>Statement</Button>)]} /></Card>}
        {tab === 'runs' && <Card><Table rows={S.PAYOUTS} columns={[col('r', 'Run', (r) => <span className="font-medium">{r.run}</span>), col('p', 'People', (r) => r.people), col('g', 'Gross', (r) => money(r.gross)), col('w', 'WHT 10%', (r) => money(r.wht)), col('n', 'Net paid', (r) => money(r.net)), col('s', 'Status', (r) => <Status s={r.status} />)]} /></Card>}
        {tab === 'plans' && (
          <div className="grid gap-3 lg:grid-cols-3">
            {S.COMMISSION_PLANS.map((p) => (
              <Card key={p._id} title={p.name}>
                <dl className="space-y-2 text-sm">
                  {[['Paid when', p.basis], ['Slabs', p.slabs], ['Split', p.split], ['Members', String(p.members)]].map(([k, v]) => <div key={k}><dt className="text-2xs uppercase tracking-wide text-muted">{k}</dt><dd>{v}</dd></div>)}
                </dl>
              </Card>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

// ── Calendar ─────────────────────────────────────────────────────────────────

const EVENT_TONE: Record<string, string> = { visit: 'border-s-emerald-500 bg-emerald-500/10', call: 'border-s-sky-500 bg-sky-500/10', meeting: 'border-s-violet-500 bg-violet-500/10', handover: 'border-s-amber-500 bg-amber-500/10', task: 'border-s-slate-400 bg-slate-500/10' };
export function CalendarPage() {
  const [who, setWho] = useState('');
  const days = Array.from({ length: 6 }, (_, i) => new Date(Date.now() + i * 86_400_000));
  const d = useDialog();
  return (
    <>
      <Header title="Team calendar" subtitle="Site visits, calls, meetings, registries and handovers for the whole team; syncs with Google Calendar in release 4." actions={<Button icon={<CalendarDays className="h-4 w-4" />} onClick={() => d.show('ev')}>Schedule</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select className="input !h-9 !w-56" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Person"><option value="">Everyone</option>{[...new Set(S.EVENTS.map((e) => e.who))].map((w) => <option key={w}>{w}</option>)}</select>
        {Object.entries({ visit: 'Site visit', call: 'Call', meeting: 'Meeting', handover: 'Handover', task: 'Task' }).map(([k, v]) => <span key={k} className={clsx('rounded-md border-s-4 px-2 py-0.5 text-xs', EVENT_TONE[k])}>{v}</span>)}
      </div>
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        {days.map((day, i) => (
          <div key={i} className="card min-h-[16rem] p-3">
            <p className={clsx('mb-2 text-sm font-semibold', i === 0 && 'text-brand-600')}>{i === 0 ? 'Today' : day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
            <div className="space-y-2">
              {S.EVENTS.filter((e) => e.d === i && (!who || e.who === who)).map((e) => (
                <div key={e.title} className={clsx('rounded-md border-s-4 p-2 text-xs', EVENT_TONE[e.kind])}>
                  <p className="font-semibold ltr-nums">{String(e.h).padStart(2, '0')}:00</p>
                  <p className="mt-0.5">{e.title}</p>
                  <p className="mt-1 text-muted">{e.who}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <FormDialog open={d.open === 'ev'} onClose={d.close} title="Schedule" cta="Add to calendar" fields={['Title', 'Type (visit, call, meeting…)', ['Date', 'date'], 'Time', 'Assigned to', 'Client / property', ['Notes', 'textarea']]} />
    </>
  );
}

// ── Inbox ────────────────────────────────────────────────────────────────────

const CHANNEL_ICON: Record<string, ReactNode> = { WhatsApp: <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />, 'E-mail': <Mail className="h-3.5 w-3.5 text-sky-600" />, Explore: <Search className="h-3.5 w-3.5 text-brand-600" />, 'Partner portal': <Landmark className="h-3.5 w-3.5 text-violet-600" />, 'Owner portal': <KeyRound className="h-3.5 w-3.5 text-amber-600" />, 'Facebook lead': <Bell className="h-3.5 w-3.5 text-blue-600" /> };
export function InboxPage() {
  const [sel, setSel] = useState(S.CONVERSATIONS[0]!);
  const [text, setText] = useState('');
  const thread = useMemo(() => [
    { me: false, text: sel.last, at: sel.at },
    { me: true, text: `Thank you for reaching out about ${sel.about}. I'll share the details shortly.`, at: sel.at },
  ], [sel]);
  return (
    <>
      <Header title="Inbox" subtitle="Every conversation in one place: WhatsApp, e-mail, marketplace inquiries, lead forms and portal messages, assigned to an owner." />
      <div className="card grid min-h-[32rem] overflow-hidden md:grid-cols-[20rem_1fr]">
        <ul className="border-e border-line">
          {S.CONVERSATIONS.map((c) => (
            <li key={c._id}>
              <button type="button" onClick={() => setSel(c)} className={clsx('flex w-full gap-3 border-b border-line px-4 py-3 text-start transition hover:bg-ink/[0.03]', sel._id === c._id && 'bg-brand-50/70 dark:bg-brand-500/10')}>
                <Avatar name={c.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{c.name}</span>{c.unread > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-white">{c.unread}</span>}</span>
                  <span className="flex items-center gap-1 text-2xs text-muted">{CHANNEL_ICON[c.channel]}{c.channel} · {c.owner}</span>
                  <span className="mt-0.5 block truncate text-xs text-ink-2">{c.last}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-col">
          <div className="flex items-center gap-3 border-b border-line px-5 py-3">
            <div className="min-w-0 flex-1"><p className="font-semibold">{sel.name}</p><p className="text-xs text-muted">{sel.channel} · about {sel.about}</p></div>
            <select className="input !h-8 !w-44 text-xs" defaultValue={sel.owner} aria-label="Assigned to" onChange={() => saved('Reassigned')}>{S.AGENTS.map((a) => <option key={a}>{a}</option>)}</select>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            {thread.map((m, i) => <div key={i} className={clsx('max-w-[75%] rounded-2xl px-4 py-2 text-sm', m.me ? 'ms-auto bg-brand-600 text-white' : 'bg-ink/[0.05] dark:bg-white/[0.06]')}>{m.text}</div>)}
          </div>
          <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => (e.preventDefault(), setText(''), saved('Message sent'))}>
            <Input aria-label="Reply" placeholder={`Reply on ${sel.channel}…`} value={text} onChange={(e) => setText(e.target.value)} wrapperClassName="flex-1" />
            <Button type="submit" icon={<Send className="h-4 w-4" />}>Send</Button>
          </form>
        </div>
      </div>
    </>
  );
}

// ── Marketplace desk ─────────────────────────────────────────────────────────

export function MarketplaceDeskPage() {
  const [tab, setTab] = useState('listings');
  return (
    <>
      <Header title="Marketplace desk" subtitle="Your listings on Stateown Explore: views, leads, boosts and credits, TruCheck verification, and buyer reviews." actions={<a href="/explore" className="btn-secondary">Open Explore</a>} />
      <Kpis items={[['Listing views (30 days)', S.MARKET_LISTINGS.reduce((s, l) => s + l.views, 0).toLocaleString(), 'brand'], ['Marketplace leads', S.MARKET_LISTINGS.reduce((s, l) => s + l.leads, 0), 'good'], ['Credits left', '340 of 500'], ['Average rating', '4.7 ★', 'good']]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'listings', label: 'Listings' }, { value: 'credits', label: 'Boosts & credits' }, { value: 'reviews', label: 'Reviews', count: S.REVIEWS.length }]} />
      <div className="mt-5">
        {tab === 'listings' && (
          <Card>
            <Table rows={S.MARKET_LISTINGS} columns={[
              col('t', 'Listing', (r) => <span className="font-medium">{r.title}</span>), col('v', 'Views', (r) => r.views.toLocaleString()), col('l', 'Leads', (r) => r.leads), col('s', 'Saves', (r) => r.saves),
              col('q', 'Quality', (r) => <div className="w-24"><p className="mb-1 text-xs">{r.quality}/100</p><Bar value={r.quality} tone={r.quality > 85 ? 'good' : r.quality > 70 ? 'brand' : 'warn'} /></div>),
              col('c', 'TruCheck', (r) => { const days = Math.round((Date.now() - Date.parse(r.checked)) / 86_400_000); return days <= 14 ? <span className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400"><BadgeCheck className="h-4 w-4" />{days}d ago</span> : <Button size="sm" variant="secondary" onClick={() => saved('Verification visit scheduled')}>Re-verify</Button>; }),
              col('b', 'Boost', (r) => (r.boost === '—' ? <Button size="sm" onClick={() => saved('Boost applied')}>Boost</Button> : <span className="text-xs">{r.boost}</span>)),
            ]} />
          </Card>
        )}
        {tab === 'credits' && (
          <div className="grid gap-3 md:grid-cols-3">
            {[['Featured', '25 credits / 7 days', 'Shown in Featured on the home page and above search results.'], ['Top of search', '15 credits / 7 days', 'First results for its city and type.'], ['Project spotlight', '60 credits / 14 days', 'Large project card on the home page and projects page.']].map(([n, c, t]) => (
              <Card key={n} title={n}><p className="text-lg font-bold text-brand-600">{c}</p><p className="mt-1 text-sm text-muted">{t}</p><Button className="mt-3 w-full" variant="secondary" onClick={() => saved('Credits used')}>Apply to a listing</Button></Card>
            ))}
          </div>
        )}
        {tab === 'reviews' && (
          <div className="space-y-3">
            {S.REVIEWS.map((r) => (
              <Card key={r._id}>
                <div className="flex items-start gap-3">
                  <Avatar name={r.by} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{r.by} <span className="ms-2 inline-flex">{Array.from({ length: 5 }, (_, i) => <Star key={i} className={clsx('h-3.5 w-3.5', i < r.stars ? 'fill-amber-400 text-amber-400' : 'text-subtle')} />)}</span></p>
                    <p className="mt-1 text-sm">{r.text}</p>
                    <p className="mt-1 text-xs text-muted">About {r.agent} · {formatDate(r.at)}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => saved('Reply posted')}>Reply</Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

// ── Report builder ───────────────────────────────────────────────────────────

const DATASETS: Record<string, { dims: string[]; rows: Record<string, [string, number][]> }> = {
  Deals: { dims: ['Agent', 'Stage', 'Month'], rows: { Agent: [['Bilal Ahmed', 7], ['Sara Khan', 4], ['Junaid Iqbal', 2], ['Imran Qureshi', 9]], Stage: [['New', 12], ['Negotiation', 8], ['Token', 5], ['Closed', 13]], Month: [['Sep', 6], ['Oct', 9], ['Nov', 11], ['Dec', 13]] } },
  Leads: { dims: ['Source', 'Agent', 'Month'], rows: { Source: [['Facebook', 64], ['Explore', 41], ['Walk-in', 18], ['Referral', 22], ['WhatsApp', 37]], Agent: [['Bilal Ahmed', 64], ['Sara Khan', 48], ['Junaid Iqbal', 39], ['Hira Javed', 22]], Month: [['Sep', 102], ['Oct', 131], ['Nov', 148], ['Dec', 173]] } },
  Collections: { dims: ['Project', 'Month', 'Method'], rows: { Project: [['Yousuf Residencia', 84_900_000], ['Rentals', 2_380_000]], Month: [['Sep', 19_400_000], ['Oct', 22_100_000], ['Nov', 24_800_000], ['Dec', 26_300_000]], Method: [['Bank transfer', 58_000_000], ['Cheque', 21_400_000], ['Cash', 7_880_000]] } },
};
export function ReportBuilderPage() {
  const [ds, setDs] = useState('Leads');
  const [dim, setDim] = useState('Source');
  const set = DATASETS[ds]!;
  const rows = set.rows[dim] ?? set.rows[set.dims[0]!]!;
  const max = Math.max(...rows.map((r) => r[1]));
  const fmt = (n: number) => (ds === 'Collections' ? formatPkr(n) : n.toLocaleString());
  return (
    <>
      <Header title="Report builder" subtitle="Build your own reports from any data, save them, and schedule them by e-mail or WhatsApp." actions={<><Button variant="secondary" onClick={() => saved('Report saved')}>Save report</Button><Button onClick={() => saved('Scheduled every Monday 9:00')}>Schedule</Button></>} />
      <div className="grid gap-5 lg:grid-cols-[16rem_1fr]">
        <Card title="Build">
          <div className="space-y-3 text-sm">
            <label className="block"><span className="mb-1 block text-xs font-medium text-muted">Data</span><select className="input" value={ds} onChange={(e) => { setDs(e.target.value); setDim(DATASETS[e.target.value]!.dims[0]!); }}>{Object.keys(DATASETS).map((k) => <option key={k}>{k}</option>)}</select></label>
            <label className="block"><span className="mb-1 block text-xs font-medium text-muted">Group by</span><select className="input" value={dim} onChange={(e) => setDim(e.target.value)}>{set.dims.map((k) => <option key={k}>{k}</option>)}</select></label>
            <label className="block"><span className="mb-1 block text-xs font-medium text-muted">Period</span><select className="input"><option>Last 4 months</option><option>This year</option></select></label>
          </div>
          <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Saved reports</p>
          <ul className="space-y-1 text-sm">{['Weekly leads by source', 'Agent leaderboard', 'Collections by method', 'Overdue installments'].map((r) => <li key={r} className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-ink/[0.04]"><FileText className="h-3.5 w-3.5 text-brand-600" />{r}</li>)}</ul>
        </Card>
        <Card title={`${ds} by ${dim.toLowerCase()}`}>
          <div className="space-y-3">
            {rows.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[8rem_1fr_7rem] items-center gap-3 text-sm">
                <span className="truncate">{k}</span>
                <div className="h-6 overflow-hidden rounded-md bg-ink/[0.04] dark:bg-white/[0.05]"><div className="h-full rounded-md bg-brand-500" style={{ width: `${(v / max) * 100}%` }} /></div>
                <span className="text-end font-medium ltr-nums">{fmt(v)}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 border-t border-line pt-3 text-end text-sm font-semibold ltr-nums">Total {fmt(rows.reduce((s, r) => s + r[1], 0))}</p>
        </Card>
      </div>
    </>
  );
}

// ── Team hub ─────────────────────────────────────────────────────────────────

export function TeamHubPage() {
  const [tab, setTab] = useState('targets');
  return (
    <>
      <Header title="Team hub" subtitle="Targets and leaderboard, field attendance with check-ins, and onboarding of new agents (CNIC, licence, agreement, training)." actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => saved('Invitation sent')}>Onboard someone</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'targets', label: 'Targets & leaderboard' }, { value: 'att', label: 'Attendance today' }, { value: 'onb', label: 'Onboarding', count: S.ONBOARDING.length }]} />
      <div className="mt-5">
        {tab === 'targets' && (
          <Card title="December targets">
            <Table rows={S.TARGETS} columns={[col('r', '#', (r) => S.TARGETS.indexOf(r) + 1), col('n', 'Agent', (r) => <span className="flex items-center gap-2"><Avatar name={r.name} size="sm" /><span className="font-medium">{r.name}</span></span>), col('l', 'Leads', (r) => r.leads), col('v', 'Visits', (r) => r.visits), col('d', 'Deals / target', (r) => <div className="w-32"><p className="mb-1 text-xs">{r.deals} / {r.target}</p><Bar value={(r.deals / r.target) * 100} tone={r.deals >= r.target ? 'good' : 'brand'} /></div>), col('rv', 'Sales value', (r) => money(r.revenue))]} />
          </Card>
        )}
        {tab === 'att' && <Card><Table rows={S.ATTENDANCE} columns={[col('n', 'Name', (r) => <span className="font-medium">{r.name}</span>), col('i', 'Checked in', (r) => r.in), col('p', 'Location', (r) => r.place), col('v', 'Visits today', (r) => r.visits), col('s', 'Status', (r) => <Status s={r.status} />)]} /><p className="mt-3 text-xs text-muted">Check-ins come from the mobile app with location; site visits are logged against clients automatically.</p></Card>}
        {tab === 'onb' && <Card><Table rows={S.ONBOARDING} columns={[col('n', 'Name', (r) => <span className="font-medium">{r.name}</span>), col('r', 'Role', (r) => r.role), col('c', 'CNIC', (r) => <Check ok={r.cnic} />), col('l', 'Licence / association', (r) => <Check ok={r.licence} />), col('a', 'Agreement signed', (r) => <Check ok={r.agreement} />), col('t', 'Training', (r) => <div className="w-28"><p className="mb-1 text-xs">{r.training}%</p><Bar value={r.training} /></div>), col('s', 'Start', (r) => formatDate(r.start))]} /></Card>}
      </div>
    </>
  );
}


