import { useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { BadgeCheck, CalendarClock, Check, Handshake, Plus, Search, Send, Share2, UserPlus, X } from 'lucide-react';
import { Avatar, Badge, Button, Card, Input, MetricTile, Modal, PageHeader, Select, Table, Tabs, Textarea, type BadgeColor, type Column } from '@/components/ui';
import { formatDate, formatPkr } from '@/lib/format';
import { toast } from '@/store/toast';
import { AGENT_OTHER_BUILDERS, ME_AGENT, MY_BUILDER, network, projects, useNetwork, type NetAgent, type NetUnit, type UnitStatus } from './store';

const STATUS: Record<UnitStatus, { label: string; color: BadgeColor; cell: string }> = {
  AVAILABLE: { label: 'Available', color: 'green', cell: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' },
  ALLOCATED: { label: 'Allocated to agent', color: 'blue', cell: 'border-blue-500/40 bg-blue-500/15 text-blue-800 dark:text-blue-300' },
  BOOKED: { label: 'Booked', color: 'amber', cell: 'border-amber-500/40 bg-amber-400/20 text-amber-900 dark:text-amber-200' },
  SOLD: { label: 'Sold', color: 'gray', cell: 'border-line bg-ink/[0.06] text-muted line-through' },
};
const money = (n: number) => <span className="ltr-nums">{formatPkr(n)}</span>;

function NewBadge() {
  return <span className="grad-ocean rounded-full px-2 py-0.5 text-2xs font-bold uppercase tracking-wider text-white">New</span>;
}

// ═════════════ Builder side: agents + unit allocation ═════════════

type Tab = 'agents' | 'allocate' | 'requests' | 'performance';

export function AgentNetworkPage() {
  const s = useNetwork();
  const [tab, setTab] = useState<Tab>('agents');
  const [adding, setAdding] = useState(false);
  const pending = s.requests.filter((r) => r.status === 'PENDING').length;
  const allocated = s.units.filter((u) => u.status === 'ALLOCATED').length;
  const independent = s.agents.filter((a) => a.kind === 'INDEPENDENT').length;
  return (
    <div>
      <PageHeader
        eyebrow={<span className="inline-flex items-center gap-2">Sales network <NewBadge /></span>}
        title="Agents & unit allocation"
        subtitle={`Add your own agents or independent estate agents, and allocate units of ${MY_BUILDER} projects to them. Agents keep their own Stateown account and can also sell for other builders.`}
        actions={<Button onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" />Add agent</Button>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label="Agents in network" value={s.agents.length} tone="brand" />
        <MetricTile label="Independent estate agents" value={independent} />
        <MetricTile label="Units allocated now" value={allocated} tone="good" />
        <MetricTile label="Requests to sell" value={pending} tone={pending ? 'warn' : 'default'} />
      </div>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'agents', label: 'Agents', count: s.agents.length },
          { value: 'allocate', label: 'Allocate units' },
          { value: 'requests', label: 'Requests from agents', count: pending },
          { value: 'performance', label: 'Performance' },
        ]}
      />
      <div className="mt-4">
        {tab === 'agents' && <AgentsTab onAdd={() => setAdding(true)} />}
        {tab === 'allocate' && <AllocateTab />}
        {tab === 'requests' && <RequestsTab />}
        {tab === 'performance' && <PerformanceTab />}
      </div>
      <AddAgentModal open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function agentStats(units: NetUnit[], id: string) {
  const mine = units.filter((u) => u.agentId === id);
  const sold = mine.filter((u) => u.status === 'SOLD' || u.status === 'BOOKED');
  const value = sold.reduce((a, u) => a + u.price, 0);
  const commission = sold.reduce((a, u) => a + (u.price * (u.commissionPct ?? 0)) / 100, 0);
  return { allocated: mine.filter((u) => u.status === 'ALLOCATED').length, booked: mine.filter((u) => u.status === 'BOOKED').length, sold: mine.filter((u) => u.status === 'SOLD').length, value, commission };
}

function AgentsTab({ onAdd }: { onAdd(): void }) {
  const s = useNetwork();
  const [q, setQ] = useState('');
  const rows = s.agents.filter((a) => `${a.name} ${a.firm ?? ''} ${a.mobile}`.toLowerCase().includes(q.toLowerCase())).map((a) => ({ ...a, _id: a.id }));
  const cols: Column<NetAgent & { _id: string }>[] = [
    { key: 'name', header: 'Agent', render: (a) => <span className="flex items-center gap-2"><Avatar name={a.name} size="sm" /><span><span className="block font-semibold">{a.name}</span><span className="text-2xs text-muted">{a.firm ?? 'Independent agent'} · {a.city}</span></span></span> },
    { key: 'kind', header: 'Type', render: (a) => (a.kind === 'STAFF' ? <Badge color="purple">Our staff</Badge> : <Badge color="blue">Independent estate agent</Badge>) },
    { key: 'acc', header: 'Stateown account', render: (a) => <span className="text-xs"><span className="ltr-nums font-semibold">{a.stateownId}</span><span className="block text-muted">{a.otherBuilders ? `Also sells for ${a.otherBuilders} other builder${a.otherBuilders > 1 ? 's' : ''}` : 'Sells only for us so far'}</span></span> },
    { key: 'units', header: 'Units now', render: (a) => { const st = agentStats(s.units, a.id); return <span className="text-xs"><b>{st.allocated}</b> allocated · <b>{st.booked}</b> booked · <b>{st.sold}</b> sold</span>; } },
    { key: 'comm', header: 'Commission', render: (a) => <span className="ltr-nums">{a.commissionPct}%</span> },
    { key: 'status', header: 'Status', render: (a) => <Badge color={a.status === 'ACTIVE' ? 'green' : a.status === 'INVITED' ? 'amber' : 'gray'}>{a.status === 'INVITED' ? 'Invite sent' : a.status === 'ACTIVE' ? 'Active' : 'Paused'}</Badge> },
    {
      key: 'act', header: '', render: (a) => (
        <span className="flex justify-end gap-1">
          <button type="button" className="btn-ghost !h-8 !px-2 text-xs" onClick={(e) => (e.stopPropagation(), network.setAgent(a.id, { status: a.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED' }), toast.success(a.status === 'PAUSED' ? `${a.name} can sell again` : `${a.name} is paused`))}>{a.status === 'PAUSED' ? 'Resume' : 'Pause'}</button>
        </span>
      ),
    },
  ];
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs"><Search className="absolute start-3 top-2.5 h-4 w-4 text-muted" /><input className="input !ps-9" placeholder="Search agents" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Button variant="secondary" className="ms-auto" onClick={onAdd}><Plus className="h-4 w-4" />Add agent</Button>
      </div>
      <Table columns={cols} rows={rows} />
      <p className="mt-3 rounded-xl bg-blue-500/10 p-3 text-xs text-blue-900 dark:text-blue-200">
        <b>How agent accounts work:</b> an estate agent's Stateown account belongs to the agent. Adding them here connects them to {MY_BUILDER} — it does not stop them selling their own listings or other builders' projects. Pausing or removing them only ends their access to your units.
      </p>
    </Card>
  );
}

function AddAgentModal({ open, onClose }: { open: boolean; onClose(): void }) {
  const blank = { existing: true, name: '', mobile: '', email: '', firm: '', city: 'Karachi', kind: 'INDEPENDENT' as 'STAFF' | 'INDEPENDENT', commissionPct: '2', projects: projects.map((p) => p.slug) };
  const [f, setF] = useState(blank);
  const valid = f.name.trim() && f.mobile.trim().length >= 10;
  const save = () => {
    const a = network.addAgent({ existing: f.existing, name: f.name.trim(), mobile: f.mobile.trim(), email: f.email.trim(), firm: f.firm.trim() || null, city: f.city, kind: f.kind, commissionPct: Number(f.commissionPct) || 0 });
    toast.success(f.existing ? `${a.name} connected` : `Invite sent to ${a.name}`, f.existing ? 'They can now see the projects you allow and the units you allocate.' : 'They get an SMS / WhatsApp link to create their own Stateown agent account.');
    setF(blank);
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Add an agent" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!valid} onClick={save}><UserPlus className="h-4 w-4" />{f.existing ? 'Connect agent' : 'Send invite'}</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {([[true, 'Agent already on Stateown', 'Find by mobile number and connect'], [false, 'New agent', 'Send an invite to create an account']] as const).map(([v, t, d]) => (
            <button key={t} type="button" onClick={() => setF({ ...f, existing: v })} className={clsx('rounded-xl border p-3 text-start transition', f.existing === v ? 'border-brand-500 bg-brand-500/10 ring-2 ring-brand-500/30' : 'border-line hover:bg-surface-2')}>
              <p className="text-sm font-bold">{t}</p><p className="text-2xs text-muted">{d}</p>
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Input label="Mobile number" dir="ltr" placeholder="03xx xxxxxxx" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} />
          <Input label="E-mail (optional)" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Input label="Agency / firm (optional)" value={f.firm} onChange={(e) => setF({ ...f, firm: e.target.value })} />
          <Select label="Relationship" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as 'STAFF' | 'INDEPENDENT' })} options={[{ value: 'INDEPENDENT', label: 'Independent estate agent / broker' }, { value: 'STAFF', label: 'Our own staff agent' }]} />
          <Input label="Commission %" type="number" step="0.25" value={f.commissionPct} onChange={(e) => setF({ ...f, commissionPct: e.target.value })} />
        </div>
        <div>
          <p className="mb-1 text-sm font-medium">Projects this agent may sell</p>
          <div className="flex flex-wrap gap-2">
            {projects.map((p) => {
              const on = f.projects.includes(p.slug);
              return <button key={p.slug} type="button" onClick={() => setF({ ...f, projects: on ? f.projects.filter((x) => x !== p.slug) : [...f.projects, p.slug] })} className={clsx('rounded-full border px-3 py-1 text-xs font-semibold transition', on ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-line text-muted')}>{on && <Check className="-mt-0.5 me-1 inline h-3 w-3" />}{p.name}</button>;
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function AllocateTab() {
  const s = useNetwork();
  const [project, setProject] = useState(projects[0]!.slug);
  const [picked, setPicked] = useState<string[]>([]);
  const [agentId, setAgentId] = useState(s.agents.find((a) => a.status === 'ACTIVE')?.id ?? '');
  const [until, setUntil] = useState('2027-03-31');
  const [filter, setFilter] = useState<UnitStatus | 'ALL'>('ALL');
  const units = s.units.filter((u) => u.projectSlug === project);
  const blocks = [...new Set(units.map((u) => u.block))];
  const agent = s.agents.find((a) => a.id === agentId);
  const toggle = (u: NetUnit) => {
    if (u.status === 'SOLD' || u.status === 'BOOKED') return;
    setPicked((p) => (p.includes(u.code) ? p.filter((x) => x !== u.code) : [...p, u.code]));
  };
  const counts = Object.fromEntries((['AVAILABLE', 'ALLOCATED', 'BOOKED', 'SOLD'] as UnitStatus[]).map((k) => [k, units.filter((u) => u.status === k).length])) as Record<UnitStatus, number>;
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {projects.map((p) => (
            <button key={p.slug} type="button" onClick={() => (setProject(p.slug), setPicked([]))} className={clsx('flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition', project === p.slug ? 'border-brand-500 bg-brand-500/10 text-ink' : 'border-line text-muted hover:text-ink')}>
              <img src={p.cover} alt="" className="h-7 w-7 rounded-lg object-cover" />{p.name}
            </button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          {(['ALL', 'AVAILABLE', 'ALLOCATED', 'BOOKED', 'SOLD'] as const).map((k) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={clsx('rounded-full border px-3 py-1 font-semibold', filter === k ? 'border-ink bg-ink text-canvas' : 'border-line text-muted')}>
              {k === 'ALL' ? `All ${units.length}` : `${STATUS[k].label} ${counts[k]}`}
            </button>
          ))}
        </div>
        <div className="space-y-3">
          {blocks.map((b) => (
            <div key={b}>
              <p className="mb-1 text-2xs font-bold uppercase tracking-wider text-muted">{b}</p>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-8 2xl:grid-cols-12">
                {units.filter((u) => u.block === b).map((u) => {
                  const dim = filter !== 'ALL' && u.status !== filter;
                  const who = s.agents.find((a) => a.id === u.agentId);
                  return (
                    <button
                      key={u.code}
                      type="button"
                      title={`${u.code} · ${u.type} · ${formatPkr(u.price)}${who ? ` · ${who.name}` : ''}`}
                      onClick={() => toggle(u)}
                      className={clsx('relative rounded-lg border p-1.5 text-start text-2xs transition hover:-translate-y-0.5', STATUS[u.status].cell, picked.includes(u.code) && 'ring-2 ring-brand-500 ring-offset-1 ring-offset-surface', dim && 'opacity-25')}
                    >
                      <span className="block font-extrabold">{u.code}</span>
                      <span className="block truncate opacity-80">{who ? who.name.split(' ')[0] : u.size}</span>
                      {picked.includes(u.code) && <Check className="absolute end-1 top-1 h-3 w-3 text-brand-600" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>
      <div className="space-y-4">
        <Card title={`Allocate ${picked.length || ''} unit${picked.length === 1 ? '' : 's'}`}>
          {!picked.length ? <p className="text-sm text-muted">Tap available or allocated units on the left to pick them.</p> : <p className="mb-2 flex flex-wrap gap-1">{picked.map((c) => <span key={c} className="rounded-md bg-brand-500/10 px-1.5 py-0.5 text-2xs font-bold text-brand-700 dark:text-brand-300">{c}</span>)}</p>}
          <div className="space-y-2.5">
            <Select label="Agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} options={s.agents.filter((a) => a.status === 'ACTIVE').map((a) => ({ value: a.id, label: `${a.name}${a.firm ? ` — ${a.firm}` : ''}` }))} />
            <Input label="Allocation ends on" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
            <p className="rounded-lg bg-surface-2 p-2 text-xs text-muted">Commission for {agent?.name ?? 'this agent'}: <b className="text-ink">{agent?.commissionPct ?? 0}%</b> of the sale price. Unsold units come back to you automatically on the end date.</p>
            <Button className="w-full" disabled={!picked.length || !agentId} onClick={() => (network.allocate(picked, project, agentId, until, agent?.commissionPct ?? 0), toast.success(`${picked.length} unit(s) allocated to ${agent?.name}`, 'The agent sees them in “My builders” and can share them with clients.'), setPicked([]))}>
              <Handshake className="h-4 w-4" />Allocate to agent
            </Button>
            <Button variant="secondary" className="w-full" disabled={!picked.length} onClick={() => (network.release(picked, project), toast.info(`${picked.length} unit(s) taken back`), setPicked([]))}>Take back selected</Button>
          </div>
        </Card>
        <Card title="Legend">
          <ul className="space-y-1.5 text-xs">{(Object.keys(STATUS) as UnitStatus[]).map((k) => <li key={k} className="flex items-center gap-2"><span className={clsx('h-4 w-6 rounded border', STATUS[k].cell)} />{STATUS[k].label}</li>)}</ul>
        </Card>
      </div>
    </div>
  );
}

function RequestsTab() {
  const s = useNetwork();
  if (!s.requests.length) return <Card><p className="text-sm text-muted">No requests.</p></Card>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {s.requests.map((r) => {
        const a = s.agents.find((x) => x.id === r.agentId);
        const p = projects.find((x) => x.slug === r.projectSlug);
        return (
          <Card key={r.id}>
            <div className="flex items-start gap-3">
              <Avatar name={a?.name} />
              <div className="min-w-0 flex-1">
                <p className="font-bold">{a?.name} <span className="text-xs font-normal text-muted">· {a?.firm ?? 'Independent'}</span></p>
                <p className="text-sm">Wants to sell <b>{r.units} units</b> of <b>{p?.name}</b></p>
                <p className="mt-1 rounded-lg bg-surface-2 p-2 text-xs text-muted">“{r.note}”</p>
                <p className="mt-1 text-2xs text-muted">{formatDate(r.at)} · their account {a?.stateownId} · sells for {a?.otherBuilders ?? 0} other builders</p>
              </div>
              <Badge color={r.status === 'PENDING' ? 'amber' : r.status === 'APPROVED' ? 'green' : 'red'}>{r.status === 'PENDING' ? 'Waiting' : r.status === 'APPROVED' ? 'Approved' : 'Declined'}</Badge>
            </div>
            {r.status === 'PENDING' && (
              <div className="mt-3 flex gap-2">
                <Button onClick={() => (network.decide(r.id, 'APPROVED'), toast.success(`Approved — ${r.units} available units allocated to ${a?.name}`))}><Check className="h-4 w-4" />Approve & allocate</Button>
                <Button variant="secondary" onClick={() => (network.decide(r.id, 'DECLINED'), toast.info('Request declined'))}><X className="h-4 w-4" />Decline</Button>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function PerformanceTab() {
  const s = useNetwork();
  const rows = s.agents.map((a) => ({ _id: a.id, a, ...agentStats(s.units, a.id) })).sort((x, y) => y.value - x.value);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Card>
      <Table
        rows={rows}
        columns={[
          { key: 'a', header: 'Agent', render: (r) => <span className="flex items-center gap-2"><Avatar name={r.a.name} size="sm" /><span className="font-semibold">{r.a.name}</span></span> },
          { key: 'al', header: 'Allocated', render: (r) => r.allocated },
          { key: 'bk', header: 'Booked', render: (r) => r.booked },
          { key: 'sd', header: 'Sold', render: (r) => r.sold },
          { key: 'v', header: 'Sales value', render: (r) => <span className="flex items-center gap-2"><span className="h-2 w-24 overflow-hidden rounded-full bg-ink/[0.06]"><span className="grad-spectrum block h-full" style={{ width: `${(r.value / max) * 100}%` }} /></span>{money(r.value)}</span> },
          { key: 'c', header: 'Commission earned', render: (r) => money(Math.round(r.commission)) },
        ]}
      />
    </Card>
  );
}

// ═════════════ Agent side: builders I sell for ═════════════

export function MyBuildersPage() {
  const s = useNetwork();
  const [asking, setAsking] = useState<{ builder: string; project: string } | null>(null);
  const mine = s.units.filter((u) => u.agentId === ME_AGENT);
  const live = mine.filter((u) => u.status === 'ALLOCATED');
  const yousuf = { builder: MY_BUILDER, allocated: live.length, booked: mine.filter((u) => u.status === 'BOOKED').length };
  const totalAllocated = yousuf.allocated + AGENT_OTHER_BUILDERS.reduce((a, b) => a + b.allocated, 0);
  const share = (u: NetUnit) => {
    const p = projects.find((x) => x.slug === u.projectSlug);
    const text = `${p?.name} — ${u.type} (${u.code}), ${u.size}, ${formatPkr(u.price)}. Call me for a visit. — Bilal Ahmed`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };
  return (
    <div>
      <PageHeader
        eyebrow={<span className="inline-flex items-center gap-2">My account <NewBadge /></span>}
        title="Builders I sell for"
        subtitle="Your Stateown agent account is yours. Builders allocate units to you; you can sell for several builders at once and keep your own listings too."
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label="Builders connected" value={1 + AGENT_OTHER_BUILDERS.filter((b) => b.status === 'ACTIVE').length} tone="brand" />
        <MetricTile label="Units allocated to me" value={totalAllocated} tone="good" />
        <MetricTile label="Booked through me" value={yousuf.booked + AGENT_OTHER_BUILDERS.reduce((a, b) => a + b.booked, 0)} />
        <MetricTile label="My agent ID" value={<span className="ltr-nums text-lg">SO-AG-10421</span>} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <BuilderTile name={MY_BUILDER} logo={<img src="/brands/yousuf-estate-mark.svg" alt="" className="h-10 w-10 rounded-xl" />} project={`${projects.length} projects`} line={`${yousuf.allocated} units allocated · ${yousuf.booked} booked`} badge={<Badge color="purple">My agency</Badge>} cover="/preview-media/stock/plot-4.jpg" />
        {AGENT_OTHER_BUILDERS.map((b) => (
          <BuilderTile
            key={b.builder}
            name={b.builder}
            logo={<span className="grad-ocean flex h-10 w-10 items-center justify-center rounded-xl text-lg font-extrabold text-white">{b.logo}</span>}
            project={`${b.project} · ${b.city}`}
            line={b.status === 'ACTIVE' ? `${b.allocated} units · ${b.booked} booked · ${b.commissionPct}% · until ${formatDate(b.until)}` : 'Request sent — waiting for the builder'}
            badge={b.status === 'ACTIVE' ? <Badge color="green">Partner</Badge> : <Badge color="amber">Pending</Badge>}
            cover={b.cover}
          />
        ))}
      </div>

      <Card className="mt-6" title={`My allocated units from ${MY_BUILDER}`}>
        {!live.length ? <p className="text-sm text-muted">No units allocated right now.</p> : (
          <Table
            rows={live.map((u) => ({ ...u, _id: `${u.projectSlug}-${u.code}` }))}
            columns={[
              { key: 'p', header: 'Project', render: (u) => projects.find((p) => p.slug === u.projectSlug)?.name },
              { key: 'c', header: 'Unit', render: (u) => <span className="font-bold">{u.code}</span> },
              { key: 't', header: 'Type', render: (u) => `${u.type} · ${u.size}` },
              { key: 'pr', header: 'Price', render: (u) => money(u.price) },
              { key: 'cm', header: 'My commission', render: (u) => <span className="font-semibold text-emerald-700 dark:text-emerald-400">{money(Math.round((u.price * (u.commissionPct ?? 0)) / 100))}</span> },
              { key: 'un', header: 'Allocated until', render: (u) => <span className="flex items-center gap-1 text-xs"><CalendarClock className="h-3.5 w-3.5" />{u.until ? formatDate(u.until) : '—'}</span> },
              {
                key: 'a', header: '', render: (u) => (
                  <span className="flex justify-end gap-1">
                    <button type="button" className="btn-ghost !h-8 !px-2 text-xs" onClick={() => share(u)}><Share2 className="h-3.5 w-3.5" />Share</button>
                    <button type="button" className="btn-primary !h-8 !px-3 text-xs" onClick={() => (network.book(u.code, u.projectSlug), toast.success(`Booking request sent for ${u.code}`, 'The builder confirms the booking and the token payment.'))}>Request booking</button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </Card>

      <Card className="mt-6" title="Find more projects to sell">
        <p className="mb-3 text-sm text-muted">Projects from builders on the Stateown marketplace. Ask a builder to allocate units to you — your account stays yours either way.</p>
        <div className="grid gap-3 md:grid-cols-3">
          {[
            { builder: 'Heights Builders & Developers', project: 'Heights Tower II', city: 'Karachi', cover: '/preview-media/stock/build-2.jpg', comm: '2%' },
            { builder: 'Indus Developers', project: 'Riverside Apartments', city: 'Lahore', cover: '/preview-media/stock/flat-5.jpg', comm: '2.5%' },
            { builder: 'Margalla Builders', project: 'Green Valley Farms', city: 'Islamabad', cover: '/preview-media/stock/farm-1.jpg', comm: '3%' },
          ].map((p) => {
            const sent = s.myRequests.some((r) => r.project === p.project);
            return (
              <div key={p.project} className="overflow-hidden rounded-2xl border border-line">
                <div className="relative aspect-[16/9]"><img src={p.cover} alt="" className="h-full w-full object-cover" /><span className="grad-sun absolute end-2 top-2 rounded-full px-2 py-0.5 text-2xs font-bold text-slate-950">{p.comm} commission</span></div>
                <div className="p-3">
                  <p className="font-bold">{p.project}</p>
                  <p className="text-xs text-muted">{p.builder} · {p.city}</p>
                  <Button className="mt-2 w-full" variant={sent ? 'secondary' : 'primary'} disabled={sent} onClick={() => setAsking({ builder: p.builder, project: p.project })}>{sent ? <><Check className="h-4 w-4" />Request sent</> : <><Send className="h-4 w-4" />Ask to sell</>}</Button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      <AskModal target={asking} onClose={() => setAsking(null)} />
    </div>
  );
}

function BuilderTile({ name, logo, project, line, badge, cover }: { name: string; logo: ReactNode; project: string; line: string; badge: ReactNode; cover: string }) {
  return (
    <div className="card card-interactive overflow-hidden !rounded-2xl">
      <div className="relative h-24"><img src={cover} alt="" className="h-full w-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" /><span className="absolute end-2 top-2">{badge}</span></div>
      <div className="-mt-6 flex items-end gap-2 px-3"><span className="rounded-xl bg-surface p-0.5 shadow-lift">{logo}</span></div>
      <div className="p-3 pt-2">
        <p className="flex items-center gap-1 font-bold">{name}<BadgeCheck className="h-4 w-4 text-emerald-500" /></p>
        <p className="text-xs text-muted">{project}</p>
        <p className="mt-1 text-xs font-medium">{line}</p>
      </div>
    </div>
  );
}

function AskModal({ target, onClose }: { target: { builder: string; project: string } | null; onClose(): void }) {
  const [units, setUnits] = useState('4');
  const [note, setNote] = useState('');
  return (
    <Modal open={!!target} onClose={onClose} title={`Ask ${target?.builder ?? ''} to allocate units`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => { if (target) { network.requestToSell(target.builder, target.project, Number(units) || 1, note); toast.success('Request sent', 'The builder sees it under “Requests from agents”.'); } setNote(''); onClose(); }}><Send className="h-4 w-4" />Send request</Button></>}>
      <div className="space-y-3">
        <p className="text-sm">Project: <b>{target?.project}</b></p>
        <Input label="How many units" type="number" min={1} value={units} onChange={(e) => setUnits(e.target.value)} />
        <Textarea label="Message to the builder" rows={3} placeholder="e.g. I have 3 buyers for 2 bed apartments" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
}

