// Turns the web enterprise-suite sample data (web/src/suite/sample.ts) into one JSON file the
// Flutter preview build renders: mobile/assets/suite/suite.json. Run: node tools/preview/suite-mobile.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const S = await import(pathToFileURL(resolve(root, 'web/src/suite/sample.ts')).href);
const N = await import(pathToFileURL(resolve(root, 'web/src/network/data.ts')).href);

const pkr = (n) => {
  const a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 1e7) return `${s}PKR ${+(a / 1e7).toFixed(2)} Crore`;
  if (a >= 1e5) return `${s}PKR ${+(a / 1e5).toFixed(2)} Lakh`;
  return `${s}PKR ${a.toLocaleString('en-PK')}`;
};
const date = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const human = (s) => s.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const TONE = {
  good: ['AVAILABLE', 'CONFIRMED', 'APPROVED', 'NOC_ISSUED', 'SIGNED', 'DELIVERED', 'VERIFIED', 'HANDED_OVER', 'FIXED', 'RECEIVED', 'MUTATED', 'MATCHED', 'DEPOSITED', 'PAID', 'IN_OFFICE'],
  warn: ['HELD', 'PENDING_PAYMENT', 'APPROVAL', 'DOCS_PENDING', 'REVIEW', 'NOT_READY', 'IN_PROGRESS', 'MEDIUM', 'PARTLY_RECEIVED', 'TOKEN', 'SUGGESTED', 'TO_DEPOSIT'],
  bad: ['NOTICE_SENT', 'MISSING', 'OPEN', 'HIGH', 'UNMATCHED', 'BOUNCED', 'OVERDUE'],
  brand: ['BOOKED', 'ALLOTTED', 'NEW', 'REFUND_SCHEDULED', 'SENT', 'ISSUED', 'READY', 'RFQ_SENT', 'BILLED', 'REGISTRY', 'IN_HAND', 'COLLECTED', 'IN_FIELD'],
};
const tone = (s) => Object.keys(TONE).find((k) => TONE[k].includes(s)) ?? 'muted';
/** One list row: title, subtitle, value on the right, status badge, and detail lines for the sheet. */
const row = (t, s, v, status, detail = {}) => ({ t, s, v: v ?? '', b: status ? human(status) : '', tone: status ? tone(status) : 'muted', d: Object.entries(detail).map(([k, x]) => [k, String(x)]) });
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
const tick = (b) => (b ? 'Yes' : 'Pending');

const sold = S.UNITS.filter((u) => u.status === 'BOOKED' || u.status === 'ALLOTTED');
const count = (st) => S.UNITS.filter((u) => u.status === st).length;
const debit = (t) => t === 'ASSET' || t === 'EXPENSE';
const tb = S.ACCOUNTS.filter((a) => a.level > 0);

const modules = [
  {
    key: 'sales-desk', title: 'Sales desk', perm: 'projects:read', icon: 'store', color: 0xff2563eb, action: 'New booking',
    subtitle: 'Yousuf Residencia inventory: holds, bookings, allocations, cancellations, swaps, letters and KYC.',
    kpis: [['Units available', `${count('AVAILABLE')} / ${S.UNITS.length}`, 'good'], ['On hold', String(count('HELD')), 'warn'], ['Sold', String(sold.length), 'brand'], ['Sales value', pkr(sum(sold, (u) => u.price)), 'muted']],
    tabs: [
      { title: 'Inventory', grid: S.UNITS.map((u) => ({ n: u.no, s: u.size.split(' ')[0], st: u.status, tone: tone(u.status), d: [['Unit', u.no], ['Type', u.type], ['Price', pkr(u.price)], ['Status', human(u.status)], ['Buyer', u.holder ?? '—'], ['Agent / partner', u.agent ?? '—'], ...(u.holdUntil ? [['Hold expires', date(u.holdUntil)]] : [])] })) },
      { title: 'EOI', rows: S.EOI.map((e) => row(`${e.no} · ${e.client}`, `${e.preference} · ${e.agent}`, pkr(e.amount), e.status, { Project: e.project, Received: date(e.at) })) },
      { title: 'Allocations', rows: S.ALLOCATIONS.map((a) => row(a.to, `${a.kind} · ${a.units} units · commission ${a.commission}`, `${a.sold}/${a.target} sold`, a.sold >= a.target ? 'APPROVED' : 'IN_PROGRESS', { 'On hold': a.held })) },
      { title: 'Cancellations', rows: S.CANCELLATIONS.map((c) => row(`${c.unit} · ${c.client}`, c.reason, pkr(c.refund), c.status, { Paid: pkr(c.paid), Deduction: pkr(c.deduction), Date: date(c.at) })) },
      { title: 'Swaps & transfers', rows: S.SWAPS.map((x) => row(x.kind, `${x.from} → ${x.to}`, x.difference ? pkr(x.difference) : '', x.status, { 'Client / unit': x.client, Date: date(x.at) })) },
      { title: 'Letters', rows: S.LETTERS.map((l) => row(l.kind, `${l.unit} · ${l.client} · ${l.channel}`, date(l.at), l.status)) },
      { title: 'KYC', rows: S.KYC.map((k) => row(k.client, `CNIC ${k.cnic}`, k.filer ? 'Filer' : 'Non-filer', k.status, { 'CNIC copy': tick(k.cnicCopy), Photo: tick(k.photo), Nominee: tick(k.nominee) })) },
    ],
  },
  {
    key: 'commissions', title: 'Commissions', perm: 'deals:read_all', icon: 'percent', color: 0xff7c3aed, action: 'New payout run',
    subtitle: 'Plans with slabs and splits, monthly payout runs with tax, statements for every agent and partner.',
    kpis: [['Earned this year', pkr(sum(S.EARNERS, (e) => e.earned)), 'brand'], ['Paid', pkr(sum(S.EARNERS, (e) => e.paid)), 'good'], ['Pending', pkr(sum(S.EARNERS, (e) => e.pending)), 'warn'], ['Plans', String(S.COMMISSION_PLANS.length), 'muted']],
    tabs: [
      { title: 'Agents & partners', rows: S.EARNERS.map((e) => row(e.name, `${e.kind} · ${e.deals} deals · earned ${pkr(e.earned)}`, pkr(e.pending), e.pending ? 'APPROVAL' : 'PAID', { Paid: pkr(e.paid) })) },
      { title: 'Payout runs', rows: S.PAYOUTS.map((p) => row(p.run, `${p.people} people · WHT ${pkr(p.wht)}`, pkr(p.net), p.status, { Gross: pkr(p.gross) })) },
      { title: 'Plans', rows: S.COMMISSION_PLANS.map((p) => row(p.name, p.slabs, `${p.members} members`, null, { 'Paid when': p.basis, Split: p.split })) },
    ],
  },
  {
    key: 'books', title: 'Accounts & books', perm: 'finance:read', icon: 'calculate', color: 0xff059669, action: 'Journal entry',
    subtitle: 'Chart of accounts, journal, trial balance, bank reconciliation, cheques, payables, tax and owner statements.',
    kpis: [['Cash & bank', pkr(1_240_000 + 38_650_000 + 21_300_000), 'good'], ['Receivable', pkr(84_900_000), 'brand'], ['Payable', pkr(14_820_000 + 3_460_000), 'warn'], ['Net income', pkr(sum(S.ACCOUNTS.filter((a) => a.type === 'INCOME'), (a) => a.balance) - sum(S.ACCOUNTS.filter((a) => a.type === 'EXPENSE'), (a) => a.balance)), 'good']],
    tabs: [
      { title: 'Chart of accounts', rows: S.ACCOUNTS.map((a) => ({ ...row(`${a.code}  ${a.name}`, human(a.type), a.level ? pkr(a.balance) : '', null), h: a.level === 0 })) },
      { title: 'Journal', rows: S.JOURNAL.map((j) => row(`${j.no} · ${j.memo}`, `${date(j.date)} · ${j.by} · ${j.source}`, pkr(sum(j.lines, (l) => l[1])), null, Object.fromEntries(j.lines.map(([a, dr, cr]) => [a, dr ? `Dr ${pkr(dr)}` : `Cr ${pkr(cr)}`])))) },
      { title: 'Trial balance', rows: [...tb.map((a) => row(`${a.code}  ${a.name}`, debit(a.type) ? 'Debit' : 'Credit', pkr(a.balance), null)), { ...row('Total debit = total credit', `Debit ${pkr(sum(tb.filter((a) => debit(a.type)), (a) => a.balance))}`, pkr(sum(tb.filter((a) => !debit(a.type)), (a) => a.balance)), null), h: true }] },
      { title: 'Bank', rows: S.BANK.map((b) => row(b.desc, `${date(b.date)} · matched to ${b.matched || '—'}`, pkr(b.amount), b.status)) },
      { title: 'Cheques', rows: S.CHEQUES.map((q) => row(`${q.bank} ${q.no} · ${q.from}`, `Unit ${q.unit} · due ${date(q.due)}`, pkr(q.amount), q.status)) },
      { title: 'Payables', rows: S.BILLS.map((b) => row(`${b.no} · ${b.supplier}`, `WHT ${pkr(b.wht)} · due ${date(b.due)}`, pkr(b.amount - b.wht), b.status, { 'Bill amount': pkr(b.amount) })) },
      { title: 'Tax (WHT)', rows: S.TAX.map((t) => row(t.section, `Base ${pkr(t.base)} · rate ${t.rate} · ${t.period}`, pkr(t.amount), t.status)) },
      { title: 'Owner statements', rows: S.OWNER_STATEMENTS.map((o) => row(o.owner, `${o.properties} properties · rent ${pkr(o.rent)}`, pkr(o.net), o.status, { 'Management fee': pkr(o.fees), Expenses: pkr(o.expenses) })) },
    ],
  },
  {
    key: 'procurement', title: 'Procurement', perm: 'construction:read', icon: 'truck', color: 0xffea580c, action: 'New purchase order',
    subtitle: 'Purchase requests, orders, BOQ budget against actual, site stock and suppliers.',
    kpis: [['BOQ budget', pkr(sum(S.BOQ, (b) => b.budget)), 'muted'], ['Spent', pkr(sum(S.BOQ, (b) => b.spent)), 'brand'], ['To complete', pkr(sum(S.BOQ, (b) => b.budget - b.spent)), 'warn'], ['Open POs', String(S.PURCHASE_ORDERS.filter((p) => !['BILLED', 'RECEIVED'].includes(p.status)).length), 'muted']],
    tabs: [
      { title: 'Requests', rows: S.PURCHASE_REQUESTS.map((r) => row(`${r.no} · ${r.item}`, `${r.site} · ${r.by}`, date(r.needed), r.status)) },
      { title: 'Purchase orders', rows: S.PURCHASE_ORDERS.map((p) => row(`${p.no} · ${p.supplier}`, `${p.items} · ${p.received}% received`, pkr(p.amount), p.status, { Delivery: date(p.delivery) })) },
      { title: 'BOQ vs actual', rows: S.BOQ.map((b) => ({ ...row(b.head, `Committed ${pkr(b.committed)} · spent ${pkr(b.spent)}`, pkr(b.budget), null), p: b.spent / b.budget })) },
      { title: 'Stock', rows: S.STOCK.map((m) => row(m.material, `${m.site} · issued this week ${m.issuedWeek.toLocaleString()} ${m.unit}`, `${m.inHand.toLocaleString()} ${m.unit}`, m.inHand < m.reorder ? 'OVERDUE' : 'RECEIVED', { 'Reorder level': `${m.reorder} ${m.unit}` })) },
      { title: 'Suppliers', rows: S.SUPPLIERS.map((v) => row(v.name, `${v.category} · ★ ${v.rating} · ${v.terms}`, pkr(v.spend), null, { 'Open POs': v.open })) },
    ],
  },
  {
    key: 'handover', title: 'Possession & handover', perm: 'projects:read', icon: 'key', color: 0xffd97706, action: 'Log a snag',
    subtitle: 'Readiness of each allotted unit, snag lists with contractors, and key handovers.',
    kpis: [['Handed over', String(S.HANDOVER.filter((h) => h.status === 'HANDED_OVER').length), 'good'], ['Ready', String(S.HANDOVER.filter((h) => h.status === 'READY').length), 'brand'], ['Open snags', String(S.SNAGS.filter((s) => s.status !== 'FIXED').length), 'warn'], ['Dues blocking', pkr(sum(S.HANDOVER, (h) => h.dues)), 'bad']],
    tabs: [
      { title: 'Readiness', rows: S.HANDOVER.map((h) => row(`Unit ${h.unit} · ${h.client}`, `Dues ${h.dues ? pkr(h.dues) : 'clear'} · docs ${tick(h.docs)} · inspection ${h.inspection}`, `${h.snags} snags`, h.status, { Date: date(h.date) })) },
      { title: 'Snag list', rows: S.SNAGS.map((s) => row(`${s.unit} · ${s.item}`, `${s.area} · ${s.contractor} · due ${date(s.due)}`, human(s.severity), s.status)) },
    ],
  },
  {
    key: 'land', title: 'Land bank', perm: 'projects:read', icon: 'map', color: 0xff16a34a, action: 'Add parcel',
    subtitle: 'Land acquisition from negotiation to registry and mutation, with payments and title documents.',
    kpis: [['Parcels', String(S.LAND.length), 'muted'], ['Area', `${sum(S.LAND, (l) => l.area)} kanal`, 'brand'], ['Committed', pkr(sum(S.LAND, (l) => l.price)), 'muted'], ['Paid', pkr(sum(S.LAND, (l) => l.paid)), 'good']],
    tabs: [{ title: 'Parcels', rows: S.LAND.map((l) => ({ ...row(`${l.ref} · ${l.location}`, `Khasra ${l.khasra} · ${l.area} kanal · ${l.owner}`, `${pkr(l.paid)} / ${pkr(l.price)}`, l.stage, { 'Title docs': `${l.docs} / 9` }), p: l.paid / l.price })) }],
  },
  {
    key: 'inbox', title: 'Inbox', perm: 'clients:read', icon: 'inbox', color: 0xff0891b2, action: 'New message',
    subtitle: 'WhatsApp, e-mail, marketplace inquiries, lead forms and portal messages in one place.',
    kpis: [['Conversations', String(S.CONVERSATIONS.length), 'muted'], ['Unread', String(sum(S.CONVERSATIONS, (c) => c.unread)), 'warn']],
    tabs: [{ title: 'All', rows: S.CONVERSATIONS.map((c) => row(c.name, c.last, c.unread ? `${c.unread} new` : '', null, { Channel: c.channel, About: c.about, 'Assigned to': c.owner })) }],
  },
  {
    key: 'calendar', title: 'Team calendar', perm: '', icon: 'calendar', color: 0xff4f46e5, action: 'Schedule',
    subtitle: 'Site visits, calls, meetings, registries and handovers for the whole team.',
    kpis: [['This week', String(S.EVENTS.length), 'brand'], ['Site visits', String(S.EVENTS.filter((e) => e.kind === 'visit').length), 'good']],
    tabs: [0, 1, 2, 3, 4, 5].map((d) => ({ title: d === 0 ? 'Today' : new Date(Date.now() + d * 864e5).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }), rows: S.EVENTS.filter((e) => e.d === d).map((e) => row(`${String(e.h).padStart(2, '0')}:00 · ${e.title}`, e.who, human(e.kind), null)) })),
  },
  {
    key: 'marketplace-desk', title: 'Marketplace desk', perm: 'properties:read', icon: 'storefront', color: 0xffe11d48, action: 'Boost a listing',
    subtitle: 'Your Explore listings: views, leads, boosts and credits, verification and reviews.',
    kpis: [['Views (30 days)', sum(S.MARKET_LISTINGS, (l) => l.views).toLocaleString(), 'brand'], ['Leads', String(sum(S.MARKET_LISTINGS, (l) => l.leads)), 'good'], ['Credits left', '340 of 500', 'muted'], ['Rating', '4.7 ★', 'good']],
    tabs: [
      { title: 'Listings', rows: S.MARKET_LISTINGS.map((l) => ({ ...row(l.title, `${l.views.toLocaleString()} views · ${l.leads} leads · ${l.saves} saves`, `${l.quality}/100`, null, { Boost: l.boost, Verified: date(l.checked) }), p: l.quality / 100 })) },
      { title: 'Reviews', rows: S.REVIEWS.map((r) => row(`${'★'.repeat(r.stars)}  ${r.by}`, r.text, date(r.at), null, { About: r.agent })) },
    ],
  },
  {
    key: 'team-hub', title: 'Team hub', perm: 'members:read', icon: 'trophy', color: 0xffca8a04, action: 'Onboard someone',
    subtitle: 'Targets and leaderboard, field attendance, and onboarding of new agents.',
    kpis: [['Deals this month', String(sum(S.TARGETS, (t) => t.deals)), 'brand'], ['In the field now', String(S.ATTENDANCE.filter((a) => a.status === 'IN_FIELD').length), 'good']],
    tabs: [
      { title: 'Targets', rows: S.TARGETS.map((t, i) => ({ ...row(`#${i + 1}  ${t.name}`, `${t.leads} leads · ${t.visits} visits · ${pkr(t.revenue)}`, `${t.deals}/${t.target}`, null), p: t.deals / t.target })) },
      { title: 'Attendance', rows: S.ATTENDANCE.map((a) => row(a.name, `In ${a.in} · ${a.place} · ${a.visits} visits`, '', a.status)) },
      { title: 'Onboarding', rows: S.ONBOARDING.map((o) => ({ ...row(o.name, `${o.role} · starts ${date(o.start)}`, `${o.training}% trained`, null, { CNIC: tick(o.cnic), 'Licence / association': tick(o.licence), Agreement: tick(o.agreement) }), p: o.training / 100 })) },
    ],
  },
  {
    key: 'report-builder', title: 'Report builder', perm: 'reports:read', icon: 'chart', color: 0xff4f46e5, action: 'Schedule report',
    subtitle: 'Your own reports from any data, saved and sent by e-mail or WhatsApp on a schedule.',
    kpis: [['Saved reports', '4', 'muted'], ['Scheduled', '2', 'brand']],
    tabs: [
      { title: 'Leads by source', rows: [['Facebook', 64], ['WhatsApp', 37], ['Explore', 41], ['Referral', 22], ['Walk-in', 18]].map(([k, v]) => ({ ...row(k, '', String(v), null), p: v / 64 })) },
      { title: 'Deals by agent', rows: [['Imran Qureshi', 9], ['Bilal Ahmed', 7], ['Sara Khan', 4], ['Junaid Iqbal', 2]].map(([k, v]) => ({ ...row(k, '', String(v), null), p: v / 9 })) },
      { title: 'Collections', rows: [['Sep', 19_400_000], ['Oct', 22_100_000], ['Nov', 24_800_000], ['Dec', 26_300_000]].map(([k, v]) => ({ ...row(k, '', pkr(v), null), p: v / 26_300_000 })) },
    ],
  },
];

// Builder ↔ agent network (web: /network and /my-builders).
const units = N.buildUnits();
const agentName = (id) => N.AGENTS.find((a) => a.id === id)?.name ?? '—';
const UNIT_TONE = { AVAILABLE: 'AVAILABLE', ALLOCATED: 'BOOKED', BOOKED: 'HELD', SOLD: 'ALLOTTED' };
const stats = (id) => { const m = units.filter((u) => u.agentId === id); return { a: m.filter((u) => u.status === 'ALLOCATED').length, b: m.filter((u) => u.status === 'BOOKED').length, s: m.filter((u) => u.status === 'SOLD').length }; };
modules.unshift(
  {
    key: 'network', title: 'Agents & allocation', perm: 'partners:manage', icon: 'handshake', color: 0xff059669, action: 'Add agent',
    subtitle: 'Add your own agents or independent estate agents and allocate project units to them. Agents keep their own Stateown account and can sell for other builders too.',
    kpis: [['Agents', String(N.AGENTS.length), 'brand'], ['Independent', String(N.AGENTS.filter((a) => a.kind === 'INDEPENDENT').length), 'muted'], ['Units allocated', String(units.filter((u) => u.status === 'ALLOCATED').length), 'good'], ['Requests', String(N.REQUESTS.length), 'warn']],
    tabs: [
      { title: 'Agents', rows: N.AGENTS.map((a) => { const st = stats(a.id); return row(a.name, `${a.firm ?? 'Independent agent'} · ${a.kind === 'STAFF' ? 'Our staff' : 'Independent'}`, `${st.a} units`, a.status === 'ACTIVE' ? 'APPROVED' : 'PENDING_PAYMENT', { 'Stateown account': a.stateownId, Mobile: a.mobile, Commission: `${a.commissionPct}%`, 'Also sells for': `${a.otherBuilders} other builders`, Booked: st.b, Sold: st.s }); }) },
      ...N.PROJECTS.map((p) => ({ title: p.name.replace('Yousuf ', ''), grid: units.filter((u) => u.projectSlug === p.slug).map((u) => ({ n: u.code, s: u.agentId ? agentName(u.agentId).split(' ')[0] : u.size.split(' ')[0], st: UNIT_TONE[u.status], tone: tone(UNIT_TONE[u.status]), d: [['Unit', u.code], ['Type', u.type], ['Size', u.size], ['Price', pkr(u.price)], ['Status', human(u.status)], ['Agent', agentName(u.agentId)], ...(u.until ? [['Allocated until', date(u.until)]] : []), ...(u.commissionPct ? [['Commission', `${u.commissionPct}%`]] : [])] })) })),
      { title: 'Requests', rows: N.REQUESTS.map((r) => row(agentName(r.agentId), `${r.units} units · ${N.PROJECTS.find((p) => p.slug === r.projectSlug)?.name}`, date(r.at), 'APPROVAL', { Message: r.note })) },
    ],
  },
  {
    key: 'my-builders', title: 'Builders I sell for', perm: '!deals:read_all', icon: 'building', color: 0xff0ea5e9, action: 'Ask a builder',
    subtitle: 'Your agent account is yours. Builders allocate units to you; sell for several builders at once and keep your own listings.',
    kpis: [['Builders', String(1 + N.AGENT_OTHER_BUILDERS.filter((b) => b.status === 'ACTIVE').length), 'brand'], ['Units allocated', String(stats(N.ME_AGENT).a + N.AGENT_OTHER_BUILDERS.reduce((n, b) => n + b.allocated, 0)), 'good'], ['Agent ID', 'SO-AG-10421', 'muted']],
    tabs: [
      { title: 'Builders', rows: [row(N.MY_BUILDER, `My agency · ${N.PROJECTS.length} projects`, `${stats(N.ME_AGENT).a} units`, 'APPROVED'), ...N.AGENT_OTHER_BUILDERS.map((b) => row(b.builder, `${b.project} · ${b.city}`, b.status === 'ACTIVE' ? `${b.allocated} units` : 'Requested', b.status === 'ACTIVE' ? 'APPROVED' : 'PENDING_PAYMENT', { Commission: `${b.commissionPct}%`, Booked: b.booked, Until: b.until }))] },
      { title: 'My units', rows: units.filter((u) => u.agentId === N.ME_AGENT && u.status === 'ALLOCATED').map((u) => row(`${u.code} · ${N.PROJECTS.find((p) => p.slug === u.projectSlug)?.name}`, `${u.type} · ${u.size}`, pkr(u.price), 'AVAILABLE', { 'My commission': pkr(Math.round((u.price * (u.commissionPct ?? 0)) / 100)), 'Allocated until': u.until ? date(u.until) : '—' })) },
    ],
  },
);

const out = resolve(root, 'mobile/assets/suite/suite.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), modules }));
console.log(`suite.json: ${modules.length} modules`);
